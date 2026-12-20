import {mkdir,readFile,writeFile,open,rm} from "node:fs/promises";
import {join,resolve} from "node:path";
import {performance} from "node:perf_hooks";
import {setTimeout as sleep} from "node:timers/promises";
import {readState,saveState,logEvent,enqueue,processOne} from "./state.mjs";
import {fetchIssues,normalizeIssue,validateSource} from "./issues.mjs";
import {makeAgents} from "./agents.mjs";
import {report} from "./report.mjs";

export function options(args) {
  const result={dir:"runs/overnight",duration:21600,poll:120,source:process.env.SOURCE_REPO??"future-agi/omega",fixture:null,crash:false};
  for(let i=0;i<args.length;i++) {
    const flag=args[i];
    if(flag==="--crash-after-triage"){result.crash=true;continue;}
    if(!["--dir","--duration","--poll","--source","--fixture"].includes(flag)||i+1===args.length) throw new Error("Unknown or incomplete option "+flag);
    const value=args[++i];
    result[flag.slice(2)]=["--duration","--poll"].includes(flag)?Number(value):value;
  }
  if(!Number.isSafeInteger(result.duration)||result.duration<1||!Number.isSafeInteger(result.poll)||result.poll<1) throw new Error("Duration and poll must be positive integers");
  validateSource(result.source);
  return result;
}
export async function run(opts) {
  const dir=resolve(opts.dir);
  await mkdir(dir,{recursive:true});
  // A stale lock may be removed only after checking that its PID is no longer alive.
  const lockPath=join(dir,"process.lock");
  let lock;
  try { lock=await open(lockPath,"wx",0o600); }
  catch(error) {
    if(error.code!=="EEXIST")throw error;
    const prior=Number(await readFile(lockPath,"utf8"));
    if(!Number.isInteger(prior)||prior<1)throw new Error("Invalid lock; inspect manually");
    let running=true;
    try{process.kill(prior,0);}catch(e){if(e.code==="ESRCH")running=false;else throw e;}
    if(running)throw new Error("Another process owns this run");
    await rm(lockPath);
    lock=await open(lockPath,"wx",0o600);
  }
  await lock.writeFile(String(process.pid));await lock.close();
  const started=performance.now();
  const stop=new AbortController();
  const onSignal=()=>stop.abort();
  process.on("SIGINT",onSignal);process.on("SIGTERM",onSignal);
  try{
    const state=await readState(dir);
    if(state.issues.some(i=>i.stage==="triaged")){state.recoveries++;await logEvent(dir,"recovery",{runId:state.runId});}
    await saveState(dir,state);
    await logEvent(dir,"process_start",{runId:state.runId,pid:process.pid,targetSeconds:opts.duration,fixture:Boolean(opts.fixture)});
    const agents=makeAgents({url:process.env.MODEL_URL,model:process.env.MODEL_NAME});
    let lastFetch=-Infinity;
    while((performance.now()-started)/1000<opts.duration) {
      if(stop.signal.aborted) break;
      const now=performance.now();
      if(now-lastFetch>=opts.poll*1000){
        lastFetch=now;
        try {
          const issues=opts.fixture ? JSON.parse(await readFile(opts.fixture,"utf8")).map(i=>normalizeIssue(i,opts.source)).filter(Boolean):await fetchIssues(opts.source);
          const added=enqueue(state,issues);
          await saveState(dir,state);
          await logEvent(dir,"source_poll",{source:opts.source,added,observed:issues.length,fixture:Boolean(opts.fixture)});
        }catch(error){await logEvent(dir,"source_error",{error:String(error.message).slice(0,180)});}
      }
      const didWork=await processOne({dir,state,...agents,afterCheckpoint:async()=>{
        if(opts.crash){
          await logEvent(dir,"intentional_interrupt",{method:"SIGKILL",purpose:"recovery verification"});
          process.kill(process.pid,"SIGKILL");
        }
      }});
      const elapsedSeconds=(performance.now()-started)/1000;
      await logEvent(dir,"heartbeat",{elapsedSeconds:Math.floor(elapsedSeconds),processed:state.issues.filter(i=>i.stage==="reviewed").length});
      await writeFile(join(dir,"morning-report.md"),report(state,{elapsedSeconds}),"utf8");
      if(!didWork && !stop.signal.aborted)await sleep(Math.min(30000,Math.max(1,opts.duration*1000-(performance.now()-started))));
    }
    const elapsedSeconds=(performance.now()-started)/1000;
    await logEvent(dir,"process_end",{elapsedSeconds:Math.floor(elapsedSeconds),completedTarget:!stop.signal.aborted&&elapsedSeconds>=opts.duration,runId:state.runId});
    await writeFile(join(dir,"morning-report.md"),report(state,{elapsedSeconds}),"utf8");
  } finally {
    process.off("SIGINT",onSignal);process.off("SIGTERM",onSignal);
    await rm(lockPath,{force:true});
  }
}
if(process.argv[1] && resolve(process.argv[1])===resolve(new URL(import.meta.url).pathname)) {
  run(options(process.argv.slice(2))).catch(error=>{console.error(error.message);process.exitCode=1;});
}
