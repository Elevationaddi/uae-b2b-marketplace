import {
  MFA_REQUIRED_ROLES,
  effectiveCapabilities,
  type MeResponse,
  type MembershipRole,
  type WorkspaceKind,
} from '@app/contracts';
import type { PrismaClient, Session, User } from '@app/db';

/**
 * The signed-in user's profile and workspaces. Phase 9K: until a session passes the second
 * sign-in step (when it applies) the workspace list is withheld, so a password alone reveals
 * nothing about the user's companies.
 */
export async function buildMe(
  prisma: PrismaClient,
  user: User,
  session: Pick<Session, 'mfaVerifiedAt'> | null,
): Promise<MeResponse> {
  const all = await prisma.membership.findMany({
    where: { userId: user.id, status: 'ACTIVE' },
    include: { workspace: { include: { company: true } } },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });
  const roleRequires = all.some((m) => (MFA_REQUIRED_ROLES as readonly string[]).includes(m.role));
  const required = user.mfaEnabled || roleRequires;
  const verified = user.mfaEnabled && !!session?.mfaVerifiedAt;
  const memberships = required && !verified ? [] : all;
  return {
    user: {
      id: user.id,
      email: user.email,
      full_name: user.fullName,
      locale: user.locale,
      email_verified: user.emailVerifiedAt !== null,
    },
    workspaces: memberships.map((m) => ({
      id: m.workspace.id,
      kind: m.workspace.kind,
      status: m.workspace.status,
      role: m.role,
      company: {
        id: m.workspace.company.id,
        display_name: m.workspace.company.displayName,
        status: m.workspace.company.status,
      },
      capabilities: effectiveCapabilities(
        m.workspace.kind as WorkspaceKind,
        m.role as MembershipRole,
        m.workspace.status === 'ACTIVE' && m.workspace.company.status === 'APPROVED',
      ),
    })),
    mfa: { enabled: user.mfaEnabled, required, verified },
    can_create_company: user.emailVerifiedAt !== null && (!required || verified),
  };
}
