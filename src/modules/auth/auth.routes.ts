import { Router } from 'express';
import bcrypt from 'bcrypt';
import { z } from 'zod';
import { requireAuth, signAccessToken } from '../../middleware/auth.js';
import { UserModel } from '../users/user.model.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { sendSuccess } from '../../utils/apiResponse.js';
import { AppError } from '../../utils/AppError.js';
import { HTTP_STATUS } from '../../constants/index.js';
import { mapUser } from '../../utils/mappers.js';

const authRouter = Router();

const registerSchema = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  phone: z.string().optional().default(''),
  password: z.string().min(6),
  role: z.enum(['booker', 'host']),
  businessName: z.string().optional(),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

authRouter.post(
  '/register',
  asyncHandler(async (req, res) => {
    const body = registerSchema.parse(req.body);
    const existing = await UserModel.findOne({ email: body.email.toLowerCase() });
    if (existing) {
      throw new AppError('Email already registered', HTTP_STATUS.CONFLICT);
    }

    const passwordHash = await bcrypt.hash(body.password, 10);
    const user = await UserModel.create({
      name: body.name,
      email: body.email.toLowerCase(),
      phone: body.phone,
      passwordHash,
      role: body.role,
      businessName: body.businessName ?? '',
    });

    const mapped = mapUser(user);
    const accessToken = signAccessToken({
      sub: mapped.id,
      role: mapped.role,
      email: mapped.email,
      name: mapped.name,
    });

    return sendSuccess(
      res,
      { user: mapped, accessToken },
      'Registered successfully',
      HTTP_STATUS.CREATED,
    );
  }),
);

authRouter.post(
  '/login',
  asyncHandler(async (req, res) => {
    const body = loginSchema.parse(req.body);
    const user = await UserModel.findOne({ email: body.email.toLowerCase() });
    if (!user) {
      throw new AppError('Invalid email or password', HTTP_STATUS.UNAUTHORIZED);
    }

    const ok = await bcrypt.compare(body.password, user.passwordHash);
    if (!ok) {
      throw new AppError('Invalid email or password', HTTP_STATUS.UNAUTHORIZED);
    }

    const mapped = mapUser(user);
    const accessToken = signAccessToken({
      sub: mapped.id,
      role: mapped.role,
      email: mapped.email,
      name: mapped.name,
    });

    return sendSuccess(res, { user: mapped, accessToken }, 'Logged in successfully');
  }),
);

authRouter.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = await UserModel.findById(req.auth!.sub);
    if (!user) {
      throw new AppError('User not found', HTTP_STATUS.NOT_FOUND);
    }
    return sendSuccess(res, { user: mapUser(user) }, 'Current user');
  }),
);

export default authRouter;
