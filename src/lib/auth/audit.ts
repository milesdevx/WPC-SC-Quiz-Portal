import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";

export function extractRequestMeta(request?: Request): {
  ipAddress: string | null;
  userAgent: string | null;
} {
  if (!request) {
    return { ipAddress: null, userAgent: null };
  }
  const forwardedFor = request.headers.get("x-forwarded-for");
  const realIp = request.headers.get("x-real-ip");
  const ipAddress = (forwardedFor?.split(",")[0]?.trim() || realIp || null)?.slice(0, 64) ?? null;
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
