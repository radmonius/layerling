import json, subprocess as sp, os, sys
from pathlib import Path
base='6e00b8d3f1a06e31e4de8a9fc85fe1ddfe91e92d'
sync='3eb05d0679bf6e09485a3c2a88490828dd96972a'
sha='a7e11b197a0c36fa30202aadfbd73902f8d3993da85e2f9c400fef468c85471f'
def git(*args):return sp.check_output(['git',*args])
def patch(path,key,val):
 p=Path(path);s=p.read_text();assert s.count(key)==1,key;p.write_text(s.replace(key,val))
def run(arm):
 rev=base if arm=='M' else sync
 git('switch','-q','--detach',rev)
 browser='tests/perf/reopenBrowser.mjs'
 page='tests/perf/reopenPage.ts'
 loader='apps/web/src/lib/lylProject.ts'
 relief='apps/web/src/lib/historyMeshRelief.ts'
 try:
  Path(browser).write_bytes(git('show',sync+':'+browser))
  if arm in ['S','T']:
   patch(loader,'const assetHashes = checkedAssets.length > 0 ? await Promise.all(checkedAssets.map(({ bytes }) => sha256Hex(bytes))) : [];', '''const assetHashes: string[] = [];
  let cursor = 0;
  async function digestNext() {
    while (cursor < checkedAssets.length) {
      const i = cursor++;
      assetHashes[i] = await sha256Hex(checkedAssets[i].bytes);
    }
  }
  await Promise.all(Array.from({length: Math.min(CAP, checkedAssets.length)}, digestNext));'''.replace('CAP','1' if arm=='S' else '2'))
  if arm=="C":
   patch(relief,"let scheduled = false;", "globalThis.clearQ=()=>waiting.length=0; let scheduled = false;")
   patch(page,"    project = undefined;", "    project = undefined; if(n>0)globalThis.clearQ();")
  data=json.loads(sp.check_output(['node',browser,'/tmp/layerling-2b1']))
  assert data['sha']==rev and data['sha256']==sha and len(data['opens'])==3 and [len(x) for x in data['navigation']]==[20]*4
  data['arm']=arm
  with open(os.environ['OUTPUT'],'a') as f:print(json.dumps(data),file=f)
  a=data['opens'];nav=data['navigation']
  row=[arm,*[round(o['peak']/2**20,2) for o in a],round(data['rss']/2**20,2),round(data['retained']/2**20,2),*[round(o['load'],1) for o in a],round(sum(nav[0]),1),round(max(map(max,nav)),1),data['agent'].split('Chrome/')[1].split()[0]]
  print('::notice title=Chromium::C4'+json.dumps(row),flush=True)
 finally:git('restore','--',browser,page,loader,relief)
for arm in ''.join(sys.argv[1:] or ['MPTS','PSMT','TMSP','STPM','MSTP']):run(arm)
