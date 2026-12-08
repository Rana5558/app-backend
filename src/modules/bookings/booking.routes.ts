import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { BookingModel } from './booking.model.js';
import { SpaceModel } from '../spaces/space.model.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { sendSuccess } from '../../utils/apiResponse.js';
import { AppError } from '../../utils/AppError.js';
import { HTTP_STATUS } from '../../constants/index.js';
import { mapBooking } from '../../utils/mappers.js';
import { prepareBookingFromSlot } from './booking.validation.js';
import { notifyUser } from '../notifications/push.service.js';

const bookingRouter = Router();

const createSchema = z.object({
  spaceId: z.string().min(1),
  date: z.string().min(8),
  startTime: z.string().min(4),
  endTime: z.string().min(4),
  notes: z.string().optional().default(''),
});

bookingRouter.get(
  '/mine',
  requireAuth,
  asyncHandler(async (req, res) => {
    const role = req.auth!.role;
    if (role === 'booker') {
      const bookings = await BookingModel.find({ bookerId: req.auth!.sub }).sort({
        createdAt: -1,
      });
      return sendSuccess(
        res,
        { bookings: bookings.map(mapBooking) },
        'Booker bookings fetched',
      );
    }

    const hostSpaces = await SpaceModel.find({ hostId: req.auth!.sub }).select('_id');
    const ids = hostSpaces.map((s) => String(s._id));
    const bookings = await BookingModel.find({ spaceId: { $in: ids } }).sort({
      createdAt: -1,
    });
    return sendSuccess(
      res,
      { bookings: bookings.map(mapBooking) },
      'Host bookings fetched',
    );
  }),
);

bookingRouter.get(
  '/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const booking = await BookingModel.findById(req.params.id);
    if (!booking) {
      throw new AppError('Booking not found', HTTP_STATUS.NOT_FOUND);
    }

    if (req.auth!.role === 'booker' && booking.bookerId !== req.auth!.sub) {
      throw new AppError('Forbidden', HTTP_STATUS.FORBIDDEN);
    }

    if (req.auth!.role === 'host') {
      const space = await SpaceModel.findById(booking.spaceId);
      if (!space || space.hostId !== req.auth!.sub) {
        throw new AppError('Forbidden', HTTP_STATUS.FORBIDDEN);
      }
    }

    return sendSuccess(res, { booking: mapBooking(booking) }, 'Booking fetched');
  }),
);

/**
 * Creates an unpaid booking request (legacy / admin).
 * Checkout should use POST /payments/razorpay/order + verify instead.
 */
bookingRouter.post(
  '/',
  requireAuth,
  requireRole('booker'),
  asyncHandler(async (req, res) => {
    const body = createSchema.parse(req.body);
    const prepared = await prepareBookingFromSlot(body);

    const booking = await BookingModel.create({
      spaceId: prepared.spaceId,
      bookerId: req.auth!.sub,
      bookerName: req.auth!.name,
      bookerEmail: req.auth!.email,
      date: prepared.date,
      startTime: prepared.startTime,
      endTime: prepared.endTime,
      durationHours: prepared.durationHours,
      basePrice: prepared.basePrice,
      serviceFee: prepared.serviceFee,
      totalPrice: prepared.totalPrice,
      status: 'pending',
      notes: prepared.notes,
      paymentStatus: 'unpaid',
    });

    return sendSuccess(
      res,
      { booking: mapBooking(booking) },
      'Booking created (payment not processed)',
      HTTP_STATUS.CREATED,
    );
  }),
);

bookingRouter.patch(
  '/:id/status',
  requireAuth,
  asyncHandler(async (req, res) => {
    const statusSchema = z.object({
      status: z.enum([
        'pending',
        'confirmed',
        'completed',
        'cancelled',
        'rejected',
      ]),
    });
    const { status } = statusSchema.parse(req.body);
    const booking = await BookingModel.findById(req.params.id);
    if (!booking) {
      throw new AppError('Booking not found', HTTP_STATUS.NOT_FOUND);
    }

    if (req.auth!.role === 'host') {
      const space = await SpaceModel.findById(booking.spaceId);
      if (!space || space.hostId !== req.auth!.sub) {
        throw new AppError('Forbidden', HTTP_STATUS.FORBIDDEN);
      }
      if (!['confirmed', 'rejected', 'completed'].includes(status)) {
        throw new AppError('Host cannot set this status', HTTP_STATUS.BAD_REQUEST);
      }
    } else {
      if (booking.bookerId !== req.auth!.sub) {
        throw new AppError('Forbidden', HTTP_STATUS.FORBIDDEN);
      }
      if (status !== 'cancelled') {
        throw new AppError('Booker can only cancel', HTTP_STATUS.BAD_REQUEST);
      }
    }

    booking.status = status;
    await booking.save();

    const space = await SpaceModel.findById(booking.spaceId);
    const label = space?.name ?? 'your booking';
    if (req.auth!.role === 'host') {
      void notifyUser({
        userId: booking.bookerId,
        title: `Booking ${status}`,
        body: `${label} was ${status} by the host.`,
        type: 'booking',
        prefer: 'bookings',
        data: {
          type: 'booking',
          bookingId: String(booking._id),
          status,
        },
      });
    } else if (status === 'cancelled' && space) {
      void notifyUser({
        userId: space.hostId,
        title: 'Booking cancelled',
        body: `${booking.bookerName} cancelled ${label}.`,
        type: 'booking',
        prefer: 'bookings',
        data: {
          type: 'booking',
          bookingId: String(booking._id),
          status,
        },
      });
    }

    return sendSuccess(res, { booking: mapBooking(booking) }, 'Booking updated');
  }),
);

export default bookingRouter;
