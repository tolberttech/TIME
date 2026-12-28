import { VoicePlayer } from "@/components/voice-player";
import { Icon } from "@/components/icons";
import { endingOf, lessonFileUrl, sizeOf, type LessonFileRef } from "@/lib/lesson-media";

// A lesson's photos, videos, recordings and documents, as students see them. Videos and recordings
// use mobile data only when played.
export function LessonFiles({ files, label = "Files in this lesson", voice = "Recording from your lecturer" }: { files: LessonFileRef[]; label?: string; voice?: string }) {
  if (!files.length) return null;
  return (
    <section className="lesson-files" aria-label={label}>
      {files.map((f) => {
        const url = lessonFileUrl(f.id);
        if (f.kind === "photo") return <figure key={f.id}><a href={url} target="_blank" rel="noopener"><img src={url} alt={f.name} loading="lazy" /></a></figure>;
        if (f.kind === "video") return <figure key={f.id}><video src={url} controls preload="none" playsInline aria-label={f.name} /><figcaption className="small muted">Video: {f.name} · {sizeOf(f.size)}</figcaption></figure>;
        if (f.kind === "voice") return <figure key={f.id} className="lesson-voice"><VoicePlayer src={url} seconds={f.seconds ?? 1} wave={f.wave} /><figcaption className="small muted">{voice}</figcaption></figure>;
        return (
          <a className="lesson-doc" key={f.id} href={url} download={f.name}>
            <span className="lesson-doc-kind" aria-hidden="true">{endingOf(f.name).toUpperCase()}</span>
            <span className="grow"><strong>{f.name}</strong><span className="small muted">Download · {sizeOf(f.size)}</span></span>
            <Icon name="download" size={20} />
          </a>
        );
      })}
    </section>
  );
}
