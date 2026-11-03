import json, random, math
from datetime import date, timedelta
random.seed(42)
END = date(2026, 11, 1); START = END - timedelta(days=119)
STATIONS = {  # name: (size factor, quality factor, posts/day)
 'Hitrádio Kometa': (1.6, 1.15, 3.2), 'Rádio Metropol': (1.3, 1.0, 2.8), 'Rádio Proud': (1.2, 1.05, 2.6),
 'Rádio Sever': (0.7, 0.85, 1.8), 'Klasika Plus': (0.45, 0.95, 1.2), 'Rádio Jih': (0.4, 0.9, 1.3)}
SHOWS = {
 'Hitrádio Kometa': [('Ranní Kometa', 'Petra K.'), ('Hitparáda', 'Marek D.'), ('Odpolední jízda', 'Lucie B.')],
 'Rádio Metropol': [('Metropol ráno', 'Jan S.'), ('Doprava a zprávy', 'Eva P.'), ('Večer s hosty', 'Karel N.')],
 'Rádio Proud': [('Ranní Proud', 'Tereza H.'), ('Koncerty', 'Ondřej M.')],
 'Rádio Sever': [('Severní ráno', 'Pavel R.'), ('Sportovní sever', 'Martin L.')],
 'Klasika Plus': [('Klasika dopoledne', 'Hana V.'), ('Večerní koncert', 'Jiří T.')],
 'Rádio Jih': [('Jižní ráno', 'Alena F.'), ('Víkend na jihu', 'Roman Č.')]}
# platform -> [(media_type, weight)]
MEDIA = {'Instagram': [('photo', .25), ('carousel', .25), ('reel', .5)], 'Facebook': [('photo', .3), ('reel', .25), ('long', .15), ('link', .3)],
         'TikTok': [('reel', .85), ('carousel', .15)], 'YouTube': [('short', .7), ('long', .3)]}
PLAT_W = {'Instagram': .32, 'Facebook': .3, 'TikTok': .23, 'YouTube': .15}
FORMATS = ['Rozhovor', 'Soutěž', 'Zákulisí', 'Hudba', 'Zprávy a doprava', 'Humor', 'Tipy a program']
GOALS = {  # media -> [(goal, weight)]
 'photo': [('discovery', .3), ('attention', .35), ('community', .2), ('traffic', .15)],
 'carousel': [('attention', .55), ('discovery', .3), ('community', .15)],
 'reel': [('discovery', .55), ('attention', .35), ('community', .1)],
 'short': [('discovery', .6), ('attention', .4)],
 'long': [('attention', .55), ('loyalty', .45)],
 'link': [('traffic', .75), ('registration', .25)]}
FMT_BY_GOAL = {'discovery': ['Humor', 'Hudba', 'Zákulisí', 'Zprávy a doprava'], 'attention': ['Rozhovor', 'Zákulisí', 'Tipy a program', 'Hudba'],
  'community': ['Soutěž', 'Zákulisí', 'Rozhovor'], 'traffic': ['Zprávy a doprava', 'Tipy a program', 'Soutěž'], 'registration': ['Soutěž'], 'loyalty': ['Rozhovor', 'Hudba']}
FMT_FX = {'Humor': 1.35, 'Hudba': 1.1, 'Zákulisí': 1.15, 'Rozhovor': 0.95, 'Soutěž': 1.2, 'Zprávy a doprava': 0.9, 'Tipy a program': 1.0}
TITLES = {'Rozhovor': ['Host ve studiu: {x}', 'Rozhovor s {x}', '{x} o novém albu'], 'Soutěž': ['Soutěž o vstupenky na {x}', 'Vyhrajte {x}', 'Kdo uhodne {x}?'],
 'Zákulisí': ['Zákulisí: {x}', 'Jak vzniká {x}', 'Den v rádiu: {x}'], 'Hudba': ['Nová píseň týdne: {x}', 'Top 10: {x}', 'Živě ve studiu: {x}'],
 'Zprávy a doprava': ['Doprava: {x}', 'Krátce: {x}', 'Uzavírka {x}'], 'Humor': ['Moderátor zkouší {x}', 'Když {x}', 'Výzva: {x}'],
 'Tipy a program': ['Tipy na víkend: {x}', 'Co dnes v programu: {x}', 'Kam vyrazit: {x}']}
