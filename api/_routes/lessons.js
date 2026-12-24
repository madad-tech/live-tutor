// /api/lessons — lessons saved to the signed-in user's account.
//   GET            → { lessons: [{ id, title, updated, pages, pic }] } newest first (pic: when its picture was saved,
//                    0 = it has none on purpose, null = none yet)
//   GET ?pic=…     → the lesson's picture (JPEG)
//   PUT ?pic=… { image } → { ok, pic }  (a JPEG data URL; "" = this lesson has no picture to show)
//   GET ?id=…      → { lesson: { id, history, papers, log, cast }, title, updated }
//   PUT { lesson } → { ok, id, title, updated }  (saves; keeps only the newest N per user)
//   DELETE ?id=…   → { ok }
// Storage (Redis):
//   lt:lessons:<uid>      zset  id → updated (ms)
//   lt:lesson:<uid>:<id>  JSON  { id, history, papers, log, cast }
//   lt:lessonpic:<uid>:<id>  base64 JPEG, about 500 px wide
//   lt:lessonmeta:<uid>   hash  id → JSON { title, pages, updated, digest, pic }  (the list reads only this; digest skips unchanged saves)
import { redis, storeKind, validSession } from "../_lib.js";
import { requireUser, unauthorized } from "../_auth.js";
import { keepFor, MAX_BYTES, MAX_PIC, lessonKey, picKey, lessonTitle } from "../_lessons.js";

const listKey = (uid) => `lt:lessons:${uid}`;
const metaKey = (uid) => `lt:lessonmeta:${uid}`;
const validId = (id) => validSession(id);

const noStore = () => Response.json({ error: "lessons can't be saved: storage is not configured" }, { status: 503 });

