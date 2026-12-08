import bcrypt from 'bcrypt';
import { UserModel } from '../users/user.model.js';
import { SpaceModel } from '../spaces/space.model.js';
import { BookingModel } from '../bookings/booking.model.js';
import { ReviewModel } from '../reviews/review.model.js';
import { toGeoJsonPoint } from '../../utils/geo.js';

/** Demo SF pins used when seeding / backfilling coordinates. */
const DEMO_COORDS: Record<string, { latitude: number; longitude: number }> = {
  '120 Market Street': { latitude: 37.7936, longitude: -122.3965 },
  '88 Valencia St': { latitude: 37.7649, longitude: -122.4211 },
  '450 Folsom St': { latitude: 37.7859, longitude: -122.3965 },
};

function geoFields(address: string) {
  const pin = DEMO_COORDS[address];
  if (!pin) return {};
  return {
    latitude: pin.latitude,
    longitude: pin.longitude,
    location: toGeoJsonPoint(pin.latitude, pin.longitude),
  };
}

/** Backfill lat/lng + GeoJSON for existing demo listings missing coordinates. */
export async function ensureSpaceCoordinates(): Promise<void> {
  const missing = await SpaceModel.find({
    $or: [
      { latitude: { $exists: false } },
      { latitude: null },
      { location: { $exists: false } },
      { location: null },
    ],
  });

  let updated = 0;
  for (const space of missing) {
    const pin = DEMO_COORDS[space.address];
    if (!pin) continue;
    space.latitude = pin.latitude;
    space.longitude = pin.longitude;
    space.location = toGeoJsonPoint(pin.latitude, pin.longitude);
    await space.save();
    updated += 1;
  }

  if (updated > 0) {
    console.log(`[seed] Backfilled coordinates on ${updated} space(s)`);
  }
}

const IMG = {
  meeting:
    'https://images.unsplash.com/photo-1497366216548-37526070297c?w=1200&q=80',
  office:
    'https://images.unsplash.com/photo-1497366811353-6870744d04b2?w=1200&q=80',
  event:
    'https://images.unsplash.com/photo-1511578314322-379afb476865?w=1200&q=80',
  cowork:
    'https://images.unsplash.com/photo-1521737604893-d14cc237f11d?w=1200&q=80',
  studio:
    'https://images.unsplash.com/photo-1497366754035-f200968a6e72?w=1200&q=80',
  training:
    'https://images.unsplash.com/photo-1431540015161-0bf868a2d407?w=1200&q=80',
};

async function recomputeAllSpaceRatings(): Promise<void> {
  const stats = await ReviewModel.aggregate<{
    _id: string;
    avg: number;
    count: number;
  }>([
    {
      $group: {
        _id: '$spaceId',
        avg: { $avg: '$rating' },
        count: { $sum: 1 },
      },
    },
  ]);

  const bySpace = new Map(
    stats.map((row) => [
      row._id,
      {
        rating: Math.round(row.avg * 10) / 10,
        reviewCount: row.count,
      },
    ]),
  );

  const spaces = await SpaceModel.find({}, { _id: 1, rating: 1, reviewCount: 1 });
  const ops = spaces.map((space) => {
    const spaceId = String(space._id);
    const next = bySpace.get(spaceId) ?? { rating: 0, reviewCount: 0 };
    return {
      updateOne: {
        filter: { _id: space._id },
        update: {
          $set: {
            rating: next.rating,
            reviewCount: next.reviewCount,
          },
        },
      },
    };
  });

  if (ops.length > 0) {
    await SpaceModel.bulkWrite(ops);
  }
}

/** Keeps listing stars in sync with real Review docs (fixes stale seed counts). */
export async function syncSpaceReviewStats(): Promise<void> {
  await recomputeAllSpaceRatings();
  console.log('[seed] Space rating aggregates synced from reviews');
}

/**
 * Backfill a few demo guest reviews on published spaces that still have none,
 * then keep listing rating aggregates honest.
 */
