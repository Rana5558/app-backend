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
import { calcDurationHours, calcPaymentSummary } from '../../utils/pricing.js';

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

bookingRouter.post(
  '/',
  requireAuth,
  requireRole('booker'),
  asyncHandler(async (req, res) => {
    const body = createSchema.parse(req.body);
    const space = await SpaceModel.findById(body.spaceId);
    if (!space || space.status !== 'published') {
      throw new AppError('Space not available', HTTP_STATUS.NOT_FOUND);
    }

    const durationHours = calcDurationHours(body.startTime, body.endTime);
    if (durationHours <= 0) {
      throw new AppError('End time must be after start time', HTTP_STATUS.BAD_REQUEST);
    }
    if (
      space.minimumDurationHours != null &&
      durationHours < (space.minimumDurationHours as number)
    ) {
      throw new AppError(
        `Minimum duration is ${space.minimumDurationHours} hour(s)`,
        HTTP_STATUS.BAD_REQUEST,
      );
    }

    if (Array.isArray(space.blockedDates) && space.blockedDates.includes(body.date)) {
      throw new AppError(
        'This date is blocked by the host',
        HTTP_STATUS.BAD_REQUEST,
      );
    }

    const day = new Date(`${body.date}T12:00:00`).getDay();
    const weekly = Array.isArray(space.weeklyHours) ? space.weeklyHours : [];
    const dayHours = weekly.find((h) => h.day === day);
    let openTime = space.openTime || '09:00';
    let closeTime = space.closeTime || '18:00';

    if (dayHours) {
      if (!dayHours.open) {
        throw new AppError(
          'Space is not available on the selected day',
          HTTP_STATUS.BAD_REQUEST,
        );
      }
      openTime = dayHours.openTime || openTime;
      closeTime = dayHours.closeTime || closeTime;
    } else if (
      Array.isArray(space.availableDays) &&
      space.availableDays.length > 0 &&
      !space.availableDays.includes(day)
    ) {
      throw new AppError(
        'Space is not available on the selected day',
        HTTP_STATUS.BAD_REQUEST,
      );
    }

    if (body.startTime < openTime || body.endTime > closeTime) {
      throw new AppError(
        `Selected time is outside operating hours (${openTime}–${closeTime})`,
        HTTP_STATUS.BAD_REQUEST,
      );
    }

    const conflict = await BookingModel.findOne({
      spaceId: String(space._id),
      date: body.date,
      status: { $in: ['pending', 'confirmed'] },
      startTime: { $lt: body.endTime },
      endTime: { $gt: body.startTime },
    });
    if (conflict) {
      throw new AppError(
        'This time slot overlaps an existing booking',
        HTTP_STATUS.CONFLICT,
      );
    }

    const payment = calcPaymentSummary(
      space.price,
      space.pricingType,
      durationHours,
    );

    const booking = await BookingModel.create({
      spaceId: String(space._id),
      bookerId: req.auth!.sub,
      bookerName: req.auth!.name,
      bookerEmail: req.auth!.email,
      date: body.date,
      startTime: body.startTime,
      endTime: body.endTime,
      durationHours,
      basePrice: payment.basePrice,
      serviceFee: payment.serviceFee,
      totalPrice: payment.totalPrice,
      status: 'pending',
      notes: body.notes,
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
    return sendSuccess(res, { booking: mapBooking(booking) }, 'Booking updated');
  }),
);

export default bookingRouter;
