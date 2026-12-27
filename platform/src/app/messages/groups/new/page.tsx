import Link from "next/link";
import { createGroupAction } from "@/app/group-actions";
import { GroupChoice } from "@/components/group-choice";
import { Notices } from "@/components/notice";
import { contactsFor, groupsFor } from "@/lib/messages";
import { requireCapability } from "@/lib/session";

export const metadata = { title: "New group" };

export default async function NewGroup({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireCapability("groups.manage");
  const [contacts, groups] = await Promise.all([contactsFor(user), groupsFor(user)]);
  return (
    <div className="stack" style={{ maxWidth: 720 }}>
      <p className="small"><Link href="/messages/groups">Group chats</Link></p>
      <h1>New group</h1>
      <Notices params={await searchParams} />
      <form className="card form" action={createGroupAction}>
        <div className="field"><label htmlFor="g-title">Group name</label><input id="g-title" name="title" type="text" required minLength={3} maxLength={80} placeholder="For example: Kakata facilitators" /></div>
        <GroupChoice contacts={contacts} groups={groups} />
        <label className="check"><input type="checkbox" name="locked" /><span>Only staff can write</span></label>
        <div><button className="btn" type="submit">Create group</button></div>
      </form>
    </div>
  );
}
