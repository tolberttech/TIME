import { Icon } from "@/components/icons";

// One box for office staff: a person, a class or a page.
export function FindBox({ q = "" }: { q?: string }) {
  return (
    <form className="find-box" method="get" action="/admin/find" role="search">
      <label className="skip" htmlFor="find-q">Find a person, a class or a page</label>
      <Icon name="search" size={20} />
      <input id="find-q" name="q" type="search" defaultValue={q} maxLength={80} placeholder="Find a person, class or page" autoComplete="off" required />
      <button className="btn sm" type="submit">Find</button>
    </form>
  );
}