X = ['letní festival', 'ranní show', 'hokejové derby', 'D1 u Brna', 'podzimní koncert', 'nový singl', 'vánoční trhy', 'kapelu Vlny', 'farmářský trh', 'dušičky',
     'první sníh', 'studio v noci', 'jarní turné', 'posluchače z Ostravy', 'tajný host', 'filmový festival', 'pivní slavnosti', 'běh městem']
DUR = {'reel': (12, 75), 'short': (15, 170), 'long': (240, 2400)}
def pick(ws):
    r = random.random() * sum(w for _, w in ws); a = 0
    for v, w in ws:
        a += w
        if r <= a: return v
    return ws[-1][0]
def ln(mu, sd): return math.exp(random.gauss(math.log(mu), sd))
rows = []; n = 0
d = START
while d <= END:
    for radio, (size, q, ppd) in STATIONS.items():
        k = int(ppd) + (1 if random.random() < ppd % 1 else 0)
        for _ in range(k):
            n += 1
            plat = pick(list(PLAT_W.items()))
            if radio == 'Klasika Plus' and plat == 'TikTok': plat = 'Facebook'
            mt = pick(MEDIA[plat]); goal = pick(GOALS[mt])
            fmt = random.choice(FMT_BY_GOAL[goal]); show, mod = random.choice(SHOWS[radio])
            fx = FMT_FX[fmt] * q * (1.2 if mod in ('Petra K.', 'Tereza H.') else 1) * (0.85 if mod == 'Pavel R.' else 1)
            followers = int({'Instagram': 42000, 'Facebook': 70000, 'TikTok': 38000, 'YouTube': 16000}[plat] * size * (1 + (d - START).days / 119 * 0.03))
            r = {'id': f'c{n:05d}', 'radio': radio, 'platform': plat, 'mediaType': mt, 'goal': goal, 'format': fmt, 'show': show, 'moderator': mod,
                 'published': d.isoformat(), 'title': random.choice(TITLES[fmt]).format(x=random.choice(X)), 'followersAtPub': followers}
            if random.random() < 0.07: r['show'] = None; r['moderator'] = None  # untagged
            if mt in DUR: r['durationS'] = int(random.uniform(*DUR[mt]))
            base = followers * {'photo': .16, 'carousel': .22, 'reel': .45, 'short': .9, 'long': .55, 'link': .12}[mt] * fx
            reachish = int(ln(base, .55))
            paid = random.random() < 0.06
            if paid: r['paid'] = True; r['spend'] = random.choice([1500, 2500, 3000, 4000, 5000]); reachish = int(reachish * 1.8)
            if plat in ('Instagram', 'Facebook'):
                r['reach'] = reachish; r['views'] = int(reachish * random.uniform(1.15, 1.6)); den = reachish
                nf = min(.92, max(.05, random.gauss({'reel': .62, 'photo': .25, 'carousel': .33, 'long': .4, 'link': .2}[mt] * (fx ** .5), .08)))
                r['nonfollowerReach'] = int(reachish * nf)
            else:
                r['views'] = int(reachish * random.uniform(1.3, 2.2)); den = r['views']
                if plat == 'TikTok': r['nonfollowerViews'] = int(r['views'] * min(.95, max(.2, random.gauss(.72 * fx ** .3, .08))))
            er = ln({'photo': .028, 'carousel': .036, 'reel': .042, 'short': .035, 'long': .03, 'link': .012}[mt] * fx, .35)
            eng = den * er
            r['likes'] = int(eng * .78); r['comments'] = int(eng * random.uniform(.04, .1)); r['shares'] = int(eng * random.uniform(.06, .16) * (1.5 if fmt == 'Humor' else 1))
            if plat in ('Instagram', 'TikTok'): r['saves'] = int(eng * random.uniform(.04, .12) * (2 if fmt == 'Tipy a program' else 1) * (1.6 if mt == 'carousel' else 1))
            if plat == 'Instagram': r['profileVisits'] = int(den * random.uniform(.004, .014))
            if plat in ('Instagram', 'TikTok', 'YouTube'): r['follows'] = int(den * random.uniform(.0005, .003) * fx)
            if mt in DUR:
                dur = r['durationS']; ap = min(.95, max(.08, random.gauss({'reel': .52, 'short': .68, 'long': .32}[mt] * fx ** .4 - (dur / {'reel': 300, 'short': 600, 'long': 9000}[mt]), .08)))
                r['avgWatchS'] = round(dur * ap, 1)
                if plat == 'Facebook': r['ret3'] = round(min(.9, max(.15, random.gauss(.45 * fx ** .3, .07))), 3)
                if plat == 'TikTok' and mt == 'reel': r['completion'] = round(min(.8, max(.03, ap * random.uniform(.35, .6))), 3)
                if plat == 'YouTube' and mt == 'short': r['stayedToWatch'] = round(min(.95, max(.3, random.gauss(.7 * fx ** .3, .06))), 3)
                if plat == 'YouTube' and mt == 'long': r['ret30'] = round(min(.95, max(.3, random.gauss(.68 * fx ** .2, .06))), 3)
                if plat == 'YouTube': r['returningShare'] = round(min(.8, max(.05, random.gauss(.35 if mt == 'long' else .14, .06))), 3)
                if plat == 'YouTube' and (END - d).days < 2: [r.pop(x, None) for x in ('stayedToWatch', 'ret30', 'returningShare', 'avgWatchS')]  # YT delay
            if mt == 'link' or (goal == 'traffic' and plat == 'Facebook'): r['linkClicks'] = int(den * ln(.012 * fx, .4))
            if random.random() < .55:
                r['prodMinutes'] = int({'photo': 25, 'carousel': 70, 'reel': 90, 'short': 60, 'long': 240, 'link': 15}[mt] * random.uniform(.5, 1.6))
            if random.random() < .72:
                r['ai'] = random.random() < .38
                r['corrections'] = 1 if random.random() < (.06 if r['ai'] else .04) else 0
            if fmt == 'Zprávy a doprava': r['reactionMin'] = int(ln(35 if radio == 'Rádio Metropol' else 70, .5))
            rows.append({k: v for k, v in r.items() if v is not None or k in ('show', 'moderator')})
    d += timedelta(days=1)
