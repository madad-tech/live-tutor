---
name: colab
description: Run Python scripts and Jupyter notebooks on Google Colab VMs (CPU, GPU or TPU) with Google's official `colab` CLI (google-colab-cli). Use whenever the user says "colab", or asks to run a notebook/script on Colab or on a remote GPU/TPU. Covers install, sign-in from a headless cloud sandbox, running code, and cleanup.
---

# Google Colab via the `colab` CLI

The official CLI is `google-colab-cli` on PyPI (repo: github.com/googlecolab/google-colab-cli).
It provisions Colab VMs, runs code/notebooks on them, syncs files and tears them down.
Its own full guide is bundled: run `colab skill` (agent guide) or `colab readme` when you need details.

## 1. Install (every new sandbox)

```bash
command -v colab >/dev/null || pip install -q google-colab-cli
```

## 2. Network requirements

The cloud environment must allow:
- `colab.research.google.com`
- `*.googleapis.com` (default allowlist; OAuth tokens + Colab APIs)
- `*.prod.r.colab.dev` — each VM gets its own address under this domain. A wildcard can only
  be added by the user in the environment settings (cloud environment menu → Edit → Network
  access → Allowed domains). If a run fails with
  `403 ... agent proxy: no rule or network setting allows this host` for a `*.colab.dev` host,
  ask the user to add it there.

## 3. Sign in (Application Default Credentials)

Always pass `--auth=adc` before the subcommand: `colab --auth=adc <cmd>`. The default oauth2
mode needs a local browser and does not work in the sandbox.

Check first — credentials only last as long as the sandbox:

```bash
timeout 30 colab --auth=adc whoami
```

If it says "No valid default credentials found", run the sign-in in the background, fed by a
FIFO so the verification code can be passed in later:

```bash
D=<scratchpad>/gauth; mkdir -p $D; rm -f $D/in; mkfifo $D/in
nohup bash -c "tail -f $D/in | gcloud auth application-default login --no-launch-browser \
  --scopes=openid,https://www.googleapis.com/auth/cloud-platform,https://www.googleapis.com/auth/userinfo.email,https://www.googleapis.com/auth/colaboratory \
  > $D/out 2>&1" >/dev/null 2>&1 &
for i in $(seq 1 20); do grep -q "https://" $D/out 2>/dev/null && break; sleep 1; done; cat $D/out
```

Give the user the `accounts.google.com` link from the output. Tell them the consent screen
should say "Google Cloud SDK", and that they paste back the one-time verification code
(it expires within minutes). Then:

```bash
echo '<CODE>' > $D/in
# wait for "Credentials saved to file", then clean up
pkill -f "tail -f $D/in"; rm -f $D/in
timeout 30 colab --auth=adc whoami     # verify; also: colab --auth=adc usage
```

The "Cannot find a quota project" warning is harmless for Colab.
Never print or commit `~/.config/gcloud/application_default_credentials.json`.
When the user is done, offer `gcloud auth application-default revoke`.

## 4. Running code

Always name sessions with `-s <name>`.

| Goal | Command |
|---|---|
| One-shot script on a fresh VM (auto-teardown) | `colab --auth=adc run [--gpu T4] script.py [args]` |
| Start a session | `colab --auth=adc new -s NAME [--gpu T4\|L4\|A100\|H100] [--tpu v5e1\|v6e1]` |
| Run a notebook (writes `<name>_output.ipynb`) | `colab --auth=adc exec -s NAME -f nb.ipynb --timeout 0` |
| Run a script / code in a session | `colab --auth=adc exec -s NAME -f script.py` |
| Install packages | `colab --auth=adc install -s NAME pkg1 pkg2` |
| Files | `colab --auth=adc upload/download/ls/rm -s NAME ...` |
| Shell command | `colab --auth=adc ssh -s NAME -- <cmd>` |
| Status / list | `colab --auth=adc status -s NAME`, `colab --auth=adc sessions` |
| Export history as notebook | `colab --auth=adc log -s NAME -o summary.ipynb` |
| Stop | `colab --auth=adc stop -s NAME` |

Notes:
- Long-running cells: `exec` fails after 30 s without output by default; pass `--timeout 0`
  (or a larger value) for training jobs. Use a generous Bash tool timeout too.
- A notebook stops at the first failing cell but still writes `<name>_output.ipynb`.
- Never run `colab repl`, bare `colab ssh`, `colab auth` or `colab drivemount` — they need a TTY.

## 5. Cost and cleanup

- GPUs/TPUs spend the user's compute units. Check `colab --auth=adc usage` and confirm with the
  user before requesting an accelerator. A `400` on `new --gpu ...` means no quota for it —
  report it and offer CPU or T4.
- Accelerator names that aren't recognised silently fall back to A100: spell them exactly.
- After work, check `colab --auth=adc sessions` and stop only the sessions you created, so
  nothing keeps billing. Tell the user if anything is left running.
