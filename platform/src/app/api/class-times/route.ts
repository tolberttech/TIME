import { classTimes } from "@/lib/class-times";
import { getCurrentUser } from "@/lib/session";

export const dynamic = "force-dynamic";

// The person's coming classes, for the reminders on their phone and on the open page.
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return Response.json({ sessions: [] }, { status: 401 });
  return Response.json(await classTimes(user), { headers: { "Cache-Control": "no-store" } });
}
