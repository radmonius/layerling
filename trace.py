def trace(arm,loader,relief,browser,page):
 patch(browser,'["--headless",','["--headless","--remote-debugging-pipe",')
 patch(browser,'{ env: { ...process.env, HOME: profile } });',r'''{ stdio:["ignore","pipe","pipe","pipe","pipe"], env: { ...process.env, HOME: profile } });
let partial="", trace=[], complete;
const traced = new Promise(r=>complete=r);
browser.stdio[4].on("data",buf=>{
  const messages=(partial+buf.toString()).split("\0"); partial=messages.pop();
  for (const m of messages) {
    const msg=JSON.parse(m);
    if(msg.error)console.error(msg.error);
    if(msg.method==="Tracing.tracingComplete") complete();
    if(msg.method==="Tracing.dataCollected")for(const e of msg.params.value){
      if(e.name.startsWith("c4-") || ["MinorGC","MajorGC"].includes(e.name)) trace.push([e.name,e.pid,e.ts,e.dur??0,e.args?.usedHeapSizeBefore,e.args?.usedHeapSizeAfter]);
    }
  }
});
const command=(id,method,params={})=>browser.stdio[3].write(JSON.stringify({id,method,params})+"\0");
command(1,"Tracing.start",{categories:"blink.user_timing,devtools.timeline,v8",transferMode:"ReportEvents"});''')
 patch(browser,'console.log(JSON.stringify({ sha:', '''command(2,"Tracing.end"); await Promise.race([traced,new Promise(r=>setTimeout(r,3000).unref())]); result.trace=trace;
  console.log(JSON.stringify({ sha:''')
 patch(relief,'let scheduled = false;', '''globalThis.queueStatus=()=>[waiting.length,waiting.reduce((n,x)=>n+(x.positions?.length??0)*8,0)];
let scheduled = false;''')
 patch(page,'const opens = [];','''const opens = [], log=[];
  let pending=0, pendingBytes=0;
  globalThis.observe=(tag,sz=0)=>{
    if(tag==='startHash'){pending++;pendingBytes+=sz}
    if(tag==='endHash'){pending--;pendingBytes-=sz}
    log.push([tag,performance.now(),heap(),...globalThis.queueStatus(),pending,pendingBytes,sz]);performance.mark("c4-"+tag);
  };
  globalThis.hashed=async (f,bytes)=>{globalThis.observe('startHash',bytes.byteLength);try{return await f(bytes)}finally{globalThis.observe('endHash',bytes.byteLength)}};''')
 patch(page,'project = undefined;', '''project = undefined;
    globalThis.observe('release');'''+('''globalThis.clearQ();globalThis.observe("clear");''' if arm=='C' else ''))
 if arm=='C':patch(relief,'let scheduled = false;', 'globalThis.clearQ=()=>waiting.length=0; let scheduled = false;')
 patch(page,'host.reopenMark = stage => {','''host.reopenMark = stage => { if(stage!=="timer")globalThis.observe(stage);''')
 patch(page,'await fetch("/opened");', 'globalThis.observe("settled"); await fetch("/opened");')
 patch(page,'const retained = heap();','globalThis.observe("drainedGC"); const retained = heap();')
 patch(page,'return { sha256, opens,','return { log, sha256, opens,')
 patch(loader,'      files = await unzipAsync(bytes);','globalThis.observe("unzip",bytes.byteLength); files = await unzipAsync(bytes);globalThis.observe("inflated",Object.values(files).reduce((n,b)=>n+b.byteLength,0));')
 if arm in ['S','T']:patch(loader,'await sha256Hex(checkedAssets[i].bytes)','await globalThis.hashed(sha256Hex,checkedAssets[i].bytes)')
 elif arm=='M':patch(loader,'const hash = await sha256Hex(bytes);','const hash = await globalThis.hashed(sha256Hex,bytes);')
 else:patch(loader,'checkedAssets.map(({ bytes }) => sha256Hex(bytes))','checkedAssets.map(({ bytes }) => globalThis.hashed(sha256Hex,bytes))')
 patch(loader,'delete files[meshRecord.path];','delete files[meshRecord.path];globalThis.observe("drop",Object.keys(files).length);')
