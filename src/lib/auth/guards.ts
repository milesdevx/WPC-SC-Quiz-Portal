import { redirect } from "next/navigation";
import type { Role } from "@/generated/prisma/client";
import { getCurrentSessionState, type SessionInfo } from "./session";

export async function requirePageAuth(options?: {
  allowPasswordChangePending?: boolean;
}): Promise<SessionInfo> {
  const result = await getCurrentSessionState();
  if (result.status !== "active") {
    if (result.status === "expired") {
      redirect("/login?reason=expired");
    }
    if (result.status === "revoked") {
      redirect("/login?reason=revoked");
    }
    redirect("/login?reason=required");
  }
  const { session } = result;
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
