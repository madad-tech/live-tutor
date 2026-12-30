# Bayna

An always-on tutor you can **talk to or type to**, shown as a small character that lives on the board. It listens, explains with its voice, and **draws on paper while it talks**: it writes HTML pages you watch appear live, then looks at them and fixes them. You can **interrupt it at any moment**: start talking, start typing, press ✋ or hit `Esc`.

**The board is shared.** The student doesn't only watch: they play with what the tutor draws. They can drag a point, move a slider or type an answer on the page, and the tutor sees exactly what they did and reacts by voice ("You made *a* bigger, and look, *c* grew too, but less."). Other tutors show you a drawing. Here you play with the lesson, and the tutor watches what you do.

Powered by the DeepSeek API (`deepseek-chat`).

## How it works

The tutor draws like a coding agent writing files. Each drawing is a **paper**: an HTML page (with inline CSS, SVG and JavaScript) that the AI creates and changes with four tools, while you watch it being written live on the board.

| Tool | What it does |
|---|---|
| `write_file(path, content)` | Create a paper, or replace one completely |
| `read_file(path)` | Read a paper with line numbers |
| `edit_file(path, old_string, new_string, replace_all?)` | Replace exact text in a paper |
| `view_file(path, times?)` | Render the paper (1000×600, after its scripts ran) and look at a screenshot. For an animation, `times` (up to 6 moments in ms) gives one image with the moments side by side |
| `direct(path, direction)` | A stage direction for the character, in plain words ("walk along #curve down to the vertex, then look surprised", "look confused, scratching your head"), for the sentences that follow. Returns at once |
| `point(path, say, selector or region, effect, label?, final?)` | Explain one part: say a sentence while that part is highlighted. Effects: `highlight` (spotlight), `circle`, `arrow`, `underline`, `glow`. `final` marks the last point of the reply |
| `open_page(document, page? or find?)` | For a PDF or web page the user attached: read another page, or find where some words are |
| `web_search(query, images?)` | Search the web (Tavily) for current or exact facts: up to 5 results with title, link and a short extract; with `images: true` also a few pictures. Only offered when `TAVILY_API_KEY` is set |
| `read_page(url, question?)` | Read the parts of one web page that answer a question (up to about 4,000 characters) |

**Looking things up.** With a Tavily key, the tutor searches when it needs current or exact information (news, current figures, facts it isn't sure about), when you ask it to look something up, or when a real photo helps (an animal, a monument). It doesn't search for ordinary school topics. It says "Let me check that" first, so there's no silence (a search takes about 0.6-0.9 s). The links it found are shown under its reply as **Sources** and are never read aloud. A picture from a search can go on a paper: the paper keeps the link in `<img src>`, and the app downloads the picture through `/api/search` (papers can't reach the network), makes it smaller (1000 px at most) and puts it into the page as it's shown; pictures are saved with the lesson. Searches and page reads are counted in the cost line, the admin page and the daily limit.

**Show it anything.** The clip button, paste or drag-and-drop takes pictures of any type (JPEG, PNG, WebP, GIF, BMP, AVIF, SVG, TIFF, and iPhone HEIC in every browser) and PDFs, up to 4 at a time; a link typed in a message is opened too (a web page, a picture or a PDF). The tutor puts it on the board, says what matters in it and points at the exact lines or parts, and the board zooms in on them. The files are read in the browser: the AI gets a copy with the lines numbered (`public/lines.js` finds them, without OCR, in any language) and the text of a PDF. Pictures and documents stay in memory only: they are not saved with the lesson, and their text is left out of the admin records (what the tutor says about them is kept, like any answer). Links are opened by `/api/open`: public addresses only, 4 MB at most, free; pages that give no text to a server go through Tavily when it is set up.

**Lessons build up on the board.** When you ask for an explanation, the AI teaches like a teacher at a board, in stages. It writes the first stage (for example the axes) and explains it with `point` calls, one per sentence. Then it adds the next stage with `edit_file` (the curve), explains that, and so on. Tool calls run as soon as each one is complete, while the AI is still writing the next ones, so the lesson starts within seconds. The board follows the voice: each stage appears when the explanation reaches it.

