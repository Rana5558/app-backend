import type { BookingDocument } from '../modules/bookings/booking.model.js';
import type { SpaceDocument } from '../modules/spaces/space.model.js';
import type { UserDocument } from '../modules/users/user.model.js';
import { resolveUserRoles } from './roles.js';

export function mapUser(user: UserDocument) {
  const roles = resolveUserRoles(user);
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    phone: user.phone ?? '',
    role: user.role,
    roles,
    businessName: user.businessName || undefined,
    avatarUrl: user.avatarUrl || undefined,
    favoriteSpaceIds: user.favoriteSpaceIds ?? [],
  };
}

export function mapSpace(space: SpaceDocument) {
  return {
    id: String(space._id),
    propertyId: space.propertyId || '',
    hostId: space.hostId,
    name: space.name,
    category: space.category,
    description: space.description,
    capacity: space.capacity,
    pricingType: space.pricingType,
    price: space.price,
    minimumDurationHours: space.minimumDurationHours,
    amenities: space.amenities,
    photos: space.photos,
    rules: space.rules,
    status: space.status,
    rating: space.rating,
    reviewCount: space.reviewCount,
    city: space.city,
    address: space.address,
    state: space.state ?? '',
    country: space.country ?? '',
    postalCode: space.postalCode ?? '',
    availableDays: space.availableDays,
    openTime: space.openTime,
    closeTime: space.closeTime,
    weeklyHours: Array.isArray(space.weeklyHours) ? space.weeklyHours : [],
    blockedDates: Array.isArray(space.blockedDates) ? space.blockedDates : [],
  };
}

export function mapBooking(booking: BookingDocument) {
  return {
    id: String(booking._id),
    spaceId: booking.spaceId,
    bookerId: booking.bookerId,
    bookerName: booking.bookerName,
    bookerEmail: booking.bookerEmail,
    date: booking.date,
    startTime: booking.startTime,
    endTime: booking.endTime,
    durationHours: booking.durationHours,
    basePrice: booking.basePrice,
    serviceFee: booking.serviceFee,
    totalPrice: booking.totalPrice,
    status: booking.status,
    notes: booking.notes || undefined,
    createdAt:
      (booking as { createdAt?: Date }).createdAt?.toISOString?.() ??
      new Date().toISOString(),
  };
}
