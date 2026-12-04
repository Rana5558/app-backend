import { Router } from 'express';
import bcrypt from 'bcrypt';
import { z } from 'zod';
import { requireAuth, signAccessToken } from '../../middleware/auth.js';
import { UserModel, type UserDocument } from '../users/user.model.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { sendSuccess } from '../../utils/apiResponse.js';
import { AppError } from '../../utils/AppError.js';
import { HTTP_STATUS } from '../../constants/index.js';
import { mapUser } from '../../utils/mappers.js';
import {
  defaultRolesForRegistration,
  ensureDualRoles,
  hasRole,
  type AppRole,
} from '../../utils/roles.js';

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

const switchRoleSchema = z.object({
  role: z.enum(['booker', 'host']),
});

function issueAuthPayload(user: UserDocument) {
  const mapped = mapUser(user);
  const accessToken = signAccessToken({
    sub: mapped.id,
    role: mapped.role as AppRole,
    email: mapped.email,
    name: mapped.name,
  });
  return { user: mapped, accessToken };
}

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
      roles: defaultRolesForRegistration(),
      businessName: body.businessName ?? '',
    });

    return sendSuccess(
      res,
      issueAuthPayload(user),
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

    await ensureDualRoles(user);

    return sendSuccess(res, issueAuthPayload(user), 'Logged in successfully');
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
    await ensureDualRoles(user);
    return sendSuccess(res, { user: mapUser(user) }, 'Current user');
  }),
);

/**
 * Switch active account mode (Host ↔ User) without re-authentication.
 * Preserves the same user session; issues a fresh access token with the new role claim.
 */
authRouter.post(
  '/switch-role',
  requireAuth,
  asyncHandler(async (req, res) => {
    const body = switchRoleSchema.parse(req.body);
    const user = await UserModel.findById(req.auth!.sub);
    if (!user) {
      throw new AppError('User not found', HTTP_STATUS.NOT_FOUND);
    }

    await ensureDualRoles(user);

    if (!hasRole(user, body.role)) {
      throw new AppError(
        'You do not have access to that account type',
        HTTP_STATUS.FORBIDDEN,
      );
    }

    if (user.role === body.role) {
      return sendSuccess(
        res,
        issueAuthPayload(user),
        `Already using ${body.role === 'host' ? 'Host' : 'User'} Account`,
      );
    }

    user.role = body.role;
    await user.save();

    const label = body.role === 'host' ? 'Host Account' : 'User Account';
    return sendSuccess(res, issueAuthPayload(user), `Switched to ${label}`);
  }),
);

export default authRouter;
