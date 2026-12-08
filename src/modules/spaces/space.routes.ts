import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { SpaceModel } from './space.model.js';
import { PropertyModel } from '../properties/property.model.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { sendSuccess } from '../../utils/apiResponse.js';
import { AppError } from '../../utils/AppError.js';
import { HTTP_STATUS } from '../../constants/index.js';
import { mapSpace } from '../../utils/mappers.js';
import { calcDurationHours } from '../../utils/pricing.js';
import {
  asGeoPoint,
  haversineMeters,
  toGeoJsonPoint,
} from '../../utils/geo.js';

async function assertOwnedProperty(propertyId: string | undefined, hostId: string) {
  if (!propertyId) return;
  const property = await PropertyModel.findById(propertyId);
  if (!property || property.hostId !== hostId) {
    throw new AppError('Property not found', HTTP_STATUS.BAD_REQUEST);
  }
}

const spaceRouter = Router();

const spaceBodySchema = z
  .object({
    name: z.string().min(2),
    propertyId: z.string().optional().default(''),
    category: z.enum([
      'meeting',
      'office',
      'event',
      'coworking',
      'studio',
      'training',
    ]),
    description: z.string().default(''),
    capacity: z.number().int().min(1),
    pricingType: z.enum(['hourly', 'daily']),
    price: z.number().min(0),
    minimumDurationHours: z.number().min(0).optional().default(1),
    amenities: z.array(z.string()).default([]),
    photos: z.array(z.string()).default([]),
    rules: z.string().default(''),
    status: z.enum(['draft', 'published', 'inactive']).default('draft'),
    city: z.string().min(1),
    address: z.string().min(1),
    state: z.string().optional().default(''),
    country: z.string().optional().default(''),
    postalCode: z.string().optional().default(''),
    latitude: z.number().min(-90).max(90).optional(),
    longitude: z.number().min(-180).max(180).optional(),
    availableDays: z.array(z.number().int().min(0).max(6)).default([1, 2, 3, 4, 5]),
    openTime: z.string().default('09:00'),
    closeTime: z.string().default('18:00'),
    weeklyHours: z
      .array(
        z.object({
          day: z.number().int().min(0).max(6),
          open: z.boolean(),
          openTime: z.string().min(4),
          closeTime: z.string().min(4),
        }),
      )
      .optional()
      .default([]),
    blockedDates: z.array(z.string().min(8)).optional().default([]),
  })
  .superRefine((body, ctx) => {
    const hasLat = body.latitude != null;
    const hasLng = body.longitude != null;
    if (hasLat !== hasLng) {
      ctx.addIssue({
        code: 'custom',
        message: 'latitude and longitude must be provided together',
        path: ['latitude'],
      });
    }
  });

function withGeoFields<T extends Record<string, unknown>>(body: T) {
  const { latitude: _lat, longitude: _lng, ...rest } = body;
  const point = asGeoPoint(body.latitude, body.longitude);

  if (point) {
    return {
      ...rest,
      latitude: point.latitude,
      longitude: point.longitude,
      location: toGeoJsonPoint(point.latitude, point.longitude),
    };
  }

  return { ...rest };
}

spaceRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    const {
      location = '',
      category = 'all',
      capacity = '1',
      minPrice,
      maxPrice,
      amenities = '',
      minRating,
      startTime = '10:00',
      endTime = '12:00',
      hostId,
      status,
      lat,
      lng,
      radiusKm,
    } = req.query;

    const filter: Record<string, unknown> = {};

    if (typeof hostId === 'string' && hostId) {
      filter.hostId = hostId;
    }

    if (typeof status === 'string' && status) {
      filter.status = status;
    } else if (!hostId) {
      filter.status = 'published';
    }

    if (typeof category === 'string' && category !== 'all') {
      filter.category = category;
    }

    const capacityNum = Number(capacity) || 1;
    filter.capacity = { $gte: capacityNum };

    if (minPrice != null || maxPrice != null) {
      filter.price = {
        ...(minPrice != null ? { $gte: Number(minPrice) } : {}),
        ...(maxPrice != null ? { $lte: Number(maxPrice) } : {}),
      };
    }

    if (minRating != null) {
      filter.rating = { $gte: Number(minRating) };
    }

    const amenityList =
      typeof amenities === 'string' && amenities.length
        ? amenities.split(',').filter(Boolean)
        : [];
    if (amenityList.length) {
      filter.amenities = { $all: amenityList };
    }

    const userPoint = asGeoPoint(
      lat != null ? Number(lat) : NaN,
      lng != null ? Number(lng) : NaN,
    );
    const radius = radiusKm != null ? Number(radiusKm) : 25;
    const nearby =
      userPoint != null && Number.isFinite(radius) && radius > 0;

    if (nearby && userPoint) {
      filter.location = {
        $near: {
          $geometry: {
            type: 'Point',
            coordinates: [userPoint.longitude, userPoint.latitude],
          },
          $maxDistance: radius * 1000,
        },
      };
    }

    let spaces = nearby
      ? await SpaceModel.find(filter)
      : await SpaceModel.find(filter).sort({ createdAt: -1 });

    if (typeof location === 'string' && location.trim()) {
      const q = location.trim().toLowerCase();
      spaces = spaces.filter(
        (s) =>
          s.city.toLowerCase().includes(q) ||
          s.address.toLowerCase().includes(q) ||
          s.name.toLowerCase().includes(q),
      );
    }

    const duration = calcDurationHours(String(startTime), String(endTime));
    if (duration > 0) {
      spaces = spaces.filter(
        (s) =>
          s.minimumDurationHours == null ||
          duration >= (s.minimumDurationHours as number),
      );
    }

    // Fallback when older documents lack a GeoJSON `location` field.
    if (nearby && spaces.length === 0) {
      const restFilter = { ...filter };
      delete restFilter.location;
      let fallback = await SpaceModel.find(restFilter).sort({ createdAt: -1 });
      if (typeof location === 'string' && location.trim()) {
        const q = location.trim().toLowerCase();
        fallback = fallback.filter(
          (s) =>
            s.city.toLowerCase().includes(q) ||
            s.address.toLowerCase().includes(q) ||
            s.name.toLowerCase().includes(q),
        );
      }
      if (duration > 0) {
        fallback = fallback.filter(
          (s) =>
            s.minimumDurationHours == null ||
            duration >= (s.minimumDurationHours as number),
        );
      }
      spaces = fallback
        .map((s) => {
          if (!userPoint) return null;
          const point = asGeoPoint(
            (s as { latitude?: number }).latitude,
            (s as { longitude?: number }).longitude,
          );
          if (!point) return null;
          const meters = haversineMeters(userPoint, point);
          return { space: s, meters };
        })
        .filter(
          (row): row is { space: (typeof spaces)[number]; meters: number } =>
            Boolean(row && row.meters <= radius * 1000),
        )
        .sort((a, b) => a.meters - b.meters)
        .map((row) => row.space);
    }

    return sendSuccess(
      res,
      { spaces: spaces.map(mapSpace) },
      nearby ? 'Nearby spaces fetched' : 'Spaces fetched',
    );
  }),
);

spaceRouter.get(
  '/mine',
  requireAuth,
  requireRole('host'),
  asyncHandler(async (req, res) => {
    const spaces = await SpaceModel.find({ hostId: req.auth!.sub }).sort({
      createdAt: -1,
    });
    return sendSuccess(
      res,
      { spaces: spaces.map(mapSpace) },
      'Host spaces fetched',
    );
  }),
);

spaceRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const space = await SpaceModel.findById(req.params.id);
    if (!space) {
      throw new AppError('Space not found', HTTP_STATUS.NOT_FOUND);
    }
    return sendSuccess(res, { space: mapSpace(space) }, 'Space fetched');
  }),
);

spaceRouter.post(
  '/',
  requireAuth,
  requireRole('host'),
  asyncHandler(async (req, res) => {
    const body = spaceBodySchema.parse(req.body);
    await assertOwnedProperty(body.propertyId, req.auth!.sub);
    const payload = withGeoFields(body);
    const space = await SpaceModel.create({
      ...payload,
      hostId: req.auth!.sub,
      photos:
        body.photos.length > 0
          ? body.photos
          : [
              'https://images.unsplash.com/photo-1497366216548-37526070297c?w=1200&q=80',
            ],
    });
    return sendSuccess(
      res,
      { space: mapSpace(space) },
      'Space created',
      HTTP_STATUS.CREATED,
    );
  }),
);

spaceRouter.put(
  '/:id',
  requireAuth,
  requireRole('host'),
  asyncHandler(async (req, res) => {
    const body = spaceBodySchema.parse(req.body);
    const space = await SpaceModel.findById(req.params.id);
    if (!space) {
      throw new AppError('Space not found', HTTP_STATUS.NOT_FOUND);
    }
    if (space.hostId !== req.auth!.sub) {
      throw new AppError('You can only edit your own spaces', HTTP_STATUS.FORBIDDEN);
    }
    await assertOwnedProperty(body.propertyId, req.auth!.sub);

    const payload = withGeoFields(body);
    Object.assign(space, payload);
    if (!asGeoPoint(
      (payload as { latitude?: number }).latitude,
      (payload as { longitude?: number }).longitude,
    )) {
      space.set('latitude', undefined);
      space.set('longitude', undefined);
      space.set('location', undefined);
    }
    if (!space.photos?.length) {
      space.photos = [
        'https://images.unsplash.com/photo-1497366216548-37526070297c?w=1200&q=80',
      ];
    }
    await space.save();
    return sendSuccess(res, { space: mapSpace(space) }, 'Space updated');
  }),
);

export default spaceRouter;