json.dump(rows, open('content.json', 'w'), ensure_ascii=False, separators=(',', ':'))
# stories (last 60 days)
st = []; n = 0; d = END - timedelta(days=59)
while d <= END:
    for radio, (size, q, _) in STATIONS.items():
        if random.random() < (.9 if size > 1 else .55):
            n += 1; frames = random.randint(3, 8); first = int(ln(9000 * size * q, .3)); last = int(first * min(.95, max(.2, random.gauss(.62 - frames * .03, .08))))
            fv = int((first + last) / 2 * frames); s = {'id': f's{n:04d}', 'radio': radio, 'date': d.isoformat(), 'frames': frames, 'firstReach': first, 'lastReach': last,
                 'frameViews': fv, 'exits': int(fv * random.uniform(.05, .12)), 'forward': int(fv * random.uniform(.3, .55)), 'back': int(fv * random.uniform(.02, .06)),
                 'replies': int(first * random.uniform(.002, .01)), 'reactions': int(first * random.uniform(.005, .02))}
            if random.random() < .35: s['pollReach'] = first; s['pollVotes'] = int(first * random.uniform(.04, .14))
            if random.random() < .3: s['linkClicks'] = int(first * random.uniform(.008, .03))
            st.append(s)
    d += timedelta(days=1)
