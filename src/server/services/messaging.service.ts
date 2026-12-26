import { UserRole } from '@prisma/client';
import { AuthenticatedUser } from '@/lib/auth/session';
import { getVerifiedCollegeIds, isCollegeAdminFor } from '@/lib/auth/tenant';
import { AuthorizationError } from '@/lib/errors';

export interface ConversationAuthContext {
  id: string;
  collegeId?: string | null;
  participants: Array<{ userId: string; isBlocked?: boolean }>;
  item?: { collegeId: string } | null;
  claim?: { item?: { collegeId: string } | null } | null;
}

export function resolveConversationCollegeId(conv: ConversationAuthContext): string | null {
  return conv.collegeId || conv.claim?.item?.collegeId || conv.item?.collegeId || null;
}

export function authorizeConversationAccess(
  user: AuthenticatedUser,
  conv: ConversationAuthContext,
  options: { allowAdminRead?: boolean } = {}
): {
  isParticipant: boolean;
  isAdmin: boolean;
  collegeId: string | null;
} {
  const collegeId = resolveConversationCollegeId(conv);
  const isParticipant = conv.participants.some((p) => p.userId === user.id);
  const isPlatformAdmin = user.role === UserRole.PLATFORM_ADMIN;
  const isAdmin = isPlatformAdmin || (Boolean(collegeId) && isCollegeAdminFor(user, collegeId!));

  const hasActiveTenantMembership =
    !collegeId ||
    isPlatformAdmin ||
    isAdmin ||
    getVerifiedCollegeIds(user).includes(collegeId);

  if (options.allowAdminRead) {
    if ((isParticipant && hasActiveTenantMembership) || isAdmin) {
      return { isParticipant, isAdmin, collegeId };
    }
    throw new AuthorizationError('You are not authorized to access this conversation.');
  }

  if (!isParticipant || !hasActiveTenantMembership) {
    throw new AuthorizationError(
      !isParticipant
        ? 'Only conversation participants can perform this action.'
        : 'Active verified campus membership is required for this conversation.'
    );
  }

  return { isParticipant, isAdmin, collegeId };
}

export function isStaffRole(role: UserRole): boolean {
  return (
    role === UserRole.PLATFORM_ADMIN ||
    role === UserRole.COLLEGE_ADMIN ||
    role === UserRole.COLLEGE_MODERATOR ||
    role === UserRole.CAMPUS_SECURITY
  );
}
