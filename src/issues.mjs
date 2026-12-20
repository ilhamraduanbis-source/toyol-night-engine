const secretPatterns = [
  /\bgh[pousr]_[A-Za-z0-9_]{20,}\b/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g,
  /\bsk-[A-Za-z0-9_-]{16,}\b/g,
  /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g
];
export function redact(text,limit) {
  let clean = String(text ?? "");
  for (const pattern of secretPatterns) clean=clean.replace(pattern,"[REDACTED]");
  return clean.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,"").slice(0,limit);
}
export function normalizeIssue(raw, source) {
  if (!raw || !Number.isSafeInteger(raw.number) || raw.number < 1 || raw.pull_request) return null;
  return {
    id:source+"#"+raw.number,
    url:"https://github.com/"+source+"/issues/"+raw.number,
    source,
    title:redact(raw.title,240),
    body:redact(raw.body,1100),
    sourceUpdatedAt:typeof raw.updated_at==="string" ? raw.updated_at : null
  };
}
export function validateSource(source) {
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(source) || source.includes("..")) throw new Error("Invalid source repository");
  return source;
}
export async function fetchIssues(source, fetcher=fetch) {
  validateSource(source);
  const query=encodeURIComponent("repo:"+source+" is:issue is:open");
  const url="https://api.github.com/search/issues?q="+query+"&sort=updated&order=desc&per_page=25";
  const response=await fetcher(url,{headers:{"Accept":"application/vnd.github+json","User-Agent":"ToyolNightEngine/0.1 public-issue-reader"},signal:AbortSignal.timeout(25000)});
  if (!response.ok) throw new Error("GitHub read returned HTTP "+response.status);
  const result=await response.json();
  const results=result.items;
  if (!Array.isArray(results)) throw new Error("Issue response is not an array");
  return results.map(i=>normalizeIssue(i,source)).filter(Boolean);
}