Rules the app enforces: to edit a paper, the AI must know its current text: it wrote, read or edited it in this reply, or it calls `read_file` first. `write_file` can replace a paper without reading it. The AI is not asked to review its drawings; it uses `view_file` only when necessary (you ask it to check, or it has a concrete doubt). When you say something looks wrong, it looks before fixing and again after (two rounds at most, then it tells you what is left). If DeepSeek goes silent for 15 s or the connection breaks mid-answer, the app keeps what came and carries on. After every `write_file` and `edit_file`, the app runs the page and reports any script errors or blocked network loads in the tool result, so broken pages get fixed.

**No sentence twice.** Everything the tutor says is spoken at once, so it must not say it again. The app checks each sentence against what was already said in the reply. A sentence that repeats one of them is not spoken: all its meaning words for a short sentence, three quarters of them for a sentence of 8 words or more, unless it brings a new number, letter, direction or month ("ray two" after "ray one" is new). For a point, the AI gets "Not said: the student heard this a moment ago". Once the final point has been said, the reply is "closing":
- If an edit in that message failed, the AI is told the student has heard everything. It fixes quietly with small edits, and the reply ends as soon as the fixes work, with no new sentence. At most 3 more requests are used, and plain text is no longer spoken.
- If stage spots are still empty, it removes them (the reply then ends) or fills and explains only the new part.
- If only points failed, the reply ends: their sentences would come after the closing one.
- When an edit reports problems on a page it has already talked about, the result reminds it not to say any of it again.

### The shared board

Every paper gets a small built-in library, so the tutor builds interactive pages from ready parts instead of writing drag code from scratch:

| In the paper | What happens |
|---|---|
| `data-lt-drag` on an SVG or HTML element | The student can drag it. `="x"` or `="y"` limits it to one axis, `data-lt-min-x` / `max-x` / `min-y` / `max-y` bound it, and `data-lt-snap` rounds to a grid. While it moves, it fires an `lt-move` event, so the page updates what depends on it. The drop is reported |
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

### The character

The tutor is a small character that lives on the board, on a layer above the papers. Clicks pass through it, so drags, sliders and answer boxes work as before. **It is drawn by a second model, the choreographer** (`api/choreo.js`, DeepSeek flash): at the start of each lesson it draws a character that suits the subject (a scientist for a parabola, a leaf for photosynthesis), and later it draws new versions of it and objects for it when the tutor's directions need them. Until the first drawing arrives (about 3–4 s, while the tutor starts talking) a built-in mascot stands in. **Each new page may get its own character**: when the tutor starts writing a new page, the choreographer gets its title and what the current character was made for, and either keeps it (same subject; answer "KEEP", about 1 s, $0.00004) or draws a new one that suits the page (another subject; about 3 s, $0.0008–0.001). Each page keeps its character and that character's versions; when the board shows an earlier page again, its character comes back. The first page of the reply that drew the lesson's character keeps it without asking.

Every drawing follows one contract, so the app can animate whatever is drawn: an SVG with `viewBox="-50 -60 100 110"` (centre at 0,0, standing on y 45) and parts with fixed ids: `eye-l`/`eye-r` (blink), `pupil-l`/`pupil-r` (look around), `mouth` and `mouth-open` (talking), `arm-l`/`arm-r` with `data-pivot` at the shoulder and `data-hand` where it holds objects, `data-head` for hats. Drawings are cleaned before use (shapes, gradients and short text only: no scripts, links, styles, events or network loads). The app adds a light rim so it reads on dark papers. It works on phones (it grows a little on small boards).

