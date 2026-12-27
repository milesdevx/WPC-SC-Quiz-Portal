import { redirect } from "next/navigation";
import type { Role } from "@/generated/prisma/client";
import { getCurrentSession, type SessionInfo } from "./session";

export async function requirePageAuth(options?: {
  allowPasswordChangePending?: boolean;
}): Promise<SessionInfo> {
  const session = await getCurrentSession();
  if (!session) {
    redirect("/login");
  }
  if (session.user.mustChangePassword && !options?.allowPasswordChangePending) {
    redirect("/change-password");
  }
  return session;
}

export async function requirePageRole(allowedRoles: readonly Role[]): Promise<SessionInfo> {
  const session = await requirePageAuth();
  if (!allowedRoles.includes(session.user.role)) {
    redirect("/forbidden");
  }
  return session;
}
