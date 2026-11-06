# Packs index.html into three store files: index.html (markup), rn.css, rn.js
import json,re
s=open('index.html').read()
def squeeze(t):
    t='\n'.join(l.lstrip(' ') for l in t.split('\n'))
    return '\n'.join(l for l in t.split('\n') if l.strip() and not l.startswith('// '))
i=s.index('<style>'); j=s.index('</style>')
css=s[i+len('<style>'):j]
k=s.index('<script>'); m=s.rindex('</script>')
js=s[k+len('<script>'):m]
html=s[:i]+'<link rel="stylesheet" href="rn.css">'+s[j+len('</style>'):k]+'<script src="rn.js"></script>'+s[m+len('</script>'):]
css=squeeze(css); css=re.sub(r'\s*([{};,>])\s*',r'\1',css); css=re.sub(r':\s+',':',css).replace(';}','}')
out={'index':squeeze(html),'rn.css':css,'rn.js':squeeze(js)}
open('page_script.part','w').write(out['rn.js'])
for name,text in out.items():
    fn=('index' if name=='index' else name)+'.json'
    json.dump({"text":text},open(fn,'w'),ensure_ascii=False)
    print(name,len(json.dumps({"text":text},ensure_ascii=False).encode()))
# Knihovny jdou do úložiště jako samostatné soubory files/anime.js a files/d3-force.js
for name in ['anime','d3-force']:
    json.dump({"text":open(name+'.js').read()},open(name+'.json','w'),ensure_ascii=False)
