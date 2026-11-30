# Packs index.html into store files: index.html (markup), rn.css, rn.js; rn-viz.js, rn-tw.js, rn-cb.js, rn-rep.js and rn-exp.js are separate source files
import json,re
s=open('index.html').read()
def squeeze(t):
    t='\n'.join(l.lstrip(' ') for l in t.split('\n'))
    return '\n'.join(l for l in t.split('\n') if l.strip() and not l.startswith('// '))
i=s.index('<style>'); j=s.index('</style>')
css=s[i+len('<style>'):j]
k=s.index('<script>'); m=s.rindex('</script>',0,s.rindex('<script src="rn-viz.js">'))
js=s[k+len('<script>'):m]
html=s[:i]+'<link rel="stylesheet" href="rn.css">'+s[j+len('</style>'):k]+'<script src="rn.js"></script>'+s[m+len('</script>'):]
css=squeeze(css); css=re.sub(r'\s*([{};,>])\s*',r'\1',css); css=re.sub(r':\s+',':',css).replace(';}','}')
out={'index':squeeze(html),'rn.css':css,'rn.js':squeeze(js),'rn-viz.js':squeeze(open('rn-viz.js').read()),'rn-tw.js':squeeze(open('rn-tw.js').read()),'rn-cb.js':squeeze(open('rn-cb.js').read()),'rn-rep.js':squeeze(open('rn-rep.js').read()),'rn-exp.js':squeeze(open('rn-exp.js').read())}
open('page_script.part','w').write(out['rn.js'])
for name,text in out.items():
    fn=('index' if name=='index' else name)+'.json'
    json.dump({"text":text},open(fn,'w'),ensure_ascii=False)
    print(name,len(json.dumps({"text":text},ensure_ascii=False).encode()))
# Anime.js jde do úložiště jako samostatný soubor files/anime.js; d3 v7 dává dashboard sám
json.dump({"text":open('anime.js').read()},open('anime.json','w'),ensure_ascii=False)
