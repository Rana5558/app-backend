import { UserModel, type UserDocument } from '../modules/users/user.model.js';

export type AppRole = 'booker' | 'host';

const ALL_ROLES: AppRole[] = ['booker', 'host'];

/** Normalize legacy single-role users and ensure roles[] is present. */
export function resolveUserRoles(user: {
  role: string;
  roles?: unknown;
}): AppRole[] {
  const raw = user.roles;
  if (Array.isArray(raw) && raw.length > 0) {
    const cleaned = raw.filter(
      (r): r is AppRole => r === 'booker' || r === 'host',
    );
    if (cleaned.length > 0) return [...new Set(cleaned)];
  }

  const active = user.role === 'host' ? 'host' : 'booker';
  return [active];
}

export function hasRole(
  user: { role: string; roles?: unknown },
  role: AppRole,
): boolean {
  return resolveUserRoles(user).includes(role);
}

/** Marketplace accounts can use both Host and User modes. */
export function defaultRolesForRegistration(): AppRole[] {
  return [...ALL_ROLES];
}

/**
 * Initialize `roles` for legacy documents that only have `role`.
 * Grants both Host and User so marketplace accounts can switch.
 * Does not expand an explicitly restricted single-role `roles` array.
 */
export async function ensureDualRoles(user: UserDocument): Promise<UserDocument> {
  const current = (user as { roles?: AppRole[] }).roles;
  const missing = !Array.isArray(current) || current.length === 0;

  if (missing) {
    const nextRoles = defaultRolesForRegistration();
    await UserModel.updateOne({ _id: user._id }, { $set: { roles: nextRoles } });
    (user as { roles?: AppRole[] }).roles = nextRoles;
  }

  return user;
}
