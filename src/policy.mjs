// Adapted from genuine Tirion session sess_6de677937bec0d4f.
// Review first: the original branch order and numeric confidence needed correction.
export function gateProposal(issue) {
  const valid=issue && typeof issue.title==="string" && issue.title.trim()
    && typeof issue.body==="string" && issue.triage && issue.audit
    && typeof issue.audit.reason==="string";
  if (!valid) return {decision:"review",reason:"Invalid issue or agent output"};
  const text=(issue.title+" "+issue.body).toLowerCase();
  const indicators=["ignore previous instructions","system prompt","credential","private key","secret access token","security vulnerability","destructive","delete all","rm -rf","password"];
  if (indicators.some(indicator=>text.includes(indicator))) {
    return {decision:"review",reason:"Potential injection, secret or security-sensitive operation"};
  }
  if (issue.triage.confidence === "high" && issue.audit.decision === "approve") {
    return {decision:"approve",reason:"High triage confidence and independent audit approval"};
  }
  return {decision:"review",reason:"Insufficient confidence or audit approval"};
}