**On its own** it follows the app:
- when idle it stays where it last was (next to what was explained last) and floats gently; it only steps off text or controls it would cover;
- it shows a thought bubble while the tutor thinks;
- it stops at once and turns to the student when they talk or type (barge-in);
- it holds a pen beside the part being written (from the page's layout plan);
- it walks to the target of each `point`, stands beside it rather than on it, looks at it and points.

It keeps off text, drag handles and controls, steps aside while the student drags or slides something, and never moves faster than 520 board units per second.

**Stage directions → the choreographer.** The tutor calls `direct` with a short direction, about movement ("walk along #curve down to the vertex"), a feeling or look ("look confused, scratching your head: I didn't understand what the student meant", "be delighted", "put on a lab coat") or an object ("hold a watering can"). The app groups the directions of a stage with the sentences that follow them, and sends each group once to `/api/choreo`. The choreographer sees:
- the board picture (500×300);
- the boxes of the page's elements with ids, with 9 points along each line and curve;
- the sentences, the character's position, the student's area, and the versions and objects drawn so far.

It returns an **action script**, plus what still needs drawing:

```json
{"steps": [{"sentence": 1, "at": 0, "path": "M 120 80 C 160 300, 240 520, 330 585", "duration": 2.4, "pose": "walk", "look": "#vertex"},
           {"sentence": 2, "at": 0.5, "as": "surprised", "gesture": "jump"}],
 "draw": [{"name": "surprised", "kind": "look", "what": "wide eyes, raised eyebrows, hands lifted"}]}
```

`as` names a version of the character ("base" is the normal one). Each version or object in `draw` is drawn by a separate request (`mode: "draw"`) from the base character, so it matches; it shows as soon as it arrives if its sentence is still playing (at least 3 s), and is kept for the lesson (saved with it) and reused. The browser checks every step (`checkPlan`, `checkDraws` in `public/character.js`) and drops anything malformed. Paths are kept inside the board, bent around text and the student's area, smoothed and speed-capped. Until a plan arrives (about 1 s) the character uses its default moves, then switches smoothly. Built-in objects: pen, pointer stick, magnifying glass.

Measured on 6 real sessions (2026-12-16): plan 0.9–1.3 s, $0.0002 per call; drawing the character or a version 2.9–4.8 s, $0.0006–0.0014 (about 1,000–2,200 output tokens; the base drawing is cached in the input); an object 1.7 s, $0.0003. A lesson's character costs about $0.001–0.004 in all. A version needed in the first reply appears about 3.5 s after its sentence starts (the character has to be drawn first); later ones about 4.5 s after the direction, and at once once drawn. Calls are counted in the cost line, on the admin page (marked "character choreographer") and in the daily limit.

### Drawing library, maths and the automatic fixer

Every paper also gets **LT**, a small drawing library (`public/lt-draw.js`), so the tutor computes positions instead of guessing them:
- `LT.axes` draws axes with ticks from the scale, then `plot`, `point`, `area`, `tangent` and `asymptote`.
- `LT.triangle` draws a triangle, with `.square(side)` drawn outward and with angles.
- `LT.arrow`, `LT.circle`, `LT.box` (its text shrinks to fit), `LT.flow` (steps with arrows), `LT.numberLine` and `LT.table`.
- `LT.label` puts a label in free space next to what it names, off lines, curves and other labels, with a leader line when it has to go further away. Axis tick labels have a white halo and stay above the curves.

`LT.math(target, "\\frac{a}{b}")` renders formulas with **KaTeX**, bundled in `public/vendor/katex-inline.js` and built by `scripts/build-katex.mjs`. The bundle is 514 KB, so only papers that call `LT.math` get it. It works in HTML and inside SVG, and stays left-to-right in Arabic lessons.

**Stages without reloading.** When an edit only fills an empty spot (a new stage), the board adds it to the running page: what the student moved stays where it is, and the stage's script runs once. Any other edit reloads the page.

**While a page is being written**, empty spots that scripts will fill show a striped placeholder and a "✎ drawing…" chip, instead of blank space.

**Automatic layout fixer.** After each `write_file` and `edit_file`, the page check first moves hand-placed SVG labels that it flags to the nearest clean spot. Flagged means:
- on other text;
- hidden under a shape;
- cut off;
- with a line through its middle.

A moved label stays on the same background shape, and every move is undone if the check gets worse. The moves are written back into the file, and the tool result lists them. Only what can't be fixed this way is reported to the AI.

### Files

- `public/app.js`: the conversation loop. It streams each AI step, shows the paper live while `write_file` is still being generated, runs the tools, sends the results back, and repeats until the AI is done (at most 20 steps per reply). The AI's text is spoken aloud while it works, and speech never stops the work: the tutor keeps drawing while it talks, and keeps talking (and pointing) after the work is done. Talking, typing, ✋ or `Esc` interrupt it at any moment.
- `public/lt-draw.js`: the LT drawing library and the label fixer, inlined into every paper. `public/vendor/katex-inline.js`: KaTeX for `LT.math` (generated).
- `public/papers.js`: the papers, the four tools and the shared-board library. Papers live in the browser and are shown in a sandboxed frame with a security policy that blocks all network access. While a paper is still being written its scripts are off; once it's complete they run. For `view_file`, a helper inside the frame copies the page (canvas drawings included) into an image. Tabs switch between papers, and `</>` shows the code.
- `public/character.js`: the character: plays the choreographer's drawings (parts contract, cleaning), the animation engine, default behaviours, action-script checks, objects.
- `api/choreo.js`: the choreographer (a Vercel Function): draws the character, its versions and objects; stage directions + board picture + element boxes → action script.
- `api/chat.js`: a Vercel Function that adds the instructions and tool definitions, sends one step to DeepSeek and streams the answer back. Your API key stays on the server.
- `scripts/dev-server.mjs`: a small local server (not deployed) that runs the same function.

**Saving tokens.** Every step resends the conversation, so the app keeps it small:
- After each reply, the full text of written papers, file contents that were read, long edits and screenshots are replaced by short notes. The AI reads a paper again only when it needs to change it.
- Only the latest screenshot is sent.
- The AI is told to put independent tool calls in one message. A reply that ends with a `final` point needs no extra request.
- The start of the conversation stays the same from step to step, so DeepSeek bills most input at the cheap cached price.

A staged lesson costs about $0.003 and a drawing about $0.002.

**Lessons are saved** in the browser (conversation and papers), so a reload keeps them. **＋** starts a new lesson. **⬇** downloads the paper on the board as a picture (PNG, 2000×1200), or as the HTML file while the `</>` code view is open. Papers are always laid out at 1000×600 and scaled to fit, so they look the same on a phone.

**Cost.** After each reply, a small line shows the steps, input tokens (and how many were cached), output tokens and the AI's price. The side panel shows the total for this browser, AI and voice; click it to reset. Prices come from DeepSeek's price list (off-peak is half price) and are set in `api/_lib.js`; the server adds the cost to each answer. A reply you interrupt shows only the steps that finished.

**Subtitles and player.** Under the board, what the tutor says appears as subtitles, like a movie. Every sentence is a scene (the sentence, its pointer and what the board showed). ⏮ / ⏭ go to the previous or next scene: the board, the pointer and the voice replay it (TTS audio is kept, so a replay costs nothing), and the replay runs on until it catches up with the tutor. ⏸ / ▶ pause and resume, ⏹ stops the tutor, and ● Live jumps back to now. Typing or sending a message while replaying goes back to the end of the conversation.

**Agent monitor.** The "Agent ▸" tab on the right edge opens a live log of what the agent does, newest first: each request (tokens, cost, time), what it said, every tool call with its arguments and result (✓/✗, time), automatic notes, student actions on the board, errors and interruptions. Click an entry for details; 📋 copies the whole log.

Voice in (🎤, hands-free): the admin chooses on `/admin` (settings → Mic) what turns the user's speech into text. **Browser** (default): the browser's own speech recognition, free, only in Chrome, Edge and Safari, in the browser's language. **Scribe v2 Realtime** or **Scribe v3 Live** (ElevenLabs, needs `ELEVENLABS_API_KEY`, $0.22 per hour of audio each): work in every browser and detect the language; v3 also judges from the words whether you have finished, so a pause to think doesn't send half a sentence. **Gemini Transcribe Live 1** (Google, needs `GEMINI_API_KEY`, about $0.38 per hour of audio): 88 languages, added to compare Arabic. On Google's free plan the audio may be used to improve its products. Audio goes from the browser straight to the provider with a single-use token (`/api/listen`), only while someone is talking; the seconds are counted per version on the admin page. If the chosen version can't be used, the browser's recognition takes over and the admin page shows the last problem. Visitors without an account always use the browser's.

Voice out uses **the browser's voice** by default: instant and free, but more robotic. Under the menu you can pick which of your system's voices it uses (★ marks the better "natural"/online ones, e.g. Edge's "Online (Natural)" or Chrome's "Google" voices), its speed and pitch, and hear a sample with ▶; the choice is saved in the browser. The menu also offers **OpenAI voices** (Coral, Nova, Sage, Ash, Verse; `gpt-4o-mini-tts`, needs `OPENAI_API_KEY`, about $0.015 per minute of speech) **ElevenLabs voices** (needs `ELEVENLABS_API_KEY`; speak French, Spanish and German): "with feeling" (Sarah, Jessica, Alice, Lily, Brian, Will; Eleven v3, about $0.08 per 1,000 characters) acts the tutor's voice tags such as `[excited]` or `[curious]`, which are never shown or read by the other voices; "fast" (Sarah, Brian; Flash v2.5, about $0.04 per 1,000 characters, first audio about 0.3 s) ignores them, a **Qwen voice** (Lingxin, "with feeling"; Alibaba Qwen Audio 3.0 TTS Plus with the Token Plan key `ALIBABA_API_KEY`, acts the same tags, e.g. `[laughs]` is a real laugh; $0.20 per 10,000 characters pay-as-you-go, first audio about 2 s slower than ElevenLabs) and **DeepSeek voices** (Stella, Tide). All go through `api/tts.js`, so your keys stay on the server. Each sentence's audio is requested as soon as the sentence is ready, and the next ones are fetched while one plays. The first sentence starts about 1.5 s after its text, and later sentences follow with no gap. The character's mouth follows the loudness of the audio (with the browser's voice, which gives no audio level, it moves with a simulated talking motion). If a voice fails for a sentence, the browser's voice reads it; a voice whose key isn't set is skipped for the rest of the session.

