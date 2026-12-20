# Authentic Tirion build notes

Date: 21 Dec 2026 (MYT; logs use UTC).

- Tool: Tirion 0.5.0.983+a793bae22837; local model Qwen3-4B Q4_K_M via llama.cpp; Omega 1.8.3.
- Session sess_12c2e43bd34fcbd9 (Build): genuine run, incomplete due to context overflow (16,384 smaller than 16,661 required by final request).
- Session sess_973b7d92b6c89edc (Build): attempted larger 32,768 context; model server terminated, connection refused. No successful build claimed.
- Session sess_6de677937bec0d4f (Ask): genuine targeted source generation, completed at 2026-12-20T23:44:44Z. CLI reported 6m11s, 7,750 input and 315 output tokens, reported inference cost $0.00, no tool calls. Original output included in tirion-policy-original.txt. Prompt requested a review-first deterministic policy with compact output and no dependencies.
- Original response incorrectly treated confidence as numeric and evaluated approval before security risks. ChatGPT engineering assistance corrected these and added unit tests. The resulting gateProposal in src/policy.mjs is integrated into the main runtime. This is a genuinely mixed-tool build, not a claim that all code was written by Tirion.
- No six-hour run or live model success is inferred from these build records.
