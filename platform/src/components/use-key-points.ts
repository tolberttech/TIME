"use client";

// While your microphone is on in a live class, what you say is sent in short pieces to be turned into
// text for the key points. Nothing is recorded while it is off, and quiet pieces are not sent.
import { useEffect } from "react";
import { Track, type Room } from "livekit-client";
import { PIECE_SECONDS } from "@/lib/notes-rules";

const TYPES = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus"];

async function send(callId: string, sound: Blob, seconds: number, began: number) {
  const piece = crypto.randomUUID();
  for (const pause of [0, 3000, 8000, 20_000]) {
    if (pause) await new Promise((r) => { setTimeout(r, pause); });
    const ago = Math.min(600, Math.round((Date.now() - began) / 1000));
    const res = await fetch(`/api/class-words/${callId}?piece=${piece}&seconds=${seconds}&ago=${ago}`, { method: "POST", headers: { "Content-Type": sound.type || "audio/webm" }, body: sound }).catch(() => null);
    if (res && res.status !== 503) return;
  }
}

export function useKeyPoints(room: Room | null, callId: string, active: boolean) {
  useEffect(() => {
    if (!room || !active || typeof MediaRecorder === "undefined") return;
    const track = room.localParticipant.getTrackPublication(Track.Source.Microphone)?.track?.mediaStreamTrack;
    if (!track || track.readyState !== "live") return;
    const type = TYPES.find((t) => MediaRecorder.isTypeSupported(t));
    let stop = () => {}, spoke = 0, quiet = 0, began = 0;

    // How loud the microphone is. LiveKit's own "speaking" sign misses soft voices.
    const audio = new AudioContext(), ear = audio.createAnalyser(), wave = new Float32Array(8192);
    ear.fftSize = wave.length;
    audio.createMediaStreamSource(new MediaStream([track])).connect(ear);
    void audio.resume().catch(() => {});
    const talking = () => {
      // Not allowed to measure: better to send a quiet piece than to lose a spoken one.
      if (audio.state !== "running") return true;
      ear.getFloatTimeDomainData(wave);
      return Math.sqrt(wave.reduce((sum, v) => sum + v * v, 0) / wave.length) > 0.008;
    };

    const start = () => {
      const chunks: Blob[] = [], from = Date.now();
      let rec: MediaRecorder;
      // A phone that cannot record while it is in a call simply adds nothing.
      try {
        rec = new MediaRecorder(new MediaStream([track]), { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 24_000 });
        rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
        rec.start();
      } catch { return; }
      began = from; spoke = 0; quiet = 0;
      // How much was spoken in this piece; counted at the cut, or at the end when hanging up stops the microphone first.
      let heard: number | null = null;
      rec.onstop = () => {
        const seconds = Math.min(90, Math.max(1, Math.round((Date.now() - from) / 1000)));
        // Under a second of talking is a cough or a click.
        if ((heard ?? spoke) >= 5) void send(callId, new Blob(chunks, { type: rec.mimeType }), seconds, from);
      };
      stop = () => { if (rec.state === "inactive") return; heard = spoke; rec.stop(); };
      track.addEventListener("ended", stop, { once: true });
    };
    start();
    const timer = setInterval(() => {
      if (talking()) { spoke++; quiet = 0; } else quiet++;
      const length = (Date.now() - began) / 1000;
      // Cut at a pause, so that no word is split.
      if (began && track.readyState === "live" && (length >= PIECE_SECONDS + 15 || (length >= PIECE_SECONDS && quiet >= 3))) { stop(); start(); }
    }, 200);
    return () => { clearInterval(timer); stop(); void audio.close().catch(() => {}); };
  }, [room, callId, active]);
}
