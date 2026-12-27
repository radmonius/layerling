import subprocess,json,pathlib
A='9f1867b12712eb8394e8f193f552926c5d0c63e3'
B='2b5be2c20236967675734438cee39d4f205ac27a'
page=pathlib.Path('tests/perf/reopenPage.ts')
driver=pathlib.Path('tests/perf/reopenBrowser.mjs')
def patch(file,a,b):
 s=file.read_text()
 assert a in s,a
 file.write_text(s.replace(a,b,1))
patch(page,'host.reopenMark = stage => {','''const timing={};
    host.reopenMark = stage => {
      if(stage!=="timer") timing[stage]=performance.now()-start;''')
patch(page,'const start = performance.now();','performance.mark("open"+n); const start = performance.now();')
patch(page,'host.reopenMark("loaded");','performance.mark("done"+n); host.reopenMark("loaded");')
patch(page,'opens.push({ load,','opens.push({ timing, load,')
page.write_text(page.read_text().split('  packRelievedHistoryMeshesNow();')[0]+'''  return {sha256, opens, agent:navigator.userAgent};
}
''')
patch(driver,'...(stepWorker ? ["--remote-debugging-pipe"] : []),','"--remote-debugging-pipe",')
patch(driver,'stdio: stepWorker ? ["ignore", "ignore", "pipe", "pipe", "pipe"] : "pipe"','stdio:["ignore","ignore","pipe","pipe","pipe"]')
patch(driver,'let log = "";',r'''let log = "", partial="", trace=[], complete;
const traced = new Promise(r=>complete=r);
browser.stdio[4].setEncoding("utf8");
browser.stdio[4].on("data",buf=>{
 const messages=(partial+buf).split("\0"); partial=messages.pop();
 for(const m of messages){
   const msg=JSON.parse(m);
   if(msg.error)console.error(msg.error);
   if(msg.method==="Tracing.tracingComplete") complete();
   if(msg.method==="Tracing.dataCollected") for(const e of msg.params.value){
    if(/^(open[012]|done[012]|MinorGC|MajorGC|RunTask)$/.test(e.name))
      trace.push([e.name,e.pid,e.tid,e.ts,e.dur??0,e.tdur??0]);
   }
 }
});
const command=(id,method,params={})=>browser.stdio[3].write(JSON.stringify({id,method,params})+"\0");
command(1,"Tracing.start",{categories:"-*,blink.user_timing,devtools.timeline,v8,disabled-by-default-devtools.timeline",transferMode:"ReportEvents"});''')
patch(driver,'console.log(JSON.stringify({ sha:', '''command(2,"Tracing.end");
  await Promise.race([traced,new Promise(r=>setTimeout(r,5000).unref())]);
  result.trace=trace;
  console.log(JSON.stringify({ sha:''')
for i,arm in enumerate('ABBAABBAAB'):
 sha=A if arm=='A' else B
 subprocess.run(['git','switch','--detach',sha],check=True)
 x=json.loads(subprocess.check_output(['node',str(driver),'/tmp/layerling-2b1']))
 assert x['sha']==sha and len(x['opens'])==3
 with open('/tmp/pr13.jsonl','a') as f:f.write(json.dumps(x)+'\n')
 out=[]
 for j,o in enumerate(x['opens']):
  t=o['timing']
  row=[o['load'],t['expanded'],t['hash']-t['expanded'],t['decode']-t['hash'],o['load']-t['decode']]
  z=x['trace']
  start=next((r for r in z if r[0]=='open'+str(j)),None)
  end=next((r for r in z if r[0]=='done'+str(j)),None)
  if start and end:
   events=[r for r in z if r[1:3]==start[1:3] and r[3]<end[3] and r[3]+r[4]>start[3]]
   for kind in ['MajorGC','MinorGC','RunTask']:
    ev=[r for r in events if r[0]==kind]
    row += [len(ev),sum(min(end[3],r[3]+r[4])-max(start[3],r[3]) for r in ev)/1000]
   row.append(sum(r[5] for r in events if r[0]=='RunTask')/1000)
  out.append([round(v,1) for v in row])
 print('::notice title=Profile::'+json.dumps([arm+str(i//2+1),x['agent'].split('Chrome/')[1].split()[0],out]),flush=True)
