import json,sys,statistics as st
a=sys.argv[1]
r=json.load(open('/tmp/'+a+'.json'))
def snap(x):
 return [round(x['js']/1048576,1),round(x['lastRss']/1048576),x['alive'],*x['counts'].values(),x.get('geometries'),x.get('textures'),x['gl']['lost'],x['gl']['buffers']-x['gl']['deleted'],x['pending'],x['scenes'],round(x['elapsed'])]
s={str(x['i'])+x['stage']:snap(x) for x in r['rows']}
print('::notice title=Result::'+json.dumps([a,r['agent'],round(r['rss']/1048576),{k:[round(st.median(v),2),round(max(v),2)] for k,v in r['frames'].items()},{k:v[:16] for k,v in r['pixels'].items()},s],separators=(',',':')))
