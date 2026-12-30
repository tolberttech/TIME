"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { editMessageAction, replyAction } from "@/app/message-actions";
import { removeGroupMessageAction } from "@/app/group-actions";
import { Avatar } from "@/components/avatar";
import { Attachment } from "@/components/attachment";
import { Icon } from "@/components/icons";
import { useGrow } from "@/components/grow";
import { OlderButton, useHoldPlace } from "@/components/older";
import { MediaButtons } from "@/components/media-compose";
import type { ChatFileRef } from "@/lib/chat-media";
import { clock, dayLabel } from "@/lib/chat-format";
import { discard, flush, newId, OUTBOX_EVENT, queue, retry, SENT_EVENT, TRIED_EVENT, waiting, type Waiting } from "@/lib/outbox";

export type ChatMessage = { id: string; mine: boolean; authorId: string | null; author: string; photo: string | null; body: string; removed?: boolean; edited: boolean; canEdit: boolean; file: ChatFileRef | null; day: string; time: string };

// An open chat: the messages, like a phone's messaging app, and the box to write in. A message
// shows the moment it is sent; with no connection it waits and goes when the connection is back.
export function Chat({ userId, conversationId, toUserId, group, blocked, closed = false, mayRemove = false, messages: latest, older: from = null, max }: {
  userId: string; conversationId?: string; toUserId?: string; group: boolean; blocked: boolean; closed?: boolean; mayRemove?: boolean; messages: ChatMessage[]; older?: string | null; max: number;
}) {
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  // Messages from before the latest ones the server sends, once asked for. As new messages arrive the
  // server's list moves on, so those that drop off its start are kept here.
  const [earlier, setEarlier] = useState<ChatMessage[]>([]);
  const [older, setOlder] = useState(from);
  const [seen, setSeen] = useState(latest);
  if (seen !== latest) {
    setSeen(latest);
    const at = latest.length ? seen.findIndex((m) => m.id === latest[0].id) : -1;
    if (at > 0) setEarlier([...earlier, ...seen.slice(0, at)]);
    // Too many arrived at once to join the two lists: start again from the newest.
    else if (at < 0 && seen.length) { setEarlier([]); setOlder(from); }
  }
  const here = new Set(latest.map((m) => m.id));
  const messages = [...earlier.filter((m) => !here.has(m.id)), ...latest];
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [unseen, setUnseen] = useState(false);
  const atBottom = useRef(true);
  const top = useRef(0);
  const hold = useHoldPlace(box);
  const [text, setText] = useState("");
  // The message being corrected, and what was half written before that.
  const [editing, setEditing] = useState<{ id: string; body: string; before: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  useGrow(field, text, 140);
  const [queued, setQueued] = useState<Waiting[]>([]);
  // Sent a moment ago and not yet in the list from the server.
  const [sent, setSent] = useState<Waiting[]>([]);
  // The last try could not get through.
  const [stuck, setStuck] = useState(false);

  const mineHere = useCallback((w: Waiting) => (conversationId ? w.conversationId === conversationId : w.toUserId === toUserId), [conversationId, toUserId]);
  const arrived = new Set(messages.map((m) => m.id));
  const pending = [...sent, ...queued.filter((w) => !sent.some((s) => s.clientId === w.clientId))].filter((w) => !arrived.has(`m_${userId}_${w.clientId}`));

  useEffect(() => {
    const read = () => setQueued(waiting(userId).filter(mineHere));
    const done = (e: Event) => {
      const w = (e as CustomEvent<Waiting>).detail;
      if (conversationId ? w.conversationId !== conversationId : w.toUserId !== toUserId) return;
      // The first message to someone makes the conversation: move to it.
      if (!conversationId) router.replace(`/messages/${w.conversationId}#latest`);
      else { setSent((list) => [...list, w]); router.refresh(); }
    };
    read();
    const tried = (e: Event) => setStuck((e as CustomEvent<boolean>).detail);
    window.addEventListener(TRIED_EVENT, tried);
    void flush(userId);
    window.addEventListener(OUTBOX_EVENT, read);
    window.addEventListener(SENT_EVENT, done);
    return () => { window.removeEventListener(OUTBOX_EVENT, read); window.removeEventListener(SENT_EVENT, done); window.removeEventListener(TRIED_EVENT, tried); };
  }, [userId, conversationId, toUserId, mineHere, router]);

  const newest = messages.at(-1);
  useEffect(() => {
    // Someone reading further up is not pulled down, unless they wrote it themselves.
    if (atBottom.current || newest?.mine) box.current?.scrollTo({ top: box.current.scrollHeight });
    else setUnseen(true);
  }, [newest?.id, newest?.mine]);
  useEffect(() => {
    if (pending.length) box.current?.scrollTo({ top: box.current.scrollHeight });
  }, [pending.length]);

  async function showEarlier() {
    setLoading(true);
    setFailed(false);
    try {
      const res = await fetch(`/api/messages/older?id=${conversationId}&before=${encodeURIComponent(older ?? "")}`, { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      const page: { messages: ChatMessage[]; older: string | null } = await res.json();
      atBottom.current = false;
      hold();
      setEarlier((list) => [...page.messages, ...list]);
      setOlder(page.older);
    } catch {
      setFailed(true);
    }
    setLoading(false);
  }
  // Moving up means reading; the way down to a new message passes through here too, so only "up" counts.
  function scrolled(el: HTMLDivElement) {
    if (el.scrollHeight - el.scrollTop - el.clientHeight < 80) { atBottom.current = true; setUnseen(false); }
    else if (el.scrollTop < top.current) atBottom.current = false;
    top.current = el.scrollTop;
  }

  useEffect(() => {
    // The first refresh updates the unread counts in the menu; then it looks for new messages while in view.
    router.refresh();
    const timer = setInterval(() => { if (document.visibilityState === "visible" && navigator.onLine) router.refresh(); }, 7_000);
    return () => clearInterval(timer);
  }, [router]);

  function stopEditing() {
    setText(editing?.before ?? "");
    setEditing(null);
    setProblem(null);
  }

  async function save(id: string, body: string) {
    if (saving) return;
    setSaving(true);
    try {
      const result = await editMessageAction(id, body);
      if ("error" in result) setProblem(result.error);
      else { stopEditing(); router.refresh(); }
    } catch {
      setProblem("Your change was not saved. Check your connection and try again.");
    }
    setSaving(false);
    field.current?.focus();
  }

  async function remove(m: ChatMessage) {
    if (!confirm(`Remove this message by ${m.mine ? "you" : m.author} for everyone?`)) return;
    const result = await removeGroupMessageAction(m.id).catch(() => ({ error: "The message was not removed. Check your connection and try again." }));
    if ("error" in result) setProblem(result.error);
    else setEarlier((list) => list.map((x) => (x.id === m.id ? { ...x, body: "This message was removed.", removed: true, canEdit: false, file: null } : x)));
    router.refresh();
  }

  function send(e: React.FormEvent) {
    e.preventDefault();
    const body = text.trim();
    if (!body) return;
    if (editing) { void save(editing.id, body); return; }
    queue({ clientId: newId(), userId, conversationId, toUserId, body, at: new Date().toISOString() });
    setText("");
    field.current?.focus();
    void flush(userId);
  }

  // Enter sends on a computer; on a phone the keyboard's Enter starts a new line.
  function keys(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Escape" && editing) stopEditing();
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && matchMedia("(pointer: fine)").matches) send(e);
  }

  let day = "";
  return (
    <>
      <div className="thread" ref={box} role="log" aria-live={loading ? "off" : "polite"} aria-label="Messages" onScroll={(e) => scrolled(e.currentTarget)}>
        {older && <OlderButton busy={loading} failed={failed} onClick={() => void showEarlier()} />}
        {messages.length === 0 && pending.length === 0 && <p className="thread-empty muted">No messages yet. Say hello.</p>}
        {messages.map((m, i) => {
          const newDay = m.day !== day;
          day = m.day;
          const next = messages[i + 1];
          const lastOfRun = !next || next.authorId !== m.authorId || next.day !== m.day;
          const firstOfRun = newDay || messages[i - 1]?.authorId !== m.authorId;
          return (
            <div key={m.id} className={`msg ${m.mine ? "mine" : ""} ${lastOfRun ? "end" : ""}`}>
              {newDay && <p className="day"><span>{m.day}</span></p>}
              <div className="msg-row">
                {!m.mine && <span className="msg-face">{lastOfRun && <Avatar name={m.author} photo={m.photo} size={28} />}</span>}
                <article id={i === messages.length - 1 ? "latest" : undefined} className={`bubble ${m.mine ? "mine" : ""}`}>
                  {!m.mine && group && firstOfRun && <p className="bubble-who">{m.author}</p>}
                  {m.file ? <Attachment file={m.file} /> : <p className={`bubble-text ${m.removed ? "muted" : ""}`}>{m.removed ? <em>{m.body}</em> : m.body}</p>}
                  <p className="bubble-time">
                    {mayRemove && !m.removed && <button type="button" onClick={() => void remove(m)}>Remove</button>}
                    {m.canEdit && <button type="button" onClick={() => { setEditing({ id: m.id, body: m.body, before: editing ? editing.before : text }); setText(m.body); setProblem(null); field.current?.focus(); }}>Edit</button>}
                    {m.edited && "Edited · "}{m.time}
                  </p>
                </article>
              </div>
            </div>
          );
        })}
        {pending.map((w) => {
          const at = new Date(w.at);
          const done = sent.some((s) => s.clientId === w.clientId);
          const newDay = dayLabel(at) !== day;
          day = dayLabel(at);
          return (
            <div key={w.clientId} className="msg mine end">
              {newDay && <p className="day"><span>{day}</span></p>}
              <div className="msg-row">
                <article className={`bubble mine ${done ? "" : "waiting"}`}>
                  <p className="bubble-text">{w.body}</p>
                  <p className="bubble-time">{w.error ? "Not sent" : done ? clock(at) : stuck ? "Waiting for connection" : "Sending…"}</p>
                </article>
              </div>
              {w.error && (
                <p className="msg-problem small" role="alert">
                  {w.error} <button type="button" onClick={() => { retry(w.clientId); void flush(userId); }}>Try again</button> <button type="button" onClick={() => discard(w.clientId)}>Delete</button>
                </p>
              )}
            </div>
          );
        })}
      </div>
      {unseen && <p className="thread-new"><button type="button" onClick={() => box.current?.scrollTo({ top: box.current.scrollHeight })}>New messages ↓</button></p>}
      {blocked ? <p className="notice info" role="status">You cannot write in this conversation any more because one of you blocked the other.</p> : closed ? <p className="notice info" role="status">Only staff can write in this group just now.</p> : (
        <>
        {editing && (
          <div className="room-replying">
            <Icon name="pen" size={16} />
            <span><strong>Edit your message</strong><span>{editing.body}</span></span>
            <button type="button" onClick={stopEditing} aria-label="Cancel the edit"><Icon name="close" size={16} /></button>
          </div>
        )}
        {problem && <p className="notice error" role="alert">{problem}</p>}
        <form className="composer" action={replyAction} onSubmit={send}>
          <input type="hidden" name="conversationId" value={conversationId ?? ""} />
          <input type="hidden" name="toUserId" value={toUserId ?? ""} />
          {!editing && <MediaButtons
            where={conversationId ? { target: "conversation", to: conversationId } : { target: "person", to: toUserId }}
            // The first message to someone makes the conversation: move to it.
            onSent={(r) => (conversationId ? router.refresh() : router.replace(`/messages/${r.conversationId}#latest`))}
          />}
          <label className="skip" htmlFor="reply">Your message</label>
          <textarea id="reply" ref={field} name="body" required maxLength={max} rows={1} placeholder="Message…" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={keys} />
          <button className="send" type="submit" title={editing ? "Save" : "Send"} disabled={saving}><Icon name={editing ? "check" : "send"} size={20} /><span className="skip">{editing ? "Save" : "Send"}</span></button>
        </form>
        </>
      )}
    </>
  );
}
