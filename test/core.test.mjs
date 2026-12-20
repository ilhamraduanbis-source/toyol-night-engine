import test from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,readFile,rm,writeFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {readState,saveState,enqueue,processOne,nextIssue,logEvent} from "../src/state.mjs";
import {redact,normalizeIssue,fetchIssues,validateSource} from "../src/issues.mjs";
import {parseObject,validateTriage,validateAudit,makeAgents} from "../src/agents.mjs";
import {report} from "../src/report.mjs";
import {options} from "../src/main.mjs";

async function temp(t){
  const dir=await mkdtemp(join(tmpdir(),"night-engine-test-"));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  return dir;
}
const issue=normalizeIssue({number:123,title:"Error handling",body:"Expected a useful error."},"example/repo");
const proposal={label:"bug",confidence:"high",summary:"Error handling",nextStep:"Confirm reproducibility"};
const approved={decision:"approve",reason:"Proposal matches issue"};
test("queue deduplicates and checkpoint is persisted",async t=>{
  const dir=await temp(t),state=await readState(dir);
  assert.equal(enqueue(state,[issue,issue]),1);assert.equal(enqueue(state,[issue]),0);
  await saveState(dir,state);
  assert.deepEqual(await readState(dir),state);
});
test("durable triage checkpoint survives interrupted audit without repeating triage",async t=>{
  const dir=await temp(t),state=await readState(dir);enqueue(state,[issue]);
  let triageCalls=0,auditCalls=0;
  await processOne({dir,state,triage:async()=>{triageCalls++;return proposal;},audit:async()=>{auditCalls++;return approved;},afterCheckpoint:async()=>{throw new Error("synthetic interruption for unit test only");}});
  const restored=await readState(dir);
  assert.equal(restored.issues[0].stage,"triaged");
  await processOne({dir,state:restored,triage:async()=>{triageCalls++;return proposal;},audit:async()=>{auditCalls++;return approved;}});
  assert.equal(triageCalls,1);assert.equal(auditCalls,1);assert.equal((await readState(dir)).issues[0].stage,"reviewed");assert.equal((await readState(dir)).issues[0].gate.decision,"approve");
  const log=(await readFile(join(dir,"night-shift.jsonl"),"utf8")).trim().split("\n").map(JSON.parse);
  assert.equal(log.filter(x=>x.event==="triage_saved").length,1);
});
test("after repeated failed agent decisions, state is blocked not approved",async t=>{
  const dir=await temp(t),state=await readState(dir);enqueue(state,[issue]);
  const triage=async()=>{throw new Error("invalid model result");};
  for(let i=0;i<2;i++)await processOne({dir,state,triage,audit:async()=>approved});
  assert.equal(state.issues[0].stage,"blocked");assert.equal(nextIssue(state),undefined);
});
test("redaction and source validation",()=>{
  assert.equal(redact("prefix ghp_"+"X".repeat(32),100),"prefix [REDACTED]");
  assert.equal(redact("abc\0def",4),"abcd");
  assert.equal(normalizeIssue({number:3,pull_request:{}},"example/repo"),null);
  assert.equal(normalizeIssue({number:-1},"example/repo"),null);
  assert.throws(()=>validateSource("https://bad.example/path"));
  assert.throws(()=>validateSource("../x"));
});
test("fetch reads only issues and reports source errors",async()=>{
  const good=await fetchIssues("example/repo",async(url)=>{
    assert.ok(url.startsWith("https://api.github.com/search/issues?q=repo%3Aexample%2Frepo"));
    return {ok:true,json:async()=>({items:[{number:1,title:"Docs"},{number:2,pull_request:{}}]})};
  });
  assert.equal(good.length,1);
  await assert.rejects(fetchIssues("example/repo",async()=>({ok:false,status:403})),/403/);
  await assert.rejects(fetchIssues("example/repo",async()=>({ok:true,json:async()=>({})})),/not an array/);
});
test("model output validation is fail-closed",()=>{
  assert.deepEqual(validateTriage(parseObject(JSON.stringify(proposal))),proposal);
  assert.deepEqual(parseObject("```json\n"+JSON.stringify(proposal)+"\n```"),proposal);
  assert.deepEqual(validateAudit(parseObject(JSON.stringify(approved))),approved);
  assert.throws(()=>parseObject("not JSON"));
  assert.throws(()=>parseObject("[]"));
  assert.throws(()=>validateTriage({...proposal,label:"unknown"}));
  assert.throws(()=>validateTriage({...proposal,confidence:"certain"}));
  assert.throws(()=>validateAudit({...approved,reason:""}));
  assert.throws(()=>validateAudit({...approved,decision:"yes"}));
  assert.throws(()=>makeAgents({url:"https://remote.example/v1"}),/loopback/);
});
test("report labels observed outcomes without asserting actual gate or money",async t=>{
  const state=await readState(await temp(t));
  enqueue(state,[issue]);state.issues[0].stage="reviewed";state.issues[0].triage=proposal;state.issues[0].audit=approved;state.issues[0].gate={decision:"approve",reason:"High confidence and approval"};
  const out=report(state,{elapsedSeconds:30});
  assert.match(out,/Approved proposals: 1/);assert.match(out,/runtime \(s\): 30/);assert.match(out,/refer to actual project dashboard/);
});
test("CLI configuration validates flags and source",()=>{
  assert.equal(options([]).duration,21600);
  assert.equal(options(["--duration","8","--poll","2","--crash-after-triage"]).crash,true);
  assert.throws(()=>options(["--duration","0"]));assert.throws(()=>options(["--unknown"]));assert.throws(()=>options(["--source","https://x"]));
});
test("malformed persisted state is rejected rather than silently replaced",async t=>{
  const dir=await temp(t);
  await writeFile(join(dir,"state.json"),'{"version":9,"issues":[]}');
  await assert.rejects(readState(dir),/Unsupported state/);
});
test("log event is timestamped",async t=>{
  const dir=await temp(t);
  await logEvent(dir,"heart",{elapsed:2});
  const event=JSON.parse(await readFile(join(dir,"night-shift.jsonl"),"utf8"));
  assert.equal(event.event,"heart");assert.equal(event.elapsed,2);assert.ok(Number.isFinite(Date.parse(event.at)));
});
