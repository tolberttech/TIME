import { inviteBack, remindOfBalances, remindOfWorkDue } from "@/lib/daily-reminders";
import { openDueIntakes } from "@/lib/intakes";
import { forgetTries } from "@/lib/tries";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

// Called every morning by Vercel (vercel.json). Anyone may call it: it only sends reminders that are due,
// each of them once, and says nothing about them.
export async function GET() {
  // An intake whose opening day has come opens here if nobody visited yet, so that waiting students are told that morning.
  // One that fails does not stop the others.
  const done = await Promise.allSettled([remindOfWorkDue(), remindOfBalances(), inviteBack(), forgetTries(), openDueIntakes()]);
  for (const d of done) if (d.status === "rejected") console.error("A reminder failed:", d.reason);
  return Response.json({ ok: done.every((d) => d.status === "fulfilled") }, { headers: { "Cache-Control": "no-store" } });
}