export async function ensureDemoReviews(): Promise<void> {
  await syncSpaceReviewStats();

  const reviewed = new Set(
    (await ReviewModel.distinct('spaceId')).map((id) => String(id)),
  );
  const published = await SpaceModel.find({ status: 'published' })
    .sort({ createdAt: 1 })
    .limit(40);
  const spaces = published.filter(
    (space) => !reviewed.has(String(space._id)),
  );

  if (spaces.length === 0) {
    return;
  }

  const booker =
    (await UserModel.findOne({ email: 'alex@example.com' })) ??
    (await UserModel.findOne({ roles: 'booker' }));

  const samples = [
    {
      bookerName: 'Alex Morgan',
      rating: 5,
      comment: 'Clean space, fast Wi‑Fi, and easy check-in. Would book again.',
    },
    {
      bookerName: 'Priya Shah',
      rating: 4,
      comment: 'Great location and lighting. Could use one more power outlet.',
    },
    {
      bookerName: 'Sam Rivera',
      rating: 5,
      comment: 'Perfect for a focused workday. Quiet and well maintained.',
    },
  ];

  const docs = [];
  for (let i = 0; i < spaces.length; i += 1) {
    const space = spaces[i];
    const pick = samples[i % samples.length];
    docs.push({
      spaceId: String(space._id),
      bookingId: `seed-review-${String(space._id)}-a`,
      bookerId: booker ? String(booker._id) : 'seed-booker',
      bookerName: pick.bookerName,
      rating: pick.rating,
      comment: pick.comment,
    });
    if (i < 2) {
      const extra = samples[(i + 1) % samples.length];
      docs.push({
        spaceId: String(space._id),
        bookingId: `seed-review-${String(space._id)}-b`,
        bookerId: booker ? String(booker._id) : 'seed-booker',
        bookerName: extra.bookerName,
        rating: extra.rating,
        comment: extra.comment,
      });
    }
  }

  try {
    await ReviewModel.insertMany(docs, { ordered: false });
  } catch (error) {
    // Ignore duplicate bookingId races on restart.
    console.warn('[seed] Demo review insert skipped duplicates');
  }
  await syncSpaceReviewStats();
  console.log(`[seed] Ensured demo reviews on ${spaces.length} spaces`);
}

