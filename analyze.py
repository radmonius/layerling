import json,statistics as st
for line in open('traces'):
 r=json.loads(line)
 print(r['arm'],'traces',len(r['trace']))
 events=sorted(r['trace'],key=lambda e:e[2])
 log=r['log']; releases=[i for i,t in enumerate(log) if t[0]=='release'];settled=next(i for i,t in enumerate(log) if t[0]=='settled')
 for first,last in zip(releases,releases[1:]+[settled]):
  seg=log[first:last]
  def at(k):return next(t for t in seg if t[0]==k)
  def mb(b):return round(b/2**20,1)
  print('queue',*[at(k)[3] for k in ['release','inflated','history','loaded','display']], 'raw',mb(at('release')[4]), 'hash',max(t[5] for t in seg),mb(max(t[6] for t in seg)), round(max(t[1] for t in seg if t[0]=='endHash')-at('startHash')[1]), 'expanded',mb(at('inflated')[7]),'drops',sum(t[0]=='drop' for t in seg),'peaks',*[mb(at(k)[2]) for k in ['inflated','startHash','decode','history','display']])
 print('settled/drained',log[settled][3:5],log[-1][3:5])
 starts=[e for e in events if e[0]=='c4-release']
 if not starts:print(str(events[:2]));continue
 pid=starts[0][1]
 stop=next(e for e in events if e[0]=='c4-settled')
 gc=[e for e in events if e[1]==pid and e[0].endswith('GC') and starts[0][2]<=e[2]<stop[2]]
 print('GC',[(k,sum(e[0]==k for e in gc),round(sum(e[3] for e in gc if e[0]==k)/1000,1)) for k in ('MajorGC','MinorGC')])
 print('majorGC after',[(next(t[0] for t in reversed(events) if t[2]<e[2] and t[0].startswith('c4-')), round(e[3]/1000,1)) for e in gc if e[0]=='MajorGC'][:15])
