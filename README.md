# Live Tutor

An always-on avatar you can **talk to or type to**. It listens, explains with its voice, and **draws on paper while it talks**: it writes HTML pages you watch appear live, then looks at them and fixes them. You can **interrupt it at any moment**: start talking, start typing, press ✋ or hit `Esc`.

Powered by the DeepSeek API (`deepseek-chat`).

## How it works

The tutor draws like a coding agent writing files. Each drawing is a **paper**: an HTML page (with inline CSS, SVG and JavaScript) that the AI creates and changes with four tools, while you watch it being written live on the board.

| Tool | What it does |
|---|---|
| `write_file(path, content)` | Create a paper, or replace one completely |
| `read_file(path)` | Read a paper with line numbers |
| `edit_file(path, old_string, new_string, replace_all?)` | Replace exact text in a paper |
| `view_file(path)` | Render the paper (1000×600, after its scripts ran) and look at a screenshot |
| `point(path, say, selector or region, effect, label?)` | Explain one part: say a sentence while that part is highlighted. Effects: `highlight` (spotlight), `circle`, `arrow`, `underline`, `glow` |

When you ask for an explanation, the AI makes the paper, then explains it with one `point` call per sentence. Each sentence is spoken while its part of the paper is highlighted, circled or pointed at. The AI gives the parts of its papers ids so it can point at them.

Rules the app enforces: before changing an existing paper, the AI must `read_file` it, and read it again after every edit. The AI is not asked to review its drawings; it uses `view_file` only when necessary (you ask it to check, or it has a concrete doubt). After every `write_file` and `edit_file`, the app runs the page and reports any script errors or blocked network loads in the tool result, so broken pages get fixed.

- `public/app.js`: the conversation loop. It streams each AI step, shows the paper live while `write_file` is still being generated, runs the tools, sends the results back, and repeats until the AI is done (at most 40 steps per reply). The AI's text is spoken aloud while it works, and speech never stops the work: the tutor keeps drawing while it talks, and keeps talking (and pointing) after the work is done. Talking, typing, ✋ or `Esc` interrupt it at any moment.
- `public/papers.js`: the papers and the four tools. Papers live in the browser and are shown in a sandboxed frame with a security policy that blocks all network access. While a paper is still being written its scripts are off; once it's complete they run. For `view_file`, a helper inside the frame copies the page (canvas drawings included) into an image. Tabs switch between papers, and `</>` shows the code.
- `api/chat.js`: a Vercel Function that adds the instructions and tool definitions, sends one step to DeepSeek and streams the answer back. Your API key stays on the server.
- `scripts/dev-server.mjs`: a small local server (not deployed) that runs the same function.

**Cost.** After each reply, a small line shows the steps, input tokens (and how many were cached), output tokens and the price. The side panel shows the total for this browser; click it to reset. Prices come from DeepSeek's price list (off-peak is half price) and are set in `PRICES` in `public/app.js`. A reply you interrupt shows only the steps that finished.

Voice in uses the browser's Web Speech API (🎤, hands-free; Chrome, Edge and Safari). Voice out uses the browser's speech synthesis, with a lip-synced avatar.

## Deploy on Vercel

1. Go to https://vercel.com/new and import `madad-tech/live-tutor`.
2. Leave the framework preset as **Other**. No build command is needed.
3. Under **Environment Variables**, add `DEEPSEEK_API_KEY` with a key from https://platform.deepseek.com/api_keys.
4. Click **Deploy**, then open the URL in Chrome and allow the microphone.

Optional environment variables:

| Name | Default | What it does |
|---|---|---|
| `MODEL` | `deepseek-chat` | DeepSeek model to use. It must accept images, or `view_file` can't work |
| `MOCK` | (unset) | `1` plays a canned demo (draws a sunset) without calling the API |

Each push to `main` redeploys automatically.

## Run locally

Needs Node 20+. There are no dependencies to install.

```bash
DEEPSEEK_API_KEY=your-key npm run dev
```

Open http://localhost:3000. To try the UI without a key, run `npm run mock`.

## Tips

- `view_file` screenshots work in Chrome and Edge. Other browsers may not allow the capture; the AI is then told it can't see the page and carries on.

- Use headphones for the smoothest barge-in. On speakers, the app ignores words that match what the tutor is saying, and you can turn off "Talking interrupts the tutor".
- 🧽 clears the board.
