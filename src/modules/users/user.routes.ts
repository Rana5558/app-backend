import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../../middleware/auth.js';
import { UserModel } from './user.model.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { sendSuccess } from '../../utils/apiResponse.js';
import { AppError } from '../../utils/AppError.js';
import { HTTP_STATUS } from '../../constants/index.js';
import { mapUser } from '../../utils/mappers.js';

const userRouter = Router();

userRouter.patch(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const schema = z.object({
      name: z.string().min(2).optional(),
      phone: z.string().optional(),
      businessName: z.string().optional(),
      /** JPEG/PNG data-URI or remote URL; empty string clears the photo. */
      avatarUrl: z
        .string()
        .max(1_800_000)
        .optional()
        .refine(
          (v) =>
            v == null ||
            v === '' ||
            v.startsWith('data:image/') ||
            /^https?:\/\//i.test(v),
          'Avatar must be an image data URI or URL',
        ),
    });
    const body = schema.parse(req.body);
    const user = await UserModel.findById(req.auth!.sub);
    if (!user) throw new AppError('User not found', HTTP_STATUS.NOT_FOUND);

    if (body.name != null) user.name = body.name;
    if (body.phone != null) user.phone = body.phone;
    if (body.businessName != null) user.businessName = body.businessName;
    if (body.avatarUrl != null) user.avatarUrl = body.avatarUrl;
    await user.save();

    return sendSuccess(res, { user: mapUser(user) }, 'Profile updated');
  }),
);

userRouter.get(
  '/me/favorites',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = await UserModel.findById(req.auth!.sub);
    if (!user) throw new AppError('User not found', HTTP_STATUS.NOT_FOUND);
    return sendSuccess(
      res,
      { favoriteSpaceIds: user.favoriteSpaceIds ?? [] },
      'Favorites fetched',
    );
  }),
);

userRouter.post(
  '/me/favorites/:spaceId',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = await UserModel.findById(req.auth!.sub);
    if (!user) throw new AppError('User not found', HTTP_STATUS.NOT_FOUND);

    const spaceId = String(req.params.spaceId);
    const set = new Set(user.favoriteSpaceIds ?? []);
    if (set.has(spaceId)) set.delete(spaceId);
    else set.add(spaceId);
    user.favoriteSpaceIds = [...set];
    await user.save();

    return sendSuccess(
      res,
      { favoriteSpaceIds: user.favoriteSpaceIds },
      'Favorites updated',
    );
  }),
);

export default userRouter;