// Only the parts the app restores, each checked for its shape.
function clean(lesson) {
  if (!lesson || typeof lesson !== "object") return null;
  const id = validId(lesson.id);
  if (!id || !Array.isArray(lesson.history)) return null;
  const papers = lesson.papers && typeof lesson.papers === "object" ? lesson.papers : { files: [] };
  if (!Array.isArray(papers.files ?? [])) return null;
  return {
    id,
    history: lesson.history.filter((m) => m && typeof m === "object" && typeof m.role === "string"),
    papers: { files: (papers.files ?? []).filter((f) => Array.isArray(f) && typeof f[0] === "string" && typeof f[1] === "string"), active: typeof papers.active === "string" ? papers.active : null, sizes: Array.isArray(papers.sizes) ? papers.sizes : [], images: (Array.isArray(papers.images) ? papers.images : []).filter((i) => Array.isArray(i) && /^https?:\/\//.test(i[0]) && typeof i[1] === "string" && i[1].startsWith("data:image/")) },
    log: Array.isArray(lesson.log) ? lesson.log.filter((e) => Array.isArray(e) && typeof e[0] === "string" && typeof e[1] === "string") : [],
    cast: lesson.cast && typeof lesson.cast === "object" ? lesson.cast : {},
  };
}

export async function GET(request) {
  const user = await requireUser(request);
  if (!user) return unauthorized();
  if (!storeKind()) return noStore();
  const params = new URL(request.url).searchParams;
  const pic = params.get("pic");
  if (pic != null) {
    if (!validId(pic)) return Response.json({ error: "bad id" }, { status: 400 });
    const [b64] = await redis([["GET", picKey(user.id, pic)]]);
    if (!b64) return Response.json({ error: "no picture" }, { status: 404 });
    // The address carries the time it was saved (&v=), so the browser can keep it.
    return new Response(Buffer.from(b64, "base64"), { headers: { "content-type": "image/jpeg", "cache-control": "private, max-age=31536000, immutable", "x-content-type-options": "nosniff" } });
  }
  const id = params.get("id");
  if (id != null) {
    if (!validId(id)) return Response.json({ error: "bad id" }, { status: 400 });
    const [raw, metaRaw] = await redis([["GET", lessonKey(user.id, id)], ["HGET", metaKey(user.id), id]]);
    if (!raw) return Response.json({ error: "no such lesson" }, { status: 404 });
    let lesson, meta = {};
    try { lesson = JSON.parse(raw); } catch { return Response.json({ error: "lesson is damaged" }, { status: 500 }); }
    try { meta = JSON.parse(metaRaw ?? "{}"); } catch {}
    return Response.json({ lesson, title: meta.title ?? lessonTitle(lesson), updated: meta.updated ?? 0 });
  }
  const [ids, metaFlat] = await redis([["ZREVRANGE", listKey(user.id), 0, keepFor(user) - 1], ["HGETALL", metaKey(user.id)]]);
  const meta = {};
  for (let i = 0; i + 1 < (metaFlat?.length ?? 0); i += 2) { try { meta[metaFlat[i]] = JSON.parse(metaFlat[i + 1]); } catch {} }
  const lessons = (ids ?? []).map((id) => ({ id, title: meta[id]?.title ?? "Untitled lesson", updated: meta[id]?.updated ?? 0, pages: meta[id]?.pages ?? 0, pic: meta[id]?.pic ?? null }));
  return Response.json({ lessons, keep: keepFor(user) });
}

// The picture on a lesson's card. Only for a lesson that is saved.
async function putPicture(user, id, request) {
  if (!validId(id)) return Response.json({ error: "bad id" }, { status: 400 });
  const raw = await request.text();
  if (raw.length > MAX_PIC + 200) return Response.json({ error: "picture too large" }, { status: 413 });
  let image;
  try { image = JSON.parse(raw).image; } catch { return Response.json({ error: "bad json" }, { status: 400 }); }
  const b64 = image === "" ? "" : /^data:image\/jpeg;base64,(\/9j\/[A-Za-z0-9+/]+={0,2})$/.exec(typeof image === "string" ? image : "")?.[1];
  if (b64 == null) return Response.json({ error: "not a JPEG picture" }, { status: 400 });
  const [metaRaw] = await redis([["HGET", metaKey(user.id), id]]);
  let meta = null;
  try { meta = JSON.parse(metaRaw ?? "null"); } catch {}
  if (!meta) return Response.json({ error: "no such lesson" }, { status: 404 });
  const pic = b64 ? Date.now() : 0;
  await redis([
    b64 ? ["SET", picKey(user.id, id), b64] : ["DEL", picKey(user.id, id)],
    ["HSET", metaKey(user.id), id, JSON.stringify({ ...meta, pic })],
  ]);
  return Response.json({ ok: true, pic });
}

export async function PUT(request) {
  const user = await requireUser(request);
  if (!user) return unauthorized();
  if (!storeKind()) return noStore();
  const picId = new URL(request.url).searchParams.get("pic");
  if (picId != null) return putPicture(user, picId, request);
  const raw = await request.text();
  if (raw.length > 4_000_000) return Response.json({ error: "lesson too large to save" }, { status: 413 });
  let body;
  try { body = JSON.parse(raw); } catch { return Response.json({ error: "bad json" }, { status: 400 }); }
  const lesson = clean(body?.lesson);
  if (!lesson) return Response.json({ error: "bad lesson" }, { status: 400 });
  if (!lesson.history.some((m) => m.role === "user")) return Response.json({ error: "empty lesson" }, { status: 400 });
  const json = JSON.stringify(lesson);
  const bytes = Buffer.byteLength(json);
  if (bytes > MAX_BYTES) return Response.json({ error: `This lesson is too large to save to your account (${Math.round(bytes / 1000)} KB; the limit is ${MAX_BYTES / 1000} KB). It is still kept in this browser.`, bytes, limit: MAX_BYTES }, { status: 413 });

  const title = lessonTitle(lesson), pages = lesson.papers.files.length;
  const uid = user.id, keep = keepFor(user);
  // The same lesson sent again (e.g. after opening it): nothing to do, and it keeps its place in the list.
  const digest = Buffer.from(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(json))).toString("base64url");
  const [prevRaw, exists] = await redis([["HGET", metaKey(uid), lesson.id], ["EXISTS", lessonKey(uid, lesson.id)]]);
  let prev = null;
  try { prev = JSON.parse(prevRaw ?? "null"); } catch {}
  if (prev?.digest === digest && exists) return Response.json({ ok: true, id: lesson.id, title: prev.title, updated: prev.updated, bytes, same: true });
  const updated = Date.now();
  await redis([
    ["SET", lessonKey(uid, lesson.id), json],
    ["ZADD", listKey(uid), updated, lesson.id],
    ["HSET", metaKey(uid), lesson.id, JSON.stringify({ title, pages, updated, digest, pic: prev?.pic })],
  ]);
  // Keep the newest N.
  const [old] = await redis([["ZREVRANGE", listKey(uid), keep, -1]]);
  if (old?.length) await redis(old.flatMap((id) => [["DEL", lessonKey(uid, id), picKey(uid, id)], ["ZREM", listKey(uid), id], ["HDEL", metaKey(uid), id]]));
  return Response.json({ ok: true, id: lesson.id, title, updated, bytes });
}

export async function DELETE(request) {
  const user = await requireUser(request);
  if (!user) return unauthorized();
  if (!storeKind()) return noStore();
  const id = new URL(request.url).searchParams.get("id");
  if (!validId(id)) return Response.json({ error: "bad id" }, { status: 400 });
  await redis([["DEL", lessonKey(user.id, id), picKey(user.id, id)], ["ZREM", listKey(user.id), id], ["HDEL", metaKey(user.id), id]]);
  return Response.json({ ok: true });
}
