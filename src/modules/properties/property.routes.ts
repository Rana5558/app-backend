import { Router } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../../middleware/auth.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { sendSuccess } from '../../utils/apiResponse.js';
import { AppError } from '../../utils/AppError.js';
import { HTTP_STATUS } from '../../constants/index.js';
import { asGeoPoint, toGeoJsonPoint } from '../../utils/geo.js';
import { SpaceModel } from '../spaces/space.model.js';
import { PropertyModel } from './property.model.js';

const propertyRouter = Router();

const propertyBodySchema = z
  .object({
    name: z.string().min(2),
    address: z.string().min(1),
    city: z.string().min(1),
    state: z.string().optional().default(''),
    country: z.string().optional().default(''),
    postalCode: z.string().optional().default(''),
    latitude: z.number().min(-90).max(90).optional(),
    longitude: z.number().min(-180).max(180).optional(),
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

function mapProperty(
  doc: InstanceType<typeof PropertyModel>,
  spaceCount = 0,
) {
  return {
    id: String(doc._id),
    hostId: doc.hostId,
    name: doc.name,
    address: doc.address,
    city: doc.city,
    state: doc.state ?? '',
    country: doc.country ?? '',
    postalCode: doc.postalCode ?? '',
    latitude: (doc as { latitude?: number }).latitude,
    longitude: (doc as { longitude?: number }).longitude,
    spaceCount,
  };
}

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

propertyRouter.get(
  '/mine',
  requireAuth,
  requireRole('host'),
  asyncHandler(async (req, res) => {
    const hostId = req.auth!.sub;
    const properties = await PropertyModel.find({ hostId }).sort({
      createdAt: -1,
    });
    const counts = await SpaceModel.aggregate<{
      _id: string;
      count: number;
    }>([
      { $match: { hostId, propertyId: { $nin: ['', null] } } },
      { $group: { _id: '$propertyId', count: { $sum: 1 } } },
    ]);
    const countById = new Map(counts.map((c) => [String(c._id), c.count]));

    return sendSuccess(
      res,
      {
        properties: properties.map((p) =>
          mapProperty(p, countById.get(String(p._id)) ?? 0),
        ),
      },
      'Properties fetched',
    );
  }),
);

propertyRouter.get(
  '/:id',
  requireAuth,
  requireRole('host'),
  asyncHandler(async (req, res) => {
    const property = await PropertyModel.findById(req.params.id);
    if (!property || property.hostId !== req.auth!.sub) {
      throw new AppError('Property not found', HTTP_STATUS.NOT_FOUND);
    }
    const spaceCount = await SpaceModel.countDocuments({
      hostId: req.auth!.sub,
      propertyId: String(property._id),
    });
    return sendSuccess(
      res,
      { property: mapProperty(property, spaceCount) },
      'Property fetched',
    );
  }),
);

propertyRouter.post(
  '/',
  requireAuth,
  requireRole('host'),
  asyncHandler(async (req, res) => {
    const body = propertyBodySchema.parse(req.body);
    const payload = withGeoFields(body);
    const property = await PropertyModel.create({
      ...payload,
      hostId: req.auth!.sub,
    });
    return sendSuccess(
      res,
      { property: mapProperty(property, 0) },
      'Property created',
      HTTP_STATUS.CREATED,
    );
  }),
);

propertyRouter.put(
  '/:id',
  requireAuth,
  requireRole('host'),
  asyncHandler(async (req, res) => {
    const body = propertyBodySchema.parse(req.body);
    const property = await PropertyModel.findById(req.params.id);
    if (!property || property.hostId !== req.auth!.sub) {
      throw new AppError('Property not found', HTTP_STATUS.NOT_FOUND);
    }

    const payload = withGeoFields(body);
    Object.assign(property, payload);
    if (
      !asGeoPoint(
        (payload as { latitude?: number }).latitude,
        (payload as { longitude?: number }).longitude,
      )
    ) {
      property.set('latitude', undefined);
      property.set('longitude', undefined);
      property.set('location', undefined);
    }
    await property.save();

    const spaceCount = await SpaceModel.countDocuments({
      hostId: req.auth!.sub,
      propertyId: String(property._id),
    });

    return sendSuccess(
      res,
      { property: mapProperty(property, spaceCount) },
      'Property updated',
    );
  }),
);

propertyRouter.delete(
  '/:id',
  requireAuth,
  requireRole('host'),
  asyncHandler(async (req, res) => {
    const property = await PropertyModel.findById(req.params.id);
    if (!property || property.hostId !== req.auth!.sub) {
      throw new AppError('Property not found', HTTP_STATUS.NOT_FOUND);
    }

    const linked = await SpaceModel.countDocuments({
      hostId: req.auth!.sub,
      propertyId: String(property._id),
    });
    if (linked > 0) {
      throw new AppError(
        `Cannot delete: ${linked} workspace${linked === 1 ? '' : 's'} still linked. Unlink or move them first.`,
        HTTP_STATUS.BAD_REQUEST,
      );
    }

    await property.deleteOne();
    return sendSuccess(res, { deleted: true }, 'Property deleted');
  }),
);

export default propertyRouter;
