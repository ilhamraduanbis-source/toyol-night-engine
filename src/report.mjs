export function report(state, meta={}) {
  const reviewed=state.issues.filter(x=>x.stage==="reviewed");
  const approved=reviewed.filter(x=>x.gate?.decision==="approve");
  const review=reviewed.filter(x=>x.gate?.decision!=="approve");
  const pending=state.issues.filter(x=>x.stage==="queued" || x.stage==="triaged");
  const blocked=state.issues.filter(x=>x.stage==="blocked");
  const lines=["# Morning handover","", "Run: "+state.runId, "Started: "+state.createdAt, "Report time: "+new Date().toISOString(), "Current uninterrupted process runtime (s): "+Math.floor(meta.elapsedSeconds??0),"","## Outcomes","", "- Approved proposals: "+approved.length,"- Human review: "+review.length,"- Blocked: "+blocked.length,"- Pending: "+pending.length,"- Recovery attempts: "+state.recoveries,"","No GitHub issues were changed; proposals only.","SonarQube gate: refer to actual project dashboard.", "", "## Reviewed issues", ""];
  for(const x of reviewed) lines.push("- ["+x.id+"]("+x.url+") — "+x.triage.label+" / "+(x.gate?.decision??"review")+": "+(x.gate?.reason??"No deterministic gate recorded")+"; Auditor: "+x.audit.reason.replace(/\r?\n/g," "));
  for(const x of blocked) lines.push("- BLOCKED "+x.id+": "+(x.lastError??"unknown"));
  return lines.join("\n")+"\n";
}
