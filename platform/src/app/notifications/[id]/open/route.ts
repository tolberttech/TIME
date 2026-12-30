import { redirect } from "next/navigation";
import { prisma } from "@/lib/db";
import { requireUser } from "@/lib/session";

export const dynamic = "force-dynamic";

// Opens what a notification is about. Having opened it, the person has read it.
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  const { id } = await params;
  const n = await prisma.notification.findFirst({ where: { id, userId: user.id }, select: { href: true, readAt: true } });
  if (n && !n.readAt) await prisma.notification.updateMany({ where: { id, userId: user.id, readAt: null }, data: { readAt: new Date() } });
  // Only ever a page of this site.
  redirect(n?.href && /^\/(?![/\\])/.test(n.href) ? n.href : "/notifications");
}
