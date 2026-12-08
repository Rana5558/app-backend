import { BookingModel } from './booking.model.js';
import { SpaceModel } from '../spaces/space.model.js';
import { AppError } from '../../utils/AppError.js';
import { HTTP_STATUS } from '../../constants/index.js';
import { calcDurationHours, calcPaymentSummary } from '../../utils/pricing.js';

export type BookingSlotInput = {
  spaceId: string;
  date: string;
  startTime: string;
  endTime: string;
  notes?: string;
};

export type PreparedBooking = {
  spaceId: string;
  date: string;
  startTime: string;
  endTime: string;
  notes: string;
  durationHours: number;
  basePrice: number;
  serviceFee: number;
  totalPrice: number;
  spaceName: string;
};

/** Validates availability and returns server-authoritative pricing. */
export async function prepareBookingFromSlot(
  input: BookingSlotInput,
): Promise<PreparedBooking> {
  const space = await SpaceModel.findById(input.spaceId);
  if (!space || space.status !== 'published') {
    throw new AppError('Space not available', HTTP_STATUS.NOT_FOUND);
  }

  const durationHours = calcDurationHours(input.startTime, input.endTime);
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

  if (Array.isArray(space.blockedDates) && space.blockedDates.includes(input.date)) {
    throw new AppError(
      'This date is blocked by the host',
      HTTP_STATUS.BAD_REQUEST,
    );
  }

  const day = new Date(`${input.date}T12:00:00`).getDay();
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

  if (input.startTime < openTime || input.endTime > closeTime) {
    throw new AppError(
      `Selected time is outside operating hours (${openTime}–${closeTime})`,
      HTTP_STATUS.BAD_REQUEST,
    );
  }

  const conflict = await BookingModel.findOne({
    spaceId: String(space._id),
    date: input.date,
    status: { $in: ['pending', 'confirmed'] },
    startTime: { $lt: input.endTime },
    endTime: { $gt: input.startTime },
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

  return {
    spaceId: String(space._id),
    date: input.date,
    startTime: input.startTime,
    endTime: input.endTime,
    notes: input.notes ?? '',
    durationHours,
    basePrice: payment.basePrice,
    serviceFee: payment.serviceFee,
    totalPrice: payment.totalPrice,
    spaceName: space.name,
  };
}
