import { remindOfWorkDue } from "@/lib/due-reminders";

export const dynamic = "force-dynamic";

// Called every morning by Vercel (vercel.json). Anyone may call it: it only sends reminders that are due,
// each of them once, and says nothing about them.
export async function GET() {
  await remindOfWorkDue();
  return Response.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
