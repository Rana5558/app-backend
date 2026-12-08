import crypto from 'crypto';
import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { sendSuccess } from '../../utils/apiResponse.js';
import { AppError } from '../../utils/AppError.js';
import { HTTP_STATUS } from '../../constants/index.js';
import { prepareBookingFromSlot } from '../bookings/booking.validation.js';
import { BookingModel } from '../bookings/booking.model.js';
import { mapBooking } from '../../utils/mappers.js';
import { PaymentOrderModel } from './payment.model.js';
import {
  buildMockPaymentSignature,
  createRazorpayOrder,
  getRazorpayPublicKey,
  isPaymentMockMode,
  verifyRazorpaySignature,
} from './razorpay.client.js';
import { SpaceModel } from '../spaces/space.model.js';
import { notifyUser } from '../notifications/push.service.js';

const paymentRouter = Router();

const slotSchema = z.object({
  spaceId: z.string().min(1),
  date: z.string().min(8),
  startTime: z.string().min(4),
  endTime: z.string().min(4),
  notes: z.string().optional().default(''),
});

paymentRouter.get(
  '/config',
  requireAuth,
  asyncHandler(async (_req, res) => {
    const mock = isPaymentMockMode();
    return sendSuccess(
      res,
      {
        keyId: getRazorpayPublicKey(),
        mock,
        currency: 'INR',
      },
      mock
        ? 'Payment config (mock / test without Razorpay keys)'
        : 'Payment config',
    );
  }),
);

paymentRouter.post(
  '/razorpay/order',
  requireAuth,
  requireRole('booker'),
  asyncHandler(async (req, res) => {
    const body = slotSchema.parse(req.body);
    const prepared = await prepareBookingFromSlot(body);
    const amountPaise = prepared.totalPrice * 100;

    if (amountPaise < 100) {
      throw new AppError(
        'Order amount must be at least ₹1',
        HTTP_STATUS.BAD_REQUEST,
      );
    }

    const receipt = `bk_${Date.now().toString(36)}`;
    const order = await createRazorpayOrder({
      amountPaise,
      receipt,
      notes: {
        spaceId: prepared.spaceId,
        date: prepared.date,
        bookerId: req.auth!.sub,
      },
    });

    const paymentOrder = await PaymentOrderModel.create({
      bookerId: req.auth!.sub,
      bookerName: req.auth!.name,
      bookerEmail: req.auth!.email,
      spaceId: prepared.spaceId,
      spaceName: prepared.spaceName,
      date: prepared.date,
      startTime: prepared.startTime,
      endTime: prepared.endTime,
      notes: prepared.notes,
      durationHours: prepared.durationHours,
      basePrice: prepared.basePrice,
      serviceFee: prepared.serviceFee,
      totalPrice: prepared.totalPrice,
      currency: 'INR',
      amountPaise,
      razorpayOrderId: order.id,
      status: 'created',
      mock: order.mock,
    });

    return sendSuccess(
      res,
      {
        orderId: order.id,
        amount: order.amount,
        currency: order.currency,
        keyId: getRazorpayPublicKey(),
        mock: order.mock,
        paymentOrderId: String(paymentOrder._id),
        summary: {
          spaceName: prepared.spaceName,
          basePrice: prepared.basePrice,
          serviceFee: prepared.serviceFee,
          totalPrice: prepared.totalPrice,
        },
        prefill: {
          name: req.auth!.name,
          email: req.auth!.email,
        },
      },
      order.mock
        ? 'Mock payment order created'
        : 'Razorpay order created',
      HTTP_STATUS.CREATED,
    );
  }),
);

