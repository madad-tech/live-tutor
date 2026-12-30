// The second look at a finished page.
//
// The automatic checks measure a page (overlaps, cut-off text, script errors); they can't tell that c² sits on the
// wrong side, that a name stands at the wrong part, or that a whale has its tail at its head. So when a reply is
// otherwise done, while the voice is still explaining, two small models look at it at the same time, one for the
// facts and one for how it looks (/api/review). They get the picture the student sees, the page's code, the
// question and the tutor's words, and answer with exact repairs. These are made here: the tutor's model isn't
// asked again. A repair that breaks the page, or gives it more problems, is dropped.
//
// Two rounds: the second one sees the picture of the repaired page. A third one only when the checks still find
// overlaps or cut-off parts. What was tried and measured is in scripts/bench/README.md.
import { getFile, paperPicture, paperSize, checkPaper, repairPaper, graveProblems } from "./papers.js";

const ROUNDS = 2;
const FOCUS = ["facts", "looks"]; // the facts first: where both change the same piece, theirs counts

// What the tutor said aloud and has to correct aloud ("" for nothing): only what is really false, because it says
// nearly every correction it is told ("One small correction: the cat is sitting..."). Asked for false statements
// alone, the model sent nitpicks for one page in three. So it has other kinds to put those under (corrected,
// loose, drawing), and it must call the same words false in two rounds, if there were two.
export function toCorrect(rounds) {
  const wrong = rounds.map((r) => r.aloud.filter((s) => s.kind === "false")), words = (s) => new Set(s.said.toLowerCase().match(/[\p{L}\p{N}]+/gu));
  const same = (a, b) => { const x = words(a), y = words(b); return [...x].filter((w) => y.has(w)).length >= Math.min(x.size, y.size) / 2; };
  const s = rounds.length > 1 ? wrong.flat().find((a) => wrong.filter((list) => list.some((b) => same(a, b))).length > 1) : wrong[0]?.[0];
  return s ? `You said "${s.said}". What is true: ${s.true}` : "";
}

// ask(body): sends the page to /api/review and returns its answer. alive(): false when the reply was interrupted.
// selectors(): what the voice still has to point at. changed(before, edits): the page was repaired.
// Returns what each round found and did.
export async function lookAgain(path, { question, said, ask, alive = () => true, selectors = () => [], changed = () => {}, max = ROUNDS }) {
  const rounds = [];
  let found = null; // what the automatic checks say about the page as it is
  while (alive() && (rounds.length < max || (max && rounds.length === max && graveProblems(found)))) {
    const html = getFile(path), size = paperSize(path);
    let image;
    [image, found] = await Promise.all([paperPicture(path), found ?? checkPaper(path)]);
    if (!alive()) break;
    const page = { paper: path, html, image, found: found.split("\n").filter((l) => l.startsWith("- ")).join("\n"), w: size.w, h: size.h, question, said };
    // One of the two may fail; the other's repairs still count.
    const told = await Promise.allSettled(FOCUS.map((focus) => ask({ focus, ...page })));
    const answers = told.map((x) => x.value).filter(Boolean);
    if (!answers.length) throw told[0].reason;
    const round = { problems: answers.flatMap((a) => a.problems ?? []), edits: answers.flatMap((a) => a.edits ?? []), aloud: answers.flatMap((a) => a.spoken ?? []), done: 0 };
    rounds.push(round);
    if (!round.edits.length || !alive() || getFile(path) !== html) break;
    // How many overlaps and cut-off parts the repaired page may have: one more than now, none in the last round.
    const limit = graveProblems(found) + (rounds.length < max ? 1 : 0), used = [];
    const repair = async (edits) => {
      const kept = await repairPaper(path, edits, { found, selectors: selectors(), slack: limit - graveProblems(found) });
      round.done += kept.done;
      if (kept.why) round.why ??= kept.why;
      if (kept.done) { found = kept.found; used.push(...edits); }
      return kept.done;
    };
    // Refused together: each look's repairs by themselves, so that a bad one doesn't cost the other's good ones.
    const each = answers.map((a) => a.edits ?? []).filter((e) => e.length);
    if (!await repair(round.edits) && each.length > 1) for (const edits of each) if (alive()) await repair(edits);
    if (!used.length) break;
    await changed(html, used);
  }
  return rounds;
}
