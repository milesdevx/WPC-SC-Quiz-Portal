import { NextResponse } from "next/server";
import { requireApiAuth } from "@/lib/auth/api-guard";
import { db } from "@/lib/db";

export async function GET() {
  const auth = await requireApiAuth();
  if (auth.error) return auth.error;

  const [items, unreadCount] = await Promise.all([
    db.notification.findMany({
      where: { userId: auth.session.user.id },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: {
        id: true,
        type: true,
        title: true,
        body: true,
        linkUrl: true,
        readAt: true,
        createdAt: true,
      },
    }),
    db.notification.count({
      where: { userId: auth.session.user.id, readAt: null },
    }),
  ]);

  return NextResponse.json({ items, unreadCount });
}
