import type { NotificationType } from "@/generated/prisma/client";
import { db } from "./db";

export async function createNotification(params: {
  userId: string;
  type?: NotificationType;
  title: string;
  body: string;
  linkUrl?: string;
}): Promise<void> {
  try {
    await db.notification.create({
      data: {
        userId: params.userId,
        type: params.type ?? "INFO",
        title: params.title.slice(0, 180),
        body: params.body,
        linkUrl: params.linkUrl?.slice(0, 512) ?? null,
      },
    });
  } catch {
    // Notifications are best-effort and must never break core workflows.
  }
}

export async function createNotificationsForUsers(params: {
  userIds: string[];
  type?: NotificationType;
  title: string;
  body: string;
  linkUrl?: string;
}): Promise<void> {
  const uniqueIds = Array.from(new Set(params.userIds.filter(Boolean)));
  if (uniqueIds.length === 0) return;

  try {
    await db.notification.createMany({
      data: uniqueIds.map((userId) => ({
        userId,
        type: params.type ?? "INFO",
        title: params.title.slice(0, 180),
        body: params.body,
        linkUrl: params.linkUrl?.slice(0, 512) ?? null,
      })),
    });
  } catch {
    // Notifications are best-effort and must never break core workflows.
  }
}

export async function getDeptHeadUserIdsForDepartment(departmentId: string): Promise<string[]> {
  try {
    const users = await db.user.findMany({
      where: {
        role: "DEPT_HEAD",
        status: "ACTIVE",
        archivedAt: null,
        OR: [{ departmentId }, { headedDepartments: { some: { id: departmentId } } }],
      },
      select: { id: true },
    });
    return users.map((u) => u.id);
  } catch {
    return [];
  }
}
