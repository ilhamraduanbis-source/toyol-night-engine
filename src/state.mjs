import { open, readFile, rename, mkdir, appendFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID, createHash } from "node:crypto";
import { gateProposal } from "./policy.mjs";

export function digest(value) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}
export async function atomicWrite(path, value) {
  const temporary = path + "." + randomUUID() + ".tmp";
  const handle = await open(temporary, "wx", 0o600);
  try { await handle.writeFile(JSON.stringify(value, null, 2) + "\n"); await handle.sync(); }
  finally { await handle.close(); }
  try { await rename(temporary, path); }
  finally { await rm(temporary, {force:true}); }
}
export async function readState(dir) {
  try {
    const value = JSON.parse(await readFile(join(dir,"state.json"),"utf8"));
    if (value.version !== 1 || !Array.isArray(value.issues)) throw new Error("Unsupported state format");
    return value;
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return {version:1, runId:randomUUID(), createdAt:new Date().toISOString(), issues:[], recoveries:0};
  }
}
export async function saveState(dir,state) {
  await mkdir(dir,{recursive:true});
  await atomicWrite(join(dir,"state.json"),state);
}
export async function logEvent(dir, event, data = {}) {
  await mkdir(dir,{recursive:true});
  await appendFile(join(dir,"night-shift.jsonl"),JSON.stringify({at:new Date().toISOString(),event,...data})+"\n","utf8");
}
export function enqueue(state, issues) {
  const keys = new Set(state.issues.map(item => item.id));
  let added = 0;
  for (const issue of issues) {
    if (keys.has(issue.id)) continue;
    keys.add(issue.id);
    state.issues.push({...issue,stage:"queued",failures:0});
    added++;
  }
  return added;
}
export function nextIssue(state) {
  return state.issues.find(i=>i.stage==="triaged" || i.stage==="queued");
}
export async function processOne({dir,state,triage,audit,afterCheckpoint=async()=>{}}) {
  const issue = nextIssue(state);
  if (!issue) return false;
  try {
    if (issue.stage === "queued") {
      issue.triage = await triage(issue);
      issue.stage = "triaged";
      issue.triagedAt = new Date().toISOString();
      await saveState(dir,state);
      await logEvent(dir,"triage_saved",{id:issue.id,hash:digest(issue.triage)});
      await afterCheckpoint(issue);
    }
    issue.audit = await audit(issue);
    issue.gate = gateProposal(issue);
    issue.stage = "reviewed";
    issue.reviewedAt = new Date().toISOString();
    await saveState(dir,state);
    await logEvent(dir,"audit_saved",{id:issue.id,hash:digest(issue.audit),decision:issue.gate.decision});
  } catch (error) {
    issue.failures++;
    issue.lastError = String(error.message).slice(0,180);
    if (issue.failures >= 2) issue.stage = "blocked";
    await saveState(dir,state);
    await logEvent(dir,"agent_error",{id:issue.id,stage:issue.stage,error:issue.lastError});
  }
  return true;
}
