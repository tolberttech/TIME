import { signOutDevicesAction } from "@/app/account-actions";
import { Icon } from "@/components/icons";
import { prisma } from "@/lib/db";
import { deviceName } from "@/lib/device-name";
import { formatDateTime } from "@/lib/format";
import { currentSessionId } from "@/lib/session";

// Where the account is signed in, so a lost or shared phone can be signed out from another one.
export async function Devices({ userId }: { userId: string }) {
  const [here, sessions] = await Promise.all([
    currentSessionId(),
    prisma.session.findMany({ where: { userId, expiresAt: { gt: new Date() } }, orderBy: { createdAt: "desc" }, take: 30, select: { id: true, userAgent: true, createdAt: true } }),
  ]);
  const others = sessions.filter((s) => s.id !== here);
  const list = [...sessions.filter((s) => s.id === here), ...others];
  return (
    <section className="card stack" id="devices" aria-labelledby="devices-h">
      <h2 id="devices-h">Where you are signed in</h2>
      <p className="small muted">Lost your phone, or used someone else&apos;s? Sign it out here. If you do not know a device, sign it out and change your password.</p>
      <ul className="lesson-list">
        {list.map((s) => (
          <li key={s.id}>
            <span><strong>{deviceName(s.userAgent)}</strong><br /><span className="muted small">Signed in {formatDateTime(s.createdAt)}</span></span>
            {s.id === here ? <span className="pill ok">This device</span> : (
              <form action={signOutDevicesAction}><input type="hidden" name="session" value={s.id} /><button className="btn ghost sm" type="submit" aria-label={`Sign out ${deviceName(s.userAgent)}, signed in ${formatDateTime(s.createdAt)}`}>Sign out</button></form>
            )}
          </li>
        ))}
      </ul>
      {others.length > 1 && <form action={signOutDevicesAction}><button className="btn ghost" type="submit"><Icon name="lock" size={16} />Sign out everywhere else</button></form>}
    </section>
  );
}
