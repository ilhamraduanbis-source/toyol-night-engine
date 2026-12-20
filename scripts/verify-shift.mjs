import { readFile } from "node:fs/promises";
import {join} from "node:path";
const root="downloaded-evidence";
async function logs(name) {
  if(!["opening","bridge","closing","recovery"].includes(name))throw new Error("Unknown worker");
  return (await readFile(join(root,name,"night-shift.jsonl"),"utf8")).trim().split("\n").map(x=>JSON.parse(x));
}
const windows=[];
for(const name of ["opening","bridge","closing"]){
  const rows=await logs(name);
  const start=rows.find(x=>x.event==="process_start");
  const end=rows.find(x=>x.event==="process_end");
  const audits=rows.filter(x=>x.event==="audit_saved").length;
  if(!start||start.fixture||!end?.completedTarget||end.runId!==start.runId||end.elapsedSeconds<start.targetSeconds||audits<1)throw new Error(name+" lacks completed live run evidence");
  const a=Date.parse(start.at),b=Date.parse(end.at);
  if(!Number.isFinite(a)||!Number.isFinite(b)||b-a<start.targetSeconds*1000)throw new Error(name+" invalid wall clock");
  windows.push({name,a,b,audits});
}
windows.sort((a,b)=>a.a-b.a);
let end=windows[0].b;
for(const w of windows.slice(1)){
  if(w.a>end)throw new Error("Coverage gap between workers: "+(w.a-end)/1000+" seconds");
  end=Math.max(end,w.b);
}
const seconds=(end-windows[0].a)/1000;
if(seconds<21600)throw new Error("Less than six consecutive hours of overlapping coverage");
const r=await logs("recovery");
const killed=r.find(x=>x.event==="intentional_interrupt");
const saved=r.find(x=>x.event==="triage_saved");
const resumed=r.find(x=>x.event==="recovery");
const audited=r.find(x=>x.event==="audit_saved"&&x.id===saved?.id);
if(!saved||!killed||!resumed||!audited||!(saved.at<=killed.at&&killed.at<=resumed.at&&resumed.at<=audited.at))throw new Error("Recovery evidence missing");
console.log("## Verified distributed Night Shift evidence");
console.log("Consecutive coverage: "+seconds+" seconds across overlapping workers (not a single process).");
for(const w of windows)console.log("- "+w.name+": "+new Date(w.a).toISOString()+" to "+new Date(w.b).toISOString()+", "+w.audits+" audited issues.");
console.log("Independent SIGKILL recovery: "+saved.id+" audited after restart.");
