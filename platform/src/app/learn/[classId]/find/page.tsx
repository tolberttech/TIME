import Link from "next/link";
import { LearnNav } from "@/components/class-front";
import { ClassSearch } from "@/components/class-search";
import { requireEnrolment } from "@/lib/class-access";
import { prisma } from "@/lib/db";
import { excerpt, searchWords } from "@/lib/excerpt";

export const metadata = { title: "Find in this class" };

const MOST = 20;

function Found({ body, words }: { body: string; words: string[] }) {
  return <p className="small" style={{ overflowWrap: "anywhere" }}>{excerpt(body, words).map((p, i) => (p.hit ? <mark key={i}>{p.text}</mark> : p.text))}</p>;
}

// Looks for words in everything a student may read in this class: lessons, their own notes, announcements and the discussion.
export default async function FindInClass({ params, searchParams }: { params: Promise<{ classId: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const { classId } = await params;
  const { enrolment, cls } = await requireEnrolment(classId);
  const given = (await searchParams).q;
  const q = typeof given === "string" ? given.trim().slice(0, 80) : "";
  const words = searchWords(q);
  // Every word must be there, in the title or in the text.
  const every = (...fields: string[]) => words.map((w) => ({ OR: fields.map((f) => ({ [f]: { contains: w, mode: "insensitive" as const } })) }));
  const active = enrolment.status === "ACTIVE";
  const [lessons, notes, announcements, posts] = words.length ? await Promise.all([
    prisma.lesson.findMany({ where: { status: "PUBLISHED", module: { courseId: cls.courseId }, AND: every("title", "body") }, orderBy: [{ module: { sort: "asc" } }, { sort: "asc" }], take: MOST, select: { id: true, title: true, body: true } }),
    prisma.lessonNote.findMany({ where: { enrolmentId: enrolment.id, lesson: { status: "PUBLISHED" }, AND: every("text") }, take: MOST, include: { lesson: { select: { title: true } } } }),
    prisma.announcement.findMany({ where: { classId, AND: every("title", "body") }, orderBy: { createdAt: "desc" }, take: MOST }),
    active ? prisma.post.findMany({ where: { classId, hiddenAt: null, OR: [{ parentId: null }, { parent: { hiddenAt: null } }], AND: every("body") }, orderBy: { createdAt: "desc" }, take: MOST, include: { author: { select: { name: true } } } }) : [],
  ]) : [[], [], [], []];
  const none = !lessons.length && !notes.length && !announcements.length && !posts.length;
  return (
    <div className="stack lg" style={{ maxWidth: 760 }}>
      <div className="stack">
        <p className="small"><Link href={`/learn/${classId}`}>{cls.course.title}</Link></p>
        <h1>Find in this class</h1>
        {active && <LearnNav classId={classId} />}
        <ClassSearch classId={classId} q={q} />
      </div>
      {!words.length && <p className="muted">Type a word from a lesson, your notes, an announcement or the discussion.</p>}
      {words.length > 0 && none && <p className="card" role="status">Nothing in this class has all of those words. Try fewer words, or another spelling.</p>}
      {lessons.length > 0 && (
        <section className="stack" aria-labelledby="f-lessons"><h2 id="f-lessons">Lessons</h2>
          {lessons.map((l) => <article className="card stack" key={l.id} style={{ gap: 4 }}><h3><Link href={`/learn/${classId}/${l.id}`}>{l.title}</Link></h3><Found body={l.body} words={words} /></article>)}
        </section>
      )}
      {notes.length > 0 && (
        <section className="stack" aria-labelledby="f-notes"><h2 id="f-notes">My notes</h2>
          {notes.map((n) => <article className="card stack" key={n.lessonId} style={{ gap: 4 }}><h3><Link href={`/learn/${classId}/${n.lessonId}`}>{n.lesson.title}</Link></h3><Found body={n.text} words={words} /></article>)}
        </section>
      )}
      {announcements.length > 0 && (
        <section className="stack" aria-labelledby="f-ann"><h2 id="f-ann">Announcements</h2>
          {announcements.map((a) => <article className="card stack" key={a.id} style={{ gap: 4 }}><h3>{a.title}</h3><p style={{ whiteSpace: "pre-line" }}>{a.body}</p></article>)}
        </section>
      )}
      {posts.length > 0 && (
        <section className="stack" aria-labelledby="f-posts"><h2 id="f-posts">Discussion</h2>
          {posts.map((p) => <article className="card stack" key={p.id} style={{ gap: 4 }}><p className="small muted">{p.author?.name ?? "A removed account"}</p><Found body={p.body} words={words} /><p className="small"><Link href={`/discussion/${classId}?thread=${p.parentId ?? p.id}`}>Open the question</Link></p></article>)}
        </section>
      )}
    </div>
  );
}
