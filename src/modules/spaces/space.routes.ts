import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { SpaceModel } from './space.model.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { sendSuccess } from '../../utils/apiResponse.js';
import { AppError } from '../../utils/AppError.js';
import { HTTP_STATUS } from '../../constants/index.js';
import { mapSpace } from '../../utils/mappers.js';
import { calcDurationHours } from '../../utils/pricing.js';

const spaceRouter = Router();

const spaceBodySchema = z.object({
  name: z.string().min(2),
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
});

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
      mine,
    } = req.query;

    const filter: Record<string, unknown> = {};

    if (mine === 'true') {
      // caller must pass hostId for public listing of own spaces without auth in query;
      // preferred path is /spaces/mine
    }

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

    let spaces = await SpaceModel.find(filter).sort({ createdAt: -1 });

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

    return sendSuccess(
      res,
      { spaces: spaces.map(mapSpace) },
      'Spaces fetched',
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
    const space = await SpaceModel.create({
      ...body,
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

    Object.assign(space, body);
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