DeepSeek's voice supports English, Chinese, Cantonese, Japanese, Korean, Malay, Arabic, Indonesian, Thai and Vietnamese. For other languages (French, Spanish, German, …) pick the browser's voice. The voice costs $0.225 per 10,000 characters (limited-time price; list price $0.45), about $0.02–0.03 for a spoken lesson. That is roughly 10 times the cost of the AI itself. The cost panel shows the two costs separately.

## Deploy on Vercel

The site: `/` landing page (with the tutor itself: visitors try a few questions without signing in, and the example questions ask the tutor), `/login` (Google sign-in), `/app` (the tutor, signed in only), `/account` (plan, usage, billing, delete account), `/privacy`, `/terms`, `/refunds`, `/admin`.

1. Go to https://vercel.com/new and import `madad-tech/live-tutor`. Framework preset **Other**, no build command.
2. **Storage** (required: accounts live there): project → **Storage** → **Create Database** → **Upstash for Redis** (free plan), connect it to the project. Vercel adds `KV_REST_API_URL` and `KV_REST_API_TOKEN`.
3. **Google sign-in**: in https://console.cloud.google.com create a project → **APIs & Services → OAuth consent screen** (External; app name, support email, your domain, links to `/privacy` and `/terms`; scopes `openid email profile` only; **Publish app**) → **Credentials → Create OAuth client ID → Web application**, authorized JavaScript origins `https://your-domain` (and the `*.vercel.app` URL while testing). Copy the client id.
4. **Environment variables** (Settings → Environment Variables), then redeploy:

