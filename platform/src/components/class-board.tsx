// The board at the front of a live class: what the lecturer wrote, and the lesson they are teaching.
import { LessonBody } from "@/components/learning";
import { LessonFiles } from "@/components/lesson-files";
import { LessonVideo } from "@/components/video";
import { prisma } from "@/lib/db";
import { asRefs, withFiles } from "@/lib/lesson-files";
import { youtubeEmbedUrl, youtubeId } from "@/lib/video";

export async function ClassBoard({ callId, staff }: { callId: string; staff: boolean }) {
  const call = await prisma.classCall.findUnique({ where: { id: callId }, select: { note: true, lesson: { include: { module: true, ...withFiles } } } });
  // A lesson taken back to draft leaves the board too.
  const lesson = call?.lesson?.status === "PUBLISHED" ? call.lesson : null, note = call?.note;
  const video = lesson?.videoUrl ? youtubeId(lesson.videoUrl) : null;
  return (
    <div className="chalk" role="region" aria-label="The board" aria-live="polite" tabIndex={0}>
      {note && <p className="chalk-note">{note}</p>}
      {lesson && (
        <article className="chalk-lesson" key={lesson.id}>
          <p className="chalk-module">{lesson.module.title}</p>
          <h2>{lesson.title}</h2>
          {video && <LessonVideo embedUrl={youtubeEmbedUrl(video)} watchUrl={lesson.videoUrl!} title={lesson.title} />}
          <LessonBody text={lesson.body} />
          <LessonFiles files={asRefs(lesson.files)} />
          {lesson.resourceUrl && <p><a className="btn light-solid sm" href={lesson.resourceUrl} target="_blank" rel="noopener noreferrer">Open the notes, slides or audio</a></p>}
        </article>
      )}
      {!note && !lesson && <p className="chalk-empty">{staff ? "The board is empty. Choose a lesson or write something below, and the whole class sees it." : "Welcome to class. Your lecturer will put the lesson here."}</p>}
    </div>
  );
}
