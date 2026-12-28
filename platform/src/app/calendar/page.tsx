import Link from "next/link";
import { Icon } from "@/components/icons";
import { calendarFor, type CalendarItem } from "@/lib/calendar";
import { dayDistance } from "@/lib/progress";
import { requireUser } from "@/lib/session";

export const metadata = { title: "Calendar" };

// Liberia keeps GMT all year.
const DAY = new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "Africa/Monrovia" });
const TIME = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "Africa/Monrovia" });

export default async function Calendar() {
  const user = await requireUser();
  const now = new Date();
  const days = new Map<string, CalendarItem[]>();
  for (const item of await calendarFor(user, now)) days.set(DAY.format(item.at), [...(days.get(DAY.format(item.at)) ?? []), item]);
  return (
    <div className="stack lg" style={{ maxWidth: 760 }}>
      <div className="stack">
        <h1>Calendar</h1>
        <p className="muted">Classes and work due in the next two months. Times are Liberia time. <Link href="/account/settings#reminders">Choose your reminders</Link></p>
      </div>
      {days.size === 0 && <p className="card">Nothing is planned yet. Classes and due dates show here as soon as they are set.</p>}
      {[...days].map(([day, items]) => (
        <section className="stack" key={day} aria-label={day}>
          <h2>{day} <span className="small muted">· {dayDistance(items[0].at, now)}</span></h2>
          <ul className="calendar-day">
            {items.map((i) => (
              <li key={i.id}><Link href={i.href} className={i.kind}>
                <time dateTime={i.at.toISOString()}>{TIME.format(i.at)}</time>
                <span className="grow"><b>{i.title}</b><span className="small muted">{i.course}</span></span>
                <span className="pill">{i.note === "Handed in" ? <Icon name="check" size={14} /> : <Icon name={i.kind === "session" ? "calendar" : "pen"} size={14} />} {i.note}</span>
              </Link></li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
