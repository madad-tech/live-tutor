// Lessons saved to accounts: shared by api/lessons.js and api/memory.js.
// Files in api/ that start with "_" are not deployed as their own endpoints.
import { redis } from "./_lib.js";

// Lessons kept per user: the newest ones; older ones are deleted when a new one is saved.
export const KEEP = { free: 100, paid: 500 };
export const keepFor = (user) => (!user?.plan || user.plan === "free" ? KEEP.free : KEEP.paid);
// Upstash's free plan takes about 1 MB per request, and the stored text is escaped again inside it.
export const MAX_BYTES = 800_000;

export const lessonKey = (uid, id) => `lt:lesson:${uid}:${id}`;
// The small picture of the lesson's last page, for its card on the home screen (base64 JPEG).
export const picKey = (uid, id) => `lt:lessonpic:${uid}:${id}`;
export const MAX_PIC = 90_000; // characters of base64
// The first thing the student said, for the list. From the chat log, else from the history without notes.
export function lessonTitle(lesson) {
  const fromLog = (lesson.log ?? []).find((e) => Array.isArray(e) && e[0] === "user" && typeof e[1] === "string" && e[1].trim())?.[1];
  let t = fromLog;
  if (!t) {
    for (const m of lesson.history ?? []) {
      if (m?.role !== "user" || typeof m.content !== "string") continue;
      const s = m.content.replace(/\[[^\]]*\]\n?/g, "").replace(/^[\s\S]*The student says: /, "").trim();
      if (s) { t = s; break; }
    }
  }
  t = String(t ?? "").replace(/\s+/g, " ").trim();
  return t ? (t.length > 80 ? t.slice(0, 79) + "…" : t) : "Untitled lesson";
}

export async function loadLesson(uid, id) {
  const [raw] = await redis([["GET", lessonKey(uid, id)]]);
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
}