export async function seedIfEmpty(): Promise<void> {
  const userCount = await UserModel.countDocuments();
  if (userCount > 0) {
    console.log('[seed] Users already present — skipping seed');
    return;
  }

  console.log('[seed] Seeding demo users and spaces…');

  const passwordHash = await bcrypt.hash('password123', 10);

  const booker = await UserModel.create({
    name: 'Alex Morgan',
    email: 'alex@example.com',
    phone: '+1 555 0101',
    passwordHash,
    role: 'booker',
    roles: ['booker', 'host'],
  });

  const host = await UserModel.create({
    name: 'Jordan Lee',
    email: 'jordan@example.com',
    phone: '+1 555 0202',
    passwordHash,
    role: 'host',
    roles: ['booker', 'host'],
    businessName: 'Harbor Workspace Co.',
  });

  const spaces = await SpaceModel.insertMany([
    {
      hostId: String(host._id),
      name: 'Glassline Meeting Room',
      category: 'meeting',
      description:
        'Bright meeting room with floor-to-ceiling windows and hybrid AV.',
      capacity: 8,
      pricingType: 'hourly',
      price: 2500,
      minimumDurationHours: 1,
      amenities: ['wifi', 'tv', 'whiteboard', 'ac', 'conference'],
      photos: [IMG.meeting],
      rules: 'Leave the room tidy. No overnight use.',
      status: 'published',
      rating: 0,
      reviewCount: 0,
      city: 'San Francisco',
      address: '120 Market Street',
      ...geoFields('120 Market Street'),
      availableDays: [1, 2, 3, 4, 5],
      openTime: '08:00',
      closeTime: '20:00',
    },
    {
      hostId: String(host._id),
      name: 'Executive Cabin',
      category: 'office',
      description: 'Private office cabin for focused workdays.',
      capacity: 2,
      pricingType: 'daily',
      price: 4500,
      amenities: ['wifi', 'ac', 'parking'],
      photos: [IMG.office],
      rules: 'Quiet zone.',
      status: 'published',
      rating: 0,
      reviewCount: 0,
      city: 'San Francisco',
      address: '120 Market Street',
      ...geoFields('120 Market Street'),
      availableDays: [1, 2, 3, 4, 5],
      openTime: '09:00',
      closeTime: '18:00',
    },
    {
      hostId: String(host._id),
      name: 'Valencia Event Loft',
      category: 'event',
      description: 'Open loft for launches, workshops, and gatherings.',
      capacity: 40,
      pricingType: 'hourly',
      price: 7000,
      minimumDurationHours: 2,
      amenities: ['wifi', 'projector', 'kitchen', 'parking', 'ac'],
      photos: [IMG.event],
      rules: 'Music limits after 9pm.',
      status: 'published',
      rating: 0,
      reviewCount: 0,
      city: 'San Francisco',
      address: '88 Valencia St',
      ...geoFields('88 Valencia St'),
      availableDays: [0, 1, 2, 3, 4, 5, 6],
      openTime: '10:00',
      closeTime: '22:00',
    },
    {
      hostId: String(host._id),
      name: 'Shared Co-working Bay',
      category: 'coworking',
      description: 'Hot-desk bay in a lively co-working floor.',
      capacity: 6,
      pricingType: 'hourly',
      price: 999,
      amenities: ['wifi', 'kitchen', 'ac', 'parking'],
      photos: [IMG.cowork],
      rules: 'Leave desks clear.',
      status: 'published',
      rating: 0,
      reviewCount: 0,
      city: 'San Francisco',
      address: '88 Valencia St',
      ...geoFields('88 Valencia St'),
      availableDays: [1, 2, 3, 4, 5],
      openTime: '08:00',
      closeTime: '19:00',
    },
    {
      hostId: String(host._id),
      name: 'Daylight Creative Studio',
      category: 'studio',
      description: 'North-facing studio with soft natural light.',
      capacity: 10,
      pricingType: 'hourly',
      price: 3500,
      amenities: ['wifi', 'ac', 'parking', 'tv'],
      photos: [IMG.studio],
      rules: 'No spray paint indoors.',
      status: 'published',
      rating: 0,
      reviewCount: 0,
      city: 'San Francisco',
      address: '450 Folsom St',
      ...geoFields('450 Folsom St'),
      availableDays: [1, 2, 3, 4, 5, 6],
      openTime: '09:00',
      closeTime: '21:00',
    },
    {
      hostId: String(host._id),
      name: 'Training Room B',
      category: 'training',
      description: 'Classroom-style training room with projector.',
      capacity: 20,
      pricingType: 'daily',
      price: 12000,
      amenities: ['wifi', 'projector', 'whiteboard', 'ac', 'conference'],
      photos: [IMG.training],
      rules: 'Max 20 attendees.',
      status: 'published',
      rating: 0,
      reviewCount: 0,
      city: 'San Francisco',
      address: '450 Folsom St',
      ...geoFields('450 Folsom St'),
      availableDays: [1, 2, 3, 4, 5],
      openTime: '08:00',
      closeTime: '18:00',
    },
  ]);

  await BookingModel.create({
    spaceId: String(spaces[0]._id),
    bookerId: String(booker._id),
    bookerName: booker.name,
    bookerEmail: booker.email,
    date: '2026-12-02',
    startTime: '10:00',
    endTime: '12:00',
    durationHours: 2,
    basePrice: 5000,
    serviceFee: 400,
    totalPrice: 5400,
    status: 'confirmed',
  });

  console.log('[seed] Seed complete');
  console.log('[seed] Demo booker: alex@example.com / password123');
  console.log('[seed] Demo host:   jordan@example.com / password123');
}
