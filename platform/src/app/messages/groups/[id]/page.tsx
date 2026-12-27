import Link from "next/link";
import { notFound } from "next/navigation";
import { addToGroupAction, deleteGroupAction, removeFromGroupAction, saveGroupAction } from "@/app/group-actions";
import { GroupChoice } from "@/components/group-choice";
import { Notices } from "@/components/notice";
import { prisma } from "@/lib/db";
import { managedGroup, syncGroups } from "@/lib/groups";
import { contactsFor, groupsFor } from "@/lib/messages";
import { ROLE_LABEL, type Role } from "@/lib/permissions";
import { requireCapability } from "@/lib/session";

export const metadata = { title: "Manage group" };
const SHOWN = 50;

export default async function ManageGroup({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireCapability("groups.manage");
  const { id } = await params, query = await searchParams;
  const group = await managedGroup(id);
  if (!group) notFound();
  if (group.autoRole) await syncGroups();
  const q = typeof query.q === "string" ? query.q.trim().slice(0, 80) : "";
  const where = { conversationId: id, ...(q ? { user: { name: { contains: q, mode: "insensitive" as const } } } : {}) };
  const [all, found, members, ids, contacts, groups] = await Promise.all([
    prisma.conversationMember.count({ where: { conversationId: id } }),
    prisma.conversationMember.count({ where }),
    prisma.conversationMember.findMany({ where, orderBy: { user: { name: "asc" } }, take: SHOWN, include: { user: { select: { id: true, name: true, role: true } } } }),
    prisma.conversationMember.findMany({ where: { conversationId: id }, select: { userId: true } }),
    contactsFor(user), groupsFor(user),
  ]);
  const inside = new Set(ids.map((m) => m.userId));
  const hidden = <input type="hidden" name="groupId" value={id} />;
  return (
    <div className="stack lg" style={{ maxWidth: 720 }}>
      <div className="stack">
        <p className="small"><Link href="/messages/groups">Group chats</Link></p>
        <div className="row between">
          <h1>{group.title}</h1>
          {inside.has(user.id)
            ? <Link className="btn sm" href={`/messages/${id}`}>Open the chat</Link>
            : <form action={addToGroupAction}>{hidden}<input type="hidden" name="me" value="on" /><button className="btn sm" type="submit">Join this group</button></form>}
        </div>
        {group.autoRole && <p className="muted">Every {ROLE_LABEL[group.autoRole].toLowerCase()} and administrator joins automatically. You can add others too.</p>}
        <Notices params={query} />
      </div>
      <section className="card stack" aria-labelledby="add-h">
        <h2 id="add-h">Add people</h2>
        <form className="form" action={addToGroupAction}>
          {hidden}
          <GroupChoice contacts={contacts.filter((c) => !inside.has(c.id))} groups={groups} />
          <p className="small muted">People you add can read the earlier messages.</p>
          <div><button className="btn" type="submit">Add to the group</button></div>
        </form>
      </section>
      <section className="card stack" aria-labelledby="in-h">
        <h2 id="in-h">In this group ({all})</h2>
        {(all > SHOWN || q) && (
          <form className="row" method="get" role="search">
            <label className="skip" htmlFor="m-q">Find someone in this group</label>
            <input id="m-q" name="q" type="search" defaultValue={q} placeholder="Find by name" className="grow" />
            <button className="btn ghost sm" type="submit">Find</button>
          </form>
        )}
        <ul className="stack plain-list">
          {members.map((m) => (
            <li key={m.userId} className="row between">
              <span className="grow">{m.user.name}{m.userId === user.id && " (you)"} <span className="small muted">· {ROLE_LABEL[m.user.role as Role]}</span></span>
              <form action={removeFromGroupAction}>{hidden}<input type="hidden" name="userId" value={m.userId} /><button className="btn ghost sm" type="submit">Remove<span className="skip"> {m.user.name}</span></button></form>
            </li>
          ))}
        </ul>
        {found > members.length && <p className="small muted">Showing {members.length} of {found}. Search to find the others.</p>}
        {found === 0 && <p className="muted">{q ? "Nobody by that name is in this group." : "Nobody is in this group yet."}</p>}
      </section>
      <section className="card stack" aria-labelledby="set-h">
        <h2 id="set-h">Settings</h2>
        <form className="form" action={saveGroupAction}>
          {hidden}
          <div className="field"><label htmlFor="g-title">Group name</label><input id="g-title" name="title" type="text" required minLength={3} maxLength={80} defaultValue={group.title ?? ""} /></div>
          <label className="check"><input type="checkbox" name="locked" defaultChecked={group.locked} /><span>Only staff can write</span></label>
          <div><button className="btn" type="submit">Save</button></div>
        </form>
        {!group.autoRole && (
          <details>
            <summary>Delete this group</summary>
            <form className="form" action={deleteGroupAction} style={{ marginTop: 10 }}>
              {hidden}
              <label className="check"><input type="checkbox" name="sure" required /><span>I am sure. All its messages, photos and voice notes are deleted for everyone.</span></label>
              <div><button className="btn danger sm" type="submit">Delete the group</button></div>
            </form>
          </details>
        )}
      </section>
    </div>
  );
}
