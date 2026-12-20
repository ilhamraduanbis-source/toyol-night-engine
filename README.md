# Toyol Night Engine

Night Shift Hackathon work in progress — a read-only overnight developer chore: triage public GitHub issues with two independent Omega agents, checkpoint every completed phase, recover after interruption, and generate an honest morning handover.

## Run locally at RM0

- Node.js 22.18 or newer.
- A locally hosted OpenAI-compatible inference endpoint. The current development model is Qwen3-4B Q4_K_M served by llama.cpp. The project does not bundle the model.
- Run `npm ci`, then `npm test`.
- Start the local model server (alias `qwen3-4b`, loopback port 9931). You may set `MODEL_URL` or `MODEL_NAME` environment variables; remote model endpoints are refused.
- `npm start -- --dir runs/overnight --source future-agi/omega --duration 21600 --poll 120` runs for at least six hours of actual wall-clock time unless interrupted.
- For a short fixture check use `npm start -- --dir runs/demo --source example/fixture --fixture fixtures/sample-issues.json --duration 30 --poll 120`. Fixtures are explicitly synthetic and are not evidence of production work.

## Safety and recovery

Only reads public issues; no tokens, code execution from issue text, GitHub modifications, email, or spending. Input is bounded and likely secrets redacted, agents have no tools, and model output is validated. A deterministic review-first guard adapted from the genuine Tirion policy module checks confidence and security indicators before approving. Reviews are proposals, not actual labels assigned. The log records failures; no simulated success. An atomic JSON state checkpoint persists completed triage, so restart skips that phase. A single-process lock prevents ordinary concurrent runs. Restart the same command and directory to resume.

For a real crash test, use the fixture option with `--crash-after-triage`; the process sends itself SIGKILL after saving a completed triage step. Re-run without that flag using the same directory. Check the real log for recovery and audit records. Keep this test separate from the six-hour unattended run.

## Evidence status

SonarQube Cloud is connected to the public project. The quality gate must be computed on real source commits, not inferred from zero lines of code. Unit tests are separate from live-agent runs. A six-hour run, actual crash recovery, and a final demo are still to be verified. Ordinary tests use controlled fixtures and cannot certify model reliability.

This project is being built during the hackathon using ChatGPT engineering assistance and actual Tirion sessions with a local model. The first Tirion full-build attempt had a context overflow; work was decomposed into smaller components. The second context size exhausted available memory. The third Tirion session (sess_6de677937bec0d4f) generated the review guard in Ask mode via the real local model. Its original response is saved in evidence/tirion-policy-original.txt; engineering review corrected its branch order, invalid-input handling, and confidence type. It was integrated and tested rather than taken on trust. See evidence/tirion-build-notes.md. No completed prize submission is claimed.

## Hosted endurance verification (RM0)

The ChatGPT shell terminated the first overnight process after a successful real
Omega smoke test. Public GitHub Actions standard runners are used for the hosted
endurance test, with independently useful issue triage on three public repositories.
GitHub limits each hosted job to six hours, so there are three overlapping worker
windows, never a claim of one six-hour PID. The bridge worker covers the transition
from opening to closing. The verifier fails if actual logged wall-clock windows
have a gap, fewer than six consecutive hours of coverage, a missing audited issue,
or a missing independent crash/restart drill. The real model is checksum-pinned;
no paid API, credentials, or private raw checkpoint artifacts are involved.
The organizer's acceptance of distributed continuous coverage is not guaranteed.
