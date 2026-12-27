import Link from "next/link";
import { Icon } from "@/components/icons";
import { Notices } from "@/components/notice";
import { prisma } from "@/lib/db";
import { syncGroups } from "@/lib/groups";
import { ROLE_LABEL } from "@/lib/permissions";
import { requireCapability } from "@/lib/session";

export const metadata = { title: "Group chats" };

export default async function Groups({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requireCapability("groups.manage");
  await syncGroups();
  const groups = await prisma.conversation.findMany({ where: { managed: true }, orderBy: [{ autoRole: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }], include: { _count: { select: { members: true } } } });
  return (
    <div className="stack" style={{ maxWidth: 720 }}>
      <p className="small"><Link href="/messages">Messages</Link></p>
      <div className="row between">
        <h1>Group chats</h1>
        <Link className="btn sm" href="/messages/groups/new"><Icon name="plus" size={18} />New group</Link>
      </div>
      <Notices params={await searchParams} />
      <ul className="stack plain-list">
        {groups.map((g) => (
          <li key={g.id} className="card row between">
            <span className="grow"><strong>{g.title}</strong><br /><span className="small muted">{g._count.members} {g._count.members === 1 ? "person" : "people"}{g.autoRole ? ` · every ${ROLE_LABEL[g.autoRole].toLowerCase()} joins automatically` : ""}{g.locked ? " · only staff can write" : ""}</span></span>
            <Link className="btn ghost sm" href={`/messages/groups/${g.id}`}>Manage<span className="skip"> {g.title}</span></Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
