#!/usr/bin/env bash
set -euo pipefail
: "${SOURCE_REPO:?}" "${DURATION_SECONDS:?}" "${RUN_NAME:?}"
TOOLS="${RUNNER_TEMP:?}/toyol-night"
mkdir -p "$TOOLS" "runs/$RUN_NAME" "evidence-output/$RUN_NAME"
curl --proto "=https" --proto-redir "=https" --fail --location --retry 3 --max-time 300   https://github.com/ggml-org/llama.cpp/releases/download/b13559/llama-b13559-bin-ubuntu-x64.tar.gz   -o "$TOOLS/llama.tar.gz"
echo "d631ae492143ce7c059d2625c33a729a91aa22a75b2c14392dee2ccea6b79ecb  $TOOLS/llama.tar.gz" | sha256sum -c -
tar -xzf "$TOOLS/llama.tar.gz" -C "$TOOLS"
curl --proto "=https" --proto-redir "=https" --fail --location --retry 3 --max-time 900   https://huggingface.co/Qwen/Qwen3-4B-GGUF/resolve/main/Qwen3-4B-Q4_K_M.gguf   -o "$TOOLS/model.gguf"
echo "7485fe6f11af29433bc51cab58009521f205840f5b4ae3a32fa7f92e8534fdf5  $TOOLS/model.gguf" | sha256sum -c -
"$TOOLS/llama-b13559/llama-server" -m "$TOOLS/model.gguf" --alias qwen3-4b   --host 127.0.0.1 --port 9931 -c 4096 -np 1 -t 4 -n 256 --jinja   --reasoning-budget 0 --reasoning-format deepseek --no-warmup   > "$TOOLS/llama.log" 2>&1 &
SERVER_PID=$!
cleanup() {
  kill "$SERVER_PID" 2>/dev/null || true
  for file in night-shift.jsonl morning-report.md; do
    if [[ -f "runs/$RUN_NAME/$file" ]]; then cp "runs/$RUN_NAME/$file" "evidence-output/$RUN_NAME/$file"; fi
    if [[ -f "runs/recovery/$file" ]]; then mkdir -p evidence-output/recovery; cp "runs/recovery/$file" "evidence-output/recovery/$file"; fi
  done
}
trap cleanup EXIT
for ((i=0;i<180;i++)); do
  if curl -fsS http://127.0.0.1:9931/health >/dev/null 2>&1; then break; fi
  if ! kill -0 "$SERVER_PID" 2>/dev/null; then tail -20 "$TOOLS/llama.log"; exit 1; fi
  sleep 2
done
curl -fsS http://127.0.0.1:9931/v1/models >/dev/null
export MODEL_URL=http://127.0.0.1:9931/v1 MODEL_NAME=qwen3-4b
# Print real log records as they are appended; artifacts retain the same records.
touch "runs/$RUN_NAME/night-shift.jsonl"
tail -n +1 -F "runs/$RUN_NAME/night-shift.jsonl" &
TAIL_PID=$!
node src/main.mjs --dir "runs/$RUN_NAME" --source "$SOURCE_REPO" --duration "$DURATION_SECONDS" --poll 120
kill "$TAIL_PID" 2>/dev/null || true
# Independent crash drill, never counted as coverage of the unattended shift.
if [[ "${RUN_RECOVERY:-false}" == true ]]; then
  set +e
  node src/main.mjs --dir runs/recovery --source nodejs/node --duration 600 --poll 120 --crash-after-triage
  STATUS=$?
  set -e
  if [[ "$STATUS" != 137 ]]; then echo "Recovery drill did not produce the expected SIGKILL"; exit 1; fi
  node src/main.mjs --dir runs/recovery --source nodejs/node --duration 1 --poll 120
  cat runs/recovery/night-shift.jsonl
fi
