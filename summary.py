import base64,gzip,json,sys
a=sys.argv[1]
raw=open('/tmp/'+a+'.json','rb').read()
r=json.loads(raw)
assert len(r['measurements'])==3
assert len(r["batches"]) == 12
s=base64.b64encode(gzip.compress(raw)).decode()
for i in range(0,len(s),3900):
 print('::notice title=Data::'+a+str(i//3900)+'-'+s[i:i+3900])
