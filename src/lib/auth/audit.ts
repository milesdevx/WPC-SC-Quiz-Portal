import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";

/**
 * Extracts the client IP only from trusted reverse-proxy headers (nginx) when
 * TRUST_PROXY=true. Otherwise returns null so clients cannot spoof X-Forwarded-For
 * or X-Real-IP headers directly against the Node process.
 */
export function extractRequestMeta(request?: Request): {
  ipAddress: string | null;
  userAgent: string | null;
} {
  if (!request) {
    return { ipAddress: null, userAgent: null };
  }
  const trustProxy = process.env.TRUST_PROXY === "true";
  let ipAddress: string | null = null;
  if (trustProxy) {
    // Prefer X-Real-IP set directly by nginx (`proxy_set_header X-Real-IP $remote_addr;`)
    const realIp = request.headers.get("x-real-ip")?.trim();
    const forwardedFor = request.headers.get("x-forwarded-for");
    // Use rightmost non-empty entry appended by the trusted proxy when X-Real-IP is absent
    const forwardedParts = forwardedFor
      ? forwardedFor
          .split(",")
          .map((part) => part.trim())
          .filter(Boolean)
      : [];
    const lastForwarded = forwardedParts.at(-1);
    ipAddress = (realIp || lastForwarded || null)?.slice(0, 64) ?? null;
  }
  const userAgent = request.headers.get("user-agent")?.slice(0, 512) ?? null;
  return { ipAddress, userAgent };
}

export async function writeAuditLog(params: {
  actorId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  metaJson?: Prisma.InputJsonValue;
  request?: Request;
}): Promise<void> {
  const { ipAddress, userAgent } = extractRequestMeta(params.request);
  await db.auditLog.create({
    data: {
      actorId: params.actorId ?? null,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId ?? null,
      ...(params.metaJson !== undefined ? { metaJson: params.metaJson } : {}),
      ipAddress,
      userAgent,
    },
  });
}
