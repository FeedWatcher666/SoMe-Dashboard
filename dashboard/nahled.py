# Lokální náhled dashboardu se skutečnými daty, bez claude.ai: python3 nahled.py <složka s daty> <výstup.html>
# Stránka běží na jednoduché náhradě rozhraní dash. Výstup obsahuje data, proto nepatří do gitu.
import json,os,sys
data,out=sys.argv[1],sys.argv[2]
here=os.path.dirname(os.path.abspath(__file__))
sets={k:json.load(open(f'{data}/{k}.json',encoding='utf-8')) for k in ['content','accounts','sources','runs','tagy','trendwatcher','nahledy'] if os.path.exists(f'{data}/{k}.json')}
# Stejně jako runtime: řádky mají všechny sloupce a vnořené hodnoty přicházejí jako JSON text
def cells(rows):
    cols=list(dict.fromkeys(k for r in rows for k in r))
    return [{k:(json.dumps(r[k],ensure_ascii=False,separators=(',',':')) if isinstance(r.get(k),(list,dict)) else r.get(k)) for k in cols} for r in rows]
sets={k:cells(v) for k,v in sets.items()}
shim='''<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Rádia na sítích: lokální náhled</title><body style="margin:0;background:#0b1220"><script>
var PARAMS={},CB=null,DATA=%s;
try{PARAMS=JSON.parse(decodeURIComponent(location.hash.slice(1))||'{}')}catch(e){}
var dash={data:function(id){return{status:'ok',data:DATA[id]||[]}},params:function(){return PARAMS},
setParams:function(p){Object.assign(PARAMS,p);history.replaceState(null,'','#'+encodeURIComponent(JSON.stringify(PARAMS)));CB&&CB()},
resetParams:function(){PARAMS={};CB&&CB()},setLink:function(){},draw:function(){},calc:function(){},loader:function(){},refresh:function(){},colors:[],
onData:function(f){CB=f;f()}};
// Úložiště experimentů jen v paměti náhledu; po obnovení stránky je prázdné
DATA.experimenty=DATA.experimenty||[];
var XN=0,xdoc=function(path){var id=path.split('/').pop();return{set:function(r){var row=Object.assign({},r,{id:id}),i=DATA.experimenty.findIndex(function(x){return x.id===id});if(i<0)DATA.experimenty.push(row);else DATA.experimenty[i]=row;setTimeout(function(){CB&&CB()},50);return Promise.resolve()},
delete:function(){DATA.experimenty=DATA.experimenty.filter(function(x){return x.id!==id});setTimeout(function(){CB&&CB()},50);return Promise.resolve()}}};
window.claude={use:function(n){return Promise.resolve(n==='db'?{doc:xdoc,collection:function(path){return{add:function(r){var id='x'+(++XN);return xdoc(path+'/'+id).set(r).then(function(){return{id:id}})}}}}:n==='user'?{canEdit:function(){return Promise.resolve(true)}}:null)}};
</script>''' % json.dumps(sets,ensure_ascii=False).replace('</','<\\/')
page=open(here+'/index.html',encoding='utf-8').read()
anime=open(here+'/anime.js',encoding='utf-8').read().replace('</script','<\\/script')
# V dashboardu je d3 v7 globálně; náhled si přidá jen potřebné moduly
force=open(here+'/d3-force.js',encoding='utf-8').read().replace('</script','<\\/script')
page=page.replace('<script src="anime.js"></script>','<script>'+force+'</script><script>'+anime+'</script>')
vz=open(here+'/rn-viz.js',encoding='utf-8').read().replace('</script','<\\/script')
page=page.replace('<script src="rn-viz.js"></script>','<script>'+vz+'</script>')
tw=open(here+'/rn-tw.js',encoding='utf-8').read().replace('</script','<\\/script')
page=page.replace('<script src="rn-tw.js"></script>','<script>'+tw+'</script>')
cb=open(here+'/rn-cb.js',encoding='utf-8').read().replace('</script','<\\/script')
page=page.replace('<script src="rn-cb.js"></script>','<script>'+cb+'</script>')
rp=open(here+'/rn-rep.js',encoding='utf-8').read().replace('</script','<\\/script')
page=page.replace('<script src="rn-rep.js"></script>','<script>'+rp+'</script>')
xp=open(here+'/rn-exp.js',encoding='utf-8').read().replace('</script','<\\/script')
page=page.replace('<script src="rn-exp.js"></script>','<script>'+xp+'</script>')
os.makedirs(os.path.dirname(out),exist_ok=True)
open(out,'w',encoding='utf-8').write(shim+page)
print(os.path.getsize(out))
