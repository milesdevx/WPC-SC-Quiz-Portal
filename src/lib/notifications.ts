import type { NotificationType } from "@/generated/prisma/client";
import { db } from "./db";

export async function createNotification(params: {
  userId: string;
  type?: NotificationType;
  title: string;
  body: string;
  linkUrl?: string;
}): Promise<void> {
  await db.notification.create({
    data: {
      userId: params.userId,
      type: params.type ?? "INFO",
      title: params.title.slice(0, 180),
      body: params.body,
      linkUrl: params.linkUrl?.slice(0, 512) ?? null,
    },
  });
}
