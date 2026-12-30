import { Icon } from "@/components/icons";

export function ClassSearch({ classId, q = "" }: { classId: string; q?: string }) {
  return (
    <form className="find-box" method="get" action={`/learn/${classId}/find`} role="search">
      <label className="skip" htmlFor="class-q">Find in this class</label>
      <Icon name="search" size={20} />
      <input id="class-q" name="q" type="search" defaultValue={q} maxLength={80} placeholder="Find a word in your lessons" autoComplete="off" required />
      <button className="btn sm" type="submit">Find</button>
    </form>
  );
}
