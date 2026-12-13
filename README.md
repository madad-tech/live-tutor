# Live Tutor

An always-on avatar you can **talk to or type to**. It listens, explains with its voice, and **draws on paper while it talks**: it writes SVG drawings you watch appear live, and you draw and write on the same board with a pen. You can **interrupt it at any moment**: start talking, start typing, press ✋ or hit `Esc`.

**The board is shared.** The student doesn't only watch: they play with what the tutor draws. They can drag a point, move a slider, type an answer, or take the ✏️ pen and draw or write anywhere on the board, and the tutor sees exactly what they did (a picture of their ink comes with it, so it reads their handwriting) and reacts by voice ("You made *a* bigger, and look, *c* grew too, but less."). Other tutors show you a drawing. Here you play with the lesson, and the tutor watches what you do.

Powered by the DeepSeek API (`deepseek-chat`).

## How it works

The tutor draws like a coding agent writing files. Each drawing is a **paper**: an SVG drawing in a 1000×600 space (with `<style>`, `<defs>`, optional `<script>`, and HTML controls inside `<foreignObject>`) that the AI creates and changes with four tools, while you watch it being drawn live on the board.

| Tool | What it does |
|---|---|
| `write_file(path, content)` | Create a paper, or replace one completely |
| `read_file(path)` | Read a paper with line numbers |
| `edit_file(path, old_string, new_string, replace_all?)` | Replace exact text in a paper |
| `view_file(path, times?)` | Render the paper (1000×600, after its scripts ran) and look at a screenshot. For an animation, `times` (up to 6 moments in ms) gives one image with the moments side by side |
| `point(path, say, selector or region, effect, label?, final?)` | Explain one part: say a sentence while that part is highlighted. Effects: `highlight` (spotlight), `circle`, `arrow`, `underline`, `glow`. `final` marks the last point of the reply |

**Lessons build up on the board.** When you ask for an explanation, the AI teaches like a teacher at a board, in stages. It writes the first stage (for example the axes) and explains it with `point` calls, one per sentence. Then it adds the next stage with `edit_file` (the curve), explains that, and so on. Tool calls run as soon as each one is complete, while the AI is still writing the next ones, so the lesson starts within seconds. The board follows the voice: each stage appears when the explanation reaches it.

Rules the app enforces: to edit a paper, the AI must know its current text: it wrote, read or edited it in this reply, or it calls `read_file` first. `write_file` can replace a paper without reading it. The AI is not asked to review its drawings; it uses `view_file` only when necessary (you ask it to check, or it has a concrete doubt). When you say something looks wrong, it looks before fixing and again after (two rounds at most, then it tells you what is left). If DeepSeek goes silent for 45 s mid-answer, the app keeps what came and carries on. After every `write_file` and `edit_file`, the app runs the paper, uses its sliders, buttons and other controls, and reports any script errors in the tool result, so broken papers get fixed. When a reply is about to end, the finished papers are checked once more: stages announced but never drawn, text that overlaps other text or is cut off at the edge, and empty paths (a curve whose loop drew nothing). The tutor gets one list to fix. Checking this after every staged edit made it chase problems for 20 steps.

### The shared board

Every paper gets a small built-in library, so the tutor builds interactive pages from ready parts instead of writing drag code from scratch:

| In the paper | What happens |
|---|---|
| `data-lt-drag` on an SVG element | The student can drag it. `="x"` or `="y"` limits it to one axis, `data-lt-min-x` / `max-x` / `min-y` / `max-y` bound it, and `data-lt-snap` rounds to a grid. While it moves, it fires an `lt-move` event, so the page updates what depends on it. The drop is reported |
| `<input>`, `<select>`, `<textarea>` | Every change is reported (id and value) |
| `data-lt-answer="q1"` on a container | An answer box: its button or Enter checks it. `data-lt-expect="25"` on a field (and `data-lt-tolerance`) checks it exactly and at once, and the box gets `data-lt-result="right"` or `"wrong"`. Buttons with `data-lt-value` make a multiple choice, and the right one has `data-lt-correct` |
| `data-lt-click` | Clicks are reported |
| `LT.state({a: 3, c: 5})` / `LT.emit(type, data)` | Values sent with every report, so the tutor knows what the student sees / report anything else |

