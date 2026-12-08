import { Router } from 'express';
import { z } from 'zod';

import { requireAuth, requireRole } from '../../middleware/auth.js';
import { BookingModel } from '../bookings/booking.model.js';
import { SpaceModel } from '../spaces/space.model.js';
import { ReviewModel } from './review.model.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { sendSuccess } from '../../utils/apiResponse.js';
import { AppError } from '../../utils/AppError.js';
import { HTTP_STATUS } from '../../constants/index.js';
import { mapReview } from '../../utils/mappers.js';

const reviewRouter = Router();

const createSchema = z.object({
  bookingId: z.string().min(1),
  rating: z.number().int().min(1).max(5),
  comment: z.string().max(1000).optional().default(''),
});

function bookingEnded(booking: {
  date: string;
  endTime: string;
}) {
  const end = new Date(`${booking.date}T${booking.endTime}:00`);
  if (Number.isNaN(end.getTime())) return false;
  return end.getTime() <= Date.now();
}

function canReviewBooking(booking: {
  status: string;
  date: string;
  endTime: string;
}) {
  if (booking.status === 'completed') return true;
  if (booking.status === 'confirmed' && bookingEnded(booking)) return true;
  return false;
}

async function recomputeSpaceRating(spaceId: string) {
  const stats = await ReviewModel.aggregate<{
    _id: null;
    avg: number;
    count: number;
  }>([
    { $match: { spaceId } },
    {
      $group: {
        _id: null,
        avg: { $avg: '$rating' },
        count: { $sum: 1 },
      },
    },
  ]);

  const avg = stats[0]?.avg ?? 0;
  const count = stats[0]?.count ?? 0;
  await SpaceModel.findByIdAndUpdate(spaceId, {
    rating: Math.round(avg * 10) / 10,
    reviewCount: count,
  });
}

reviewRouter.get(
  '/space/:spaceId',
  asyncHandler(async (req, res) => {
    const reviews = await ReviewModel.find({ spaceId: req.params.spaceId })
      .sort({ createdAt: -1 })
      .limit(50);
    return sendSuccess(
      res,
      { reviews: reviews.map(mapReview) },
      'Reviews fetched',
    );
  }),
);

reviewRouter.get(
  '/booking/:bookingId',
  requireAuth,
  asyncHandler(async (req, res) => {
    const review = await ReviewModel.findOne({
      bookingId: req.params.bookingId,
    });
    return sendSuccess(
      res,
      { review: review ? mapReview(review) : null },
      'Booking review fetched',
    );
  }),
);

reviewRouter.post(
  '/',
  requireAuth,
  requireRole('booker'),
  asyncHandler(async (req, res) => {
    const body = createSchema.parse(req.body);
    const booking = await BookingModel.findById(body.bookingId);
    if (!booking) {
      throw new AppError('Booking not found', HTTP_STATUS.NOT_FOUND);
    }
    if (booking.bookerId !== req.auth!.sub) {
      throw new AppError('Forbidden', HTTP_STATUS.FORBIDDEN);
    }
    if (!canReviewBooking(booking)) {
      throw new AppError(
        'You can review after the booking is completed',
        HTTP_STATUS.BAD_REQUEST,
      );
    }

    const existing = await ReviewModel.findOne({ bookingId: String(booking._id) });
    if (existing) {
      throw new AppError(
        'You already reviewed this booking',
        HTTP_STATUS.CONFLICT,
      );
    }

    const space = await SpaceModel.findById(booking.spaceId);
    if (!space) {
      throw new AppError('Space not found', HTTP_STATUS.NOT_FOUND);
    }

    const review = await ReviewModel.create({
      spaceId: String(space._id),
      bookingId: String(booking._id),
      bookerId: req.auth!.sub,
      bookerName: booking.bookerName || req.auth!.name,
      rating: body.rating,
      comment: body.comment?.trim() ?? '',
    });

    if (booking.status === 'confirmed') {
      booking.status = 'completed';
      await booking.save();
    }

    await recomputeSpaceRating(String(space._id));

    return sendSuccess(
      res,
      { review: mapReview(review) },
      'Review submitted',
      HTTP_STATUS.CREATED,
    );
  }),
);

export default reviewRouter;