json.dump(st, open('stories.json', 'w'), ensure_ascii=False, separators=(',', ':'))
lv = []; n = 0
for i in range(46):
    n += 1; radio = random.choice(list(STATIONS)); size = STATIONS[radio][0]; plat = random.choice(['Facebook', 'YouTube', 'Instagram', 'TikTok'])
    dur = random.choice([30, 45, 60, 90, 120]); avg = int(ln(260 * size, .4)); peak = int(avg * random.uniform(1.6, 3.2)); vm = int(avg * dur * random.uniform(.9, 1.1))
    l = {'id': f'l{n:03d}', 'radio': radio, 'platform': plat, 'date': (START + timedelta(days=random.randint(0, 119))).isoformat(), 'title': random.choice(['Živě z koncertu', 'Ranní show živě', 'Sportovní přenos s komentářem', 'Otázky posluchačů', 'Zákulisí festivalu']),
         'durationMin': dur, 'avgConcurrent': avg, 'peakConcurrent': peak, 'viewerMinutes': vm, 'chatMessages': int(vm * random.uniform(.02, .09)), 'uniqueChatters': int(avg * random.uniform(.15, .5))}
    if plat in ('YouTube', 'TikTok'): l['giftsCzk'] = int(random.choice([0, 0, 200, 800, 1500, 5200]))
    lv.append(l)
json.dump(sorted(lv, key=lambda x: x['date']), open('lives.json', 'w'), ensure_ascii=False, separators=(',', ':'))
pr = []; w = START - timedelta(days=START.weekday())
while w <= END:
    for radio, (size, q, ppd) in STATIONS.items():
        planned = int(ppd * 7 * random.uniform(.95, 1.1)); sug = int(random.uniform(8, 30) * size)
        pr.append({'week': w.isoformat(), 'radio': radio, 'planned': planned, 'publishedOnPlan': int(planned * min(1, random.gauss(.86 * q, .06))), 'aiSuggested': sug, 'aiAccepted': int(sug * random.uniform(.35, .7))})
    w += timedelta(days=7)
json.dump(pr, open('production.json', 'w'), ensure_ascii=False, separators=(',', ':'))
src = [
 {'id': 'ayrshare', 'label': 'Ayrshare: vlastní účty', 'phase': 1, 'status': 'connected', 'lastComplete': '2026-11-01', 'covers': 'dosah, views, interakce, sledující, Stories, Live'},
 {'id': 'ytanalytics', 'label': 'YouTube Analytics', 'phase': 1, 'status': 'connected', 'lastComplete': '2026-10-30', 'covers': 'doba sledování, retence, Stayed to watch, vracející se diváci (zpoždění 48–72 h)'},
 {'id': 'tags', 'label': 'Redakční tagy', 'phase': 1, 'status': 'partial', 'lastComplete': '2026-11-01', 'covers': 'cíl, pořad, moderátor, formát'},
 {'id': 'worklog', 'label': 'Redakční evidence', 'phase': 2, 'status': 'partial', 'lastComplete': '2026-11-01', 'covers': 'čas výroby, AI asistence, opravy (pilot)'},
 {'id': 'ga4', 'label': 'GA4 a UTM odkazy', 'phase': 2, 'status': 'planned', 'lastComplete': None, 'covers': 'zapojené návštěvy, doručení po kliku'},
 {'id': 'player', 'label': 'Vlastní player', 'phase': 2, 'status': 'planned', 'lastComplete': None, 'covers': 'kvalifikovaný poslech, návrat k epizodě, přivedený poslech'},
 {'id': 'crm', 'label': 'CRM registrací', 'phase': 3, 'status': 'planned', 'lastComplete': None, 'covers': 'registrace, aktivace D7, retence D30'},
 {'id': 'listening', 'label': 'Social listening', 'phase': 3, 'status': 'planned', 'lastComplete': None, 'covers': 'zmínky, share of voice, sentiment mimo vlastní účty'}]
json.dump(src, open('sources.json', 'w'), ensure_ascii=False, indent=1)
import os
for f in ['content.json', 'stories.json', 'lives.json', 'production.json', 'sources.json']: print(f, os.path.getsize(f))
print(len(rows), 'posts')
from collections import Counter
c = Counter((r['radio'], r['platform'], r['mediaType'], r['goal']) for r in rows if r['published'] >= '2026-08-03')
print('cohorts', len(c), 'with N>=3:', sum(1 for v in c.values() if v >= 3), 'posts in N>=3:', sum(v for v in c.values() if v >= 3), 'of', sum(c.values()))