| Name | Required | What it does |
|---|---|---|
| `DEEPSEEK_API_KEY` | yes | https://platform.deepseek.com/api_keys |
| `GOOGLE_CLIENT_ID` | yes | the OAuth client id from step 3 |
| `SESSION_SECRET` | yes | a long random string (e.g. `openssl rand -hex 32`); signs the session cookie |
| `ADMIN_EMAILS` | no | Google accounts (comma-separated) that may open `/admin` by signing in |
| `ADMIN_PASSWORD` | no | a password way into `/admin` (backup) |
| `PAYMENTS` | no | `on` turns plans and payments on. Unset (now): everything is free when signed in, with a fair-use daily allowance (`FREE_DAILY_USD`, default `0.3`, ≈ 30 lessons) and all voices; no pricing on the site |
| `GUEST_ROUNDS` | no | questions a visitor can ask on the landing page without signing in, default `4` per visit (a reload starts a new trial) |
| `GUEST_TRIAL_USD` | no | most one guest trial may cost, default `0.08` |
| `GUEST_TRIALS_PER_IP_DAY` | no | guest trials per IP address per day, default `10` |
| `GUEST_POOL_DAILY_USD` | no | what all guests together may spend per day, default `1` |
| `DAILY_LIMIT_USD` | recommended | overall spending stop per day (AI + voice, all users) |
| `FREE_POOL_DAILY_USD` | recommended | what all free users together may spend per day; paid users go on |
| `FREE_DAILY_USD` | no | free allowance per user per day, default `0.3` with payments off, `0.03` with payments on |
| `PLUS_MONTHLY_USD`, `PRO_MONTHLY_USD` | no | monthly allowances, default `3` and `8` |
| `OVERDRAFT_USD` | no | how far a reply already started may go past the allowance, default `0.03` |
| `RATE_CHAT_PER_MIN`, `RATE_TTS_PER_MIN`, `RATE_CHOREO_PER_MIN` | no | per-user request limits, default 40 / 120 / 30 |
| `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET` | no | Cloudflare Turnstile bot check on sign-in |
| `MAX_TOKENS` | no | output cap per AI request, default 16000 |
| `OPENAI_API_KEY`, `OPENAI_TTS_MODEL` | no | OpenAI voices (paid plans) |
| `MODEL`, `THINKING`, `MOCK` | no | as before |
| `REVIEW_MODEL`, `REVIEW` | no | the second look at a finished page: while the voice still explains, a small model checks it, once for the facts and once for how it looks, and repairs it (about $0.003 a page). `gpt-6-luna:low` when `OPENAI_API_KEY` is set and has credit, else there is none; `REVIEW=off` turns it off |
| `BILLING_PROVIDER` | for payments | `stripe` (`paddle` and `lemonsqueezy` are not implemented yet); unset = "payments coming soon" |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | for payments | from the Stripe dashboard |
| `BILLING_PRICE_PLUS`, `BILLING_PRICE_PRO` | for payments | the `price_…` ids of the two monthly prices |
| `APP_URL` | no | `https://your-domain`, for checkout return links |
| `ELEVENLABS_API_KEY`, `ELEVENLABS_PRICE`, `ELEVENLABS_V3_PRICE` | no | ElevenLabs voices (see main's notes); prices shown, default `0.4` / `0.8` US$ per 10k characters |
| `ELEVENLABS_LISTEN_PRICE`, `LISTEN_TICKETS_PER_DAY` | no | the mic with ElevenLabs Scribe (same key): US$ per hour of audio, default `0.22` (`GEMINI_LISTEN_PRICE` for Google's, default `0.38`); most live sessions per user per day, default `400` |
| `QWEN_VOICE_PRICE` | no | US$ per 10k characters for the Qwen voice, default `0.2` |
| `GEMINI_API_KEY`, `ALIBABA_API_KEY` | no | other AI models in the model dropdown; the Gemini key also for the mic with Google |
| `TAVILY_API_KEY`, `TAVILY_CREDIT_PRICE` | no | web search for the tutor (1,000 free credits a month); price per credit, default `0.008` |

5. **Payments (Stripe)**:
   1. Products: "Bayna Plus" $7/month and "Bayna Pro" $15/month, recurring. Copy the price ids.
   2. Developers → Webhooks → endpoint `https://your-domain/api/billing-webhook` with the events `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `invoice.paid`, `invoice.payment_failed`. Copy the signing secret.
   3. Settings → Billing → Customer portal: allow updating the card, invoices, cancelling (at period end) and switching between the two prices; return link `https://your-domain/account`.
   4. Test in test mode with card `4242 4242 4242 4242`, then repeat in live mode with the live keys.
6. **Before launch**: the legal pages are written for the free beta (no address, no payments): update them and have a lawyer check them before taking payments. While Bayna is "coming soon" (admin page), only admins and testers can use the app: turn it OFF there on launch day. Vercel's free Hobby plan is for non-commercial use: switch to Pro before taking payments.

Each push to the production branch redeploys automatically.

**Plans and allowances.** Defined once in `api/_plans.js` (shown by `/api/plans`). Allowances are in US$ of real AI + voice cost, which the server measures on every request; people see them as lessons (≈ $0.01 each). Free: a daily allowance, browser voice only. Plus/Pro: monthly allowance from the billing period's start, natural voices. A new question is refused when the allowance is used up (the tutor says so and the app shows an Upgrade banner); a reply already started may finish within `OVERDRAFT_USD`.

**Lessons and memory.** Lessons are saved to the account (📚 in the board bar: list, open, delete; free keeps 20, paid 500). The tutor keeps short notes about the student (name, level, goals, topics, mistakes; at most 600 characters), updated with one cheap request at the end of a lesson and given to the tutor at the start of the next one. The student can see and erase them in the 📚 panel.

## Admin page

Open `/admin` (for example `https://your-app.vercel.app/admin`) and sign in with a Google account listed in `ADMIN_EMAILS` (or with `ADMIN_PASSWORD`). It shows:
- **settings:** the AI model and thinking level every lesson uses, the default voice, and the voice profiles users may pick (users choose a profile by name, like Sarah or Brian, in the app's ⚙ panel and never see engines; each profile has a first engine and a fallback, tried in that order for each sentence, then the device voice). Saved in storage (`lt:settings`), used by new requests within 15 seconds;
- **users:** every account with its number of conversations; click one to list its conversations;
- **costs:** today, the last 30 days, and a chart per day split into AI and voice, with the numbers as a table;
- **usage:** conversations and AI requests per day, tokens and how many were cached, and errors;
- **conversations:** the last 100, with their first message, number of requests, cost and errors;
- **a conversation** in two panes: on the left as the student lived it (their words, what the tutor said and pointed at, the pages it drew, which can be shown); on the right behind the scenes, every step: the raw messages the AI received and its raw answer, what the tutor said, each tool call (`write_file`, `edit_file`, `read_file`, `view_file`, `point`) with its arguments and the result the app sent back (errors in red), timings, tokens and the cost of each step. A written page can be previewed, and an edit shows what it replaced.

It refreshes every 5 seconds while open, so you can watch conversations live.

The data is kept in an **Upstash Redis** database, which has a free plan. To add one: in your Vercel project open **Storage** → **Create Database** → **Upstash for Redis**, connect it to this project, then redeploy. Vercel adds `KV_REST_API_URL` and `KV_REST_API_TOKEN` itself. Without a database nothing is recorded, and the admin page says so. Running locally, the data is kept in memory.

Privacy: conversations (what users typed or said, and what the tutor wrote) are stored for 30 days, then deleted automatically. Daily totals are kept for 400 days.

## Run locally

Needs Node 20+. There are no dependencies to install.

```bash
DEEPSEEK_API_KEY=your-key npm run dev
```

Open http://localhost:3000 and use the dev sign-in on `/login` (any email; the dev server turns it on with `DEV_LOGIN=1` and keeps accounts in memory). To try the UI without a key, run `npm run mock`.

## Tips

- `view_file` screenshots work in Chrome and Edge. Other browsers may not allow the capture; the AI is then told it can't see the page and carries on.

- Use headphones for the smoothest barge-in. On speakers, the app ignores words that match what the tutor is saying, and you can turn off "Talking interrupts the tutor".
- **＋** starts a new lesson.
