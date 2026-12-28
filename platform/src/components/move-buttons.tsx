import { moveContentAction } from "@/app/teaching-actions";

// Up and down, for a module or a lesson. The first cannot go up, the last cannot go down.
export function MoveButtons({ classId, id, title, first, last }: { classId: string; id: string; title: string; first: boolean; last: boolean }) {
  if (first && last) return null;
  return (
    <form action={moveContentAction} className="move">
      <input type="hidden" name="classId" value={classId} /><input type="hidden" name="id" value={id} />
      <button className="btn ghost sm" type="submit" name="to" value="up" disabled={first} aria-label={`Move ${title} up`}>↑</button>
      <button className="btn ghost sm" type="submit" name="to" value="down" disabled={last} aria-label={`Move ${title} down`}>↓</button>
    </form>
  );
}
