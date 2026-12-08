import { Router } from 'express';
import bcrypt from 'bcrypt';
import crypto from 'crypto';
import { z } from 'zod';
import { requireAuth, signAccessToken } from '../../middleware/auth.js';
import { UserModel, type UserDocument } from '../users/user.model.js';
import { PasswordResetModel } from './passwordReset.model.js';
import { asyncHandler } from '../../utils/asyncHandler.js';
import { sendSuccess } from '../../utils/apiResponse.js';
import { AppError } from '../../utils/AppError.js';
import { HTTP_STATUS } from '../../constants/index.js';
import { mapUser } from '../../utils/mappers.js';
import { env } from '../../config/env.js';
import { isMailConfigured, sendMail } from '../../utils/mail.js';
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

const forgotSchema = z.object({
  email: z.string().email(),
});

const resetSchema = z.object({
  email: z.string().email(),
  code: z.string().min(4).max(12),
  password: z.string().min(6),
});

function generateResetCode() {
  return String(crypto.randomInt(100000, 999999));
}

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

/**
 * Request a password reset code.
 * Always returns a generic success message (no email enumeration).
 * When SMTP is configured, emails the 6-digit code.
 * In development without SMTP, also returns `devResetCode` for local testing.
 */
authRouter.post(
  '/forgot-password',
  asyncHandler(async (req, res) => {
    const body = forgotSchema.parse(req.body);
    const email = body.email.toLowerCase().trim();
    const user = await UserModel.findOne({ email });

    if (!user) {
      return sendSuccess(
        res,
        { sent: true, emailDelivery: isMailConfigured() ? 'smtp' : 'logged' },
        'If an account exists for that email, a reset code has been sent',
      );
    }

    const code = generateResetCode();
    const codeHash = await bcrypt.hash(code, 10);
    const expiresAt = new Date(Date.now() + 15 * 60 * 1000);

    await PasswordResetModel.deleteMany({ email, usedAt: null });
    await PasswordResetModel.create({ email, codeHash, expiresAt });

    const appName = env.APP_NAME || 'Offility';
    const mailResult = await sendMail({
      to: email,
      subject: `${appName} password reset code`,
      text: [
        `Hi ${user.name},`,
        '',
        `Your ${appName} password reset code is: ${code}`,
        '',
        'This code expires in 15 minutes.',
        'If you did not request a reset, you can ignore this email.',
      ].join('\n'),
      html: `
        <div style="font-family: Arial, sans-serif; line-height: 1.5; color: #1D3557;">
          <p>Hi ${user.name},</p>
          <p>Your <strong>${appName}</strong> password reset code is:</p>
          <p style="font-size: 28px; letter-spacing: 4px; font-weight: bold; color: #FF6B6B;">${code}</p>
          <p>This code expires in 15 minutes.</p>
          <p style="color:#5C6B7A;">If you did not request a reset, you can ignore this email.</p>
        </div>
      `,
    });

    const payload: {
      sent: boolean;
      emailDelivery: string;
      devResetCode?: string;
    } = {
      sent: true,
      emailDelivery: mailResult.delivered ? 'smtp' : 'logged',
    };

    // Only expose code in the app when email could not be delivered (local/dev fallback).
    if (!mailResult.delivered && env.NODE_ENV === 'development') {
      payload.devResetCode = code;
    }

    return sendSuccess(
      res,
      payload,
      mailResult.delivered
        ? 'Reset code sent to your email'
        : 'If an account exists for that email, a reset code has been sent',
    );
  }),
);

authRouter.post(
  '/reset-password',
  asyncHandler(async (req, res) => {
    const body = resetSchema.parse(req.body);
    const email = body.email.toLowerCase().trim();
    const code = body.code.trim();

    const reset = await PasswordResetModel.findOne({
      email,
      usedAt: null,
      expiresAt: { $gt: new Date() },
    }).sort({ createdAt: -1 });

    if (!reset) {
      throw new AppError(
        'Invalid or expired reset code',
        HTTP_STATUS.BAD_REQUEST,
      );
    }

    const ok = await bcrypt.compare(code, reset.codeHash);
    if (!ok) {
      throw new AppError(
        'Invalid or expired reset code',
        HTTP_STATUS.BAD_REQUEST,
      );
    }

    const user = await UserModel.findOne({ email });
    if (!user) {
      throw new AppError('User not found', HTTP_STATUS.NOT_FOUND);
    }

    user.passwordHash = await bcrypt.hash(body.password, 10);
    await user.save();

    reset.usedAt = new Date();
    await reset.save();
    await PasswordResetModel.deleteMany({
      email,
      _id: { $ne: reset._id },
    });

    return sendSuccess(res, { reset: true }, 'Password updated successfully');
  }),
);

export default authRouter;