paymentRouter.post(
  '/razorpay/verify',
  requireAuth,
  requireRole('booker'),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      razorpay_order_id: z.string().min(1),
      razorpay_payment_id: z.string().min(1),
      razorpay_signature: z.string().min(1),
    });
    const body = schema.parse(req.body);

    const paymentOrder = await PaymentOrderModel.findOne({
      razorpayOrderId: body.razorpay_order_id,
    });
    if (!paymentOrder) {
      throw new AppError('Payment order not found', HTTP_STATUS.NOT_FOUND);
    }
    if (paymentOrder.bookerId !== req.auth!.sub) {
      throw new AppError('Forbidden', HTTP_STATUS.FORBIDDEN);
    }

    if (paymentOrder.status === 'paid' && paymentOrder.bookingId) {
      const existing = await BookingModel.findById(paymentOrder.bookingId);
      if (existing) {
        return sendSuccess(
          res,
          { booking: mapBooking(existing), alreadyPaid: true },
          'Payment already verified',
        );
      }
    }

    const valid = verifyRazorpaySignature({
      orderId: paymentOrder.razorpayOrderId,
      paymentId: body.razorpay_payment_id,
      signature: body.razorpay_signature,
      mock: paymentOrder.mock,
    });
    if (!valid) {
      paymentOrder.status = 'failed';
      await paymentOrder.save();
      throw new AppError(
        'Payment signature verification failed',
        HTTP_STATUS.BAD_REQUEST,
      );
    }

    // Re-check slot before creating the booking (another booker may have paid first).
    await prepareBookingFromSlot({
      spaceId: paymentOrder.spaceId,
      date: paymentOrder.date,
      startTime: paymentOrder.startTime,
      endTime: paymentOrder.endTime,
      notes: paymentOrder.notes,
    });

    const booking = await BookingModel.create({
      spaceId: paymentOrder.spaceId,
      bookerId: paymentOrder.bookerId,
      bookerName: paymentOrder.bookerName,
      bookerEmail: paymentOrder.bookerEmail,
      date: paymentOrder.date,
      startTime: paymentOrder.startTime,
      endTime: paymentOrder.endTime,
      durationHours: paymentOrder.durationHours,
      basePrice: paymentOrder.basePrice,
      serviceFee: paymentOrder.serviceFee,
      totalPrice: paymentOrder.totalPrice,
      status: 'pending',
      notes: paymentOrder.notes,
      paymentStatus: 'paid',
      paymentProvider: paymentOrder.mock ? 'razorpay_mock' : 'razorpay',
      razorpayOrderId: paymentOrder.razorpayOrderId,
      razorpayPaymentId: body.razorpay_payment_id,
      paidAt: new Date(),
    });

    paymentOrder.status = 'paid';
    paymentOrder.razorpayPaymentId = body.razorpay_payment_id;
    paymentOrder.razorpaySignature = body.razorpay_signature;
    paymentOrder.bookingId = String(booking._id);
    await paymentOrder.save();

    const space = await SpaceModel.findById(paymentOrder.spaceId);
    if (space) {
      void notifyUser({
        userId: space.hostId,
        title: 'New booking request',
        body: `${paymentOrder.bookerName} booked ${space.name} · ${paymentOrder.date}`,
        type: 'booking',
        prefer: 'bookings',
        data: {
          type: 'booking',
          bookingId: String(booking._id),
          status: 'pending',
        },
      });
    }

    return sendSuccess(
      res,
      { booking: mapBooking(booking), alreadyPaid: false },
      'Payment verified and booking requested',
      HTTP_STATUS.CREATED,
    );
  }),
);

/** Dev helper: complete a mock checkout without opening Razorpay UI. */
paymentRouter.post(
  '/razorpay/mock-complete',
  requireAuth,
  requireRole('booker'),
  asyncHandler(async (req, res) => {
    const schema = z.object({
      orderId: z.string().min(1),
    });
    const { orderId } = schema.parse(req.body);

    if (!isPaymentMockMode()) {
      throw new AppError(
        'Mock payment completion is only available in mock mode',
        HTTP_STATUS.BAD_REQUEST,
      );
    }

    const paymentOrder = await PaymentOrderModel.findOne({
      razorpayOrderId: orderId,
    });
    if (!paymentOrder) {
      throw new AppError('Payment order not found', HTTP_STATUS.NOT_FOUND);
    }
    if (paymentOrder.bookerId !== req.auth!.sub) {
      throw new AppError('Forbidden', HTTP_STATUS.FORBIDDEN);
    }
    if (!paymentOrder.mock) {
      throw new AppError(
        'This order requires real Razorpay checkout',
        HTTP_STATUS.BAD_REQUEST,
      );
    }

    const paymentId = `pay_mock_${crypto.randomBytes(8).toString('hex')}`;
    const signature = buildMockPaymentSignature(orderId, paymentId);

    return sendSuccess(
      res,
      {
        razorpay_order_id: orderId,
        razorpay_payment_id: paymentId,
        razorpay_signature: signature,
      },
      'Mock payment credentials ready — call /payments/razorpay/verify next',
    );
  }),
);

export default paymentRouter;
