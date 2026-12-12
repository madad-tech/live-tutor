# Live Tutor

An always-on avatar you can **talk to or type to**. It listens, explains with its voice, and **draws on an SVG whiteboard very fast** while it talks. You can **interrupt it at any moment**: start talking, start typing, press ✋ or hit `Esc`.

Powered by Claude (`claude-opus-5-5`) through the Anthropic API.

## How it works

- `public/`: the web page (plain HTML/CSS/JS, no build step).
  - Voice in: the browser's Web Speech API, hands-free (🎤). Works in Chrome, Edge and Safari.
  - Voice out: the browser's speech synthesis, with a lip-synced SVG avatar.
  - Whiteboard: each shape is drawn with a quick pen stroke (≤ ~0.4 s), and text is typed out.
- `api/chat.js`: a Vercel Function that streams Claude's reply as simple lines:
  ```
  DRAW <path d="M200 480 L600 480 L200 200 Z" stroke="#1d3557" fill="none"/>
  SAY Here's a right triangle.
  CLEAR
  ```
  The page plays these in order. SVG from the model is rebuilt from an allowlist of tags and attributes before it is shown. When you interrupt, the request is aborted (so generation stops), and the model is told where it was cut off.
- `scripts/dev-server.mjs`: a tiny local server (not deployed) that runs the same function for development.

## Deploy on Vercel

1. Go to https://vercel.com/new and import `madad-tech/live-tutor`.
2. Leave the framework preset as **Other**. No build command is needed.
3. Under **Environment Variables**, add `ANTHROPIC_API_KEY` with a key from https://console.anthropic.com.
4. Click **Deploy**, then open the URL in Chrome and allow the microphone.

Optional environment variables:

| Name | Default | What it does |
|---|---|---|
| `MODEL` | `claude-opus-5-5` | Claude model to use |
| `EFFORT` | `low` | `low` gives the fastest first words; `medium` / `high` give deeper explanations |
| `MOCK` | (unset) | `1` plays a canned demo without calling the API |

Each push to `main` redeploys automatically.

## Run locally

```bash
npm install
```

```bash
ANTHROPIC_API_KEY=sk-ant-... npm run dev
```

Open http://localhost:3000. To try the UI without a key, run `npm run mock`.

## Tips

- Use headphones for the smoothest barge-in. On speakers, the app ignores words that match what the tutor is saying, and you can turn off "Talking interrupts the tutor".
- 🧽 clears the board.