The student's actions appear in the chat (✋, in purple). They are sent to the tutor as short text, which costs far less than a screenshot. They go with the student's next message, or on their own when the student says nothing.

**When the tutor reacts by itself** ("The tutor reacts to what I do on the board", on by default):
- 0.6 s after an answer or a click, and 2.5 s after the student stops moving things. Moving the same thing several times counts as one move, the last one.
- Never while it is talking or working, or while the student is typing or speaking. It waits until it's done.
- It reacts in a sentence or two: it says what the move shows, gives a hint after a wrong answer, and praises and gives the next challenge after a right one. When there's nothing worth saying it answers `[silent]`, which is neither shown nor spoken.
- After 6 automatic reactions in a row it stops reacting on its own until the student says something, to keep costs down. Their actions are still sent with their next message.

The tutor's lessons end with something to do on the board ("drag C up and watch side c"), and then it waits. `view_file` shows the paper as it is on the board, with what the student moved or typed. Editing a paper reloads it and resets what the student moved, so the tutor is told to react by talking and pointing rather than redrawing.

### The student's pen

The toolbar over the board has 👆 (use the paper: drag, slide, answer), ✏️ pen, 𝐓 text (click where, type, Enter), 🧽 eraser (wipes only the student's own ink), four colours, ↶ undo (also Ctrl+Z) and 🗑 clear. The ink lives on a layer over the paper, in the same 1000×600 space, and is kept per paper (it stays when the tutor edits the paper, and is saved with the lesson). With nothing on the board, picking the pen opens a blank `board.svg`.

What the student draws is reported to the tutor like the other board actions: strokes drawn one after another become one action ("drew 5 pen strokes (ink-1 … ink-5) at board position x 624–771, y 499–555, over #stage-5"), typed text is quoted, and erasing is reported (ink the tutor hasn't heard about yet just disappears from the report). A **picture of the board with the ink** is attached to that message, so the tutor reads handwriting, sketches and circled parts. The picture is dropped from the conversation after the reply. The ink has ids (`ink-3`), so the tutor can `point` at it. It answers on its own paper, for example with a tick next to the answer or the next step below it. The tutor reacts 3 s after the student stops drawing (1.5 s after typed text), or with the student's next message.

### Files

- `public/app.js`: the conversation loop. It streams each AI step, shows the paper live while `write_file` is still being generated, runs the tools, sends the results back, and repeats until the AI is done (at most 20 steps per reply). The AI's text is spoken aloud while it works, and speech never stops the work: the tutor keeps drawing while it talks, and keeps talking (and pointing) after the work is done. Talking, typing, ✋ or `Esc` interrupt it at any moment.
- `public/papers.js`: the papers, the student's ink, the four tools and the shared-board library. Papers live in the browser and are shown in a sandboxed frame with a security policy that blocks all network access; the SVG is placed in a small HTML page that fills the frame. While a paper is still being written its scripts are off. Once it's complete, its scripts run after the whole drawing has loaded, in document order, except that a script using a name another script declares runs after that one (the model sometimes adds a stage's script above the main one). Error line numbers stay the paper's own. For `view_file`, a helper inside the frame copies the page into an image. Tabs switch between papers, and `</>` shows the code.
- `api/chat.js`: a Vercel Function that adds the instructions and tool definitions, sends one step to DeepSeek and streams the answer back. Your API key stays on the server.
- `scripts/dev-server.mjs`: a small local server (not deployed) that runs the same function.

**Saving tokens.** Every step resends the conversation, so the app keeps it small:
- After each reply, the full text of written papers, file contents that were read, long edits and screenshots are replaced by short notes. The AI reads a paper again only when it needs to change it.
- Only the latest screenshot is sent.
- The AI is told to put independent tool calls in one message. A reply that ends with a `final` point needs no extra request.
- The start of the conversation stays the same from step to step, so DeepSeek bills most input at the cheap cached price.

A staged lesson costs about $0.003 and a drawing about $0.002.

**Lessons are saved** in the browser (conversation and papers), so a reload keeps them. **＋** starts a new lesson. **⬇** downloads the paper on the board as a picture (PNG, 2000×1200, with the student's ink), or as the SVG file while the `</>` code view is open. Papers are always laid out at 1000×600 and scaled to fit, so they look the same on a phone.

**Cost.** After each reply, a small line shows the steps, input tokens (and how many were cached), output tokens and the AI's price. The side panel shows the total for this browser, AI and voice; click it to reset. Prices come from DeepSeek's price list (off-peak is half price) and are set in `api/_lib.js`; the server adds the cost to each answer. A reply you interrupt shows only the steps that finished.

Voice in uses the browser's Web Speech API (🎤, hands-free; Chrome, Edge and Safari).

Voice out uses **DeepSeek text-to-speech** by default (voices Stella or Tide), through `api/tts.js`, so your key stays on the server. Each sentence's audio is requested as soon as the sentence is ready, and the next ones are fetched while one plays. The first sentence starts about 1.5 s after its text, and later sentences follow with no gap. The avatar's mouth follows the loudness of the audio. If DeepSeek's voice fails for a sentence, the browser's voice reads it. You can also pick "the browser's voice" in the menu: it's instant and free, but more robotic.

DeepSeek's voice supports English, Chinese, Cantonese, Japanese, Korean, Malay, Arabic, Indonesian, Thai and Vietnamese. For other languages (French, Spanish, German, …) pick the browser's voice. The voice costs $0.225 per 10,000 characters (limited-time price; list price $0.45), about $0.02–0.03 for a spoken lesson. That is roughly 10 times the cost of the AI itself. The cost panel shows the two costs separately.

## Deploy on Vercel

1. Go to https://vercel.com/new and import `madad-tech/live-tutor`.
2. Leave the framework preset as **Other**. No build command is needed.
3. Under **Environment Variables**, add `DEEPSEEK_API_KEY` with a key from https://platform.deepseek.com/api_keys.
4. Click **Deploy**, then open the URL in Chrome and allow the microphone.

Optional environment variables:

| Name | Default | What it does |
|---|---|---|
| `MODEL` | `deepseek-chat` | DeepSeek model to use. It must accept images, or `view_file` can't work |
| `MOCK` | (unset) | `1` plays a canned demo without calling the API: an interactive right triangle you can drag, with an answer box, and canned reactions to what you do |
| `ADMIN_PASSWORD` | (unset) | Password for the admin page at `/admin`. Without it the admin page is off |
| `DAILY_LIMIT_USD` | (unset) | Spending limit per day (UTC), AI and voice together, e.g. `2`. Once it's reached, the tutor answers that it's out of budget until tomorrow and the voice falls back to the browser's free voice. Needs the storage below |
| `ACCESS_CODE` | (unset) | If set, the app asks for this code once (it's kept in the browser) and refuses requests without it. Without it, anyone with the link can use your DeepSeek account |

Each push to `main` redeploys automatically.

## Admin page

Open `/admin` (for example `https://your-app.vercel.app/admin`) and sign in with `ADMIN_PASSWORD`. It shows:
- **costs:** today, the last 30 days, and a chart per day split into AI and voice, with the numbers as a table;
- **usage:** conversations and AI requests per day, tokens and how many were cached, and errors;
- **conversations:** the last 100, with their first message, number of requests, cost and errors;
- **every step of a conversation:** what the tutor said, each tool call (`write_file`, `edit_file`, `read_file`, `view_file`, `point`) with its arguments and the result the app sent back (errors in red), timings, tokens and the cost of each step. A written page can be previewed, and an edit shows what it replaced.

It refreshes every 5 seconds while open, so you can watch conversations live.

The data is kept in an **Upstash Redis** database, which has a free plan. To add one: in your Vercel project open **Storage** → **Create Database** → **Upstash for Redis**, connect it to this project, then redeploy. Vercel adds `KV_REST_API_URL` and `KV_REST_API_TOKEN` itself. Without a database nothing is recorded, and the admin page says so. Running locally, the data is kept in memory.

Privacy: conversations (what users typed or said, and what the tutor wrote) are stored for 30 days, then deleted automatically. Daily totals are kept for 400 days.

## Run locally

Needs Node 20+. There are no dependencies to install.

```bash
DEEPSEEK_API_KEY=your-key npm run dev
```

Open http://localhost:3000. To try the UI without a key, run `npm run mock`.

## Tips

- `view_file` screenshots work in Chrome and Edge. Other browsers may not allow the capture; the AI is then told it can't see the page and carries on.

- Use headphones for the smoothest barge-in. On speakers, the app ignores words that match what the tutor is saying, and you can turn off "Talking interrupts the tutor".
- **＋** starts a new lesson.
