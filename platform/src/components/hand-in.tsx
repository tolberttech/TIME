"use client";

import { AddedFiles, AddFiles, useLessonUploads } from "@/components/lesson-uploads";
import type { LessonFileRef } from "@/lib/lesson-media";

// The answer, photos, documents, recordings and link a student hands in.
export function HandInFields({ assessmentId, text, link, files, again }: { assessmentId: string; text: string; link: string; files: LessonFileRef[]; again: boolean }) {
  const uploads = useLessonUploads(files, assessmentId);
  const some = uploads.items.length > 0;
  return (
    <>
      <div className="field"><label htmlFor="text">Your answer {some && <span className="muted">(optional when you add a file)</span>}</label><textarea id="text" name="text" required={!some} minLength={some ? undefined : 20} maxLength={20000} rows={8} defaultValue={text} /></div>
      <fieldset className="field">
        <legend>Photos and files <span className="muted">(optional)</span></legend>
        <AddFiles uploads={uploads} kinds={["photo", "document"]} label="Add files to your work" />
        <AddedFiles uploads={uploads} />
        <span className="hint">Take a photo of written or practical work, or add a PDF, Word, PowerPoint or Excel file up to 5 MB. Up to 5 files.</span>
        <input type="hidden" name="files" value={uploads.items.map((i) => i.id).filter(Boolean).join(",")} />
      </fieldset>
      <div className="field"><label htmlFor="link">Link to your file <span className="muted">(optional)</span></label><input id="link" name="link" type="text" inputMode="url" maxLength={500} placeholder="https://" defaultValue={link} /></div>
      <div><button className="btn" type="submit" disabled={uploads.sending}>{uploads.sending ? "Sending your files…" : again ? "Hand in again" : "Hand in"}</button></div>
    </>
  );
}
