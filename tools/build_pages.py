#!/usr/bin/env python3
"""Plain timetable pages, one per town and per line, made from the same data as the map. Run on every deploy."""
import datetime
import html
import json
import math
import re
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent / 'site'
BASE = 'https://jonanderai.github.io/feve-enkarterri/'
H = json.loads((ROOT / 'data/horarios.json').read_text())
B = json.loads((ROOT / 'data/buses.json').read_text())
TODAY = datetime.date.today()
MONTHS = 'enero febrero marzo abril mayo junio julio agosto septiembre octubre noviembre diciembre'.split()
STAMP = f'{TODAY.day} de {MONTHS[TODAY.month - 1]} de {TODAY.year}'
KINDS = [('lab', 'De lunes a viernes'), ('sab', 'Sábados'), ('dom', 'Domingos')]
esc = html.escape
NAMES = {'Bilbao la Concordia': 'Bilbao La Concordia'}
sname = lambda s: NAMES.get(H['st'][s][0], H['st'][s][0])
hhmm = lambda m: f'{int(m) // 60 % 24:02d}:{int(m) % 60:02d}'


def slug(text):
    text = unicodedata.normalize('NFD', text.lower()).encode('ascii', 'ignore').decode()
    return re.sub(r'[^a-z0-9]+', '-', text).strip('-')


def usual(cal):
    """The timetable that rules most of the coming weekdays, Saturdays and Sundays."""
    seen = defaultdict(Counter)
    for day, value in cal.items():
        date = datetime.date(int(day[:4]), int(day[4:6]), int(day[6:]))
        if date >= TODAY:
            seen['dom' if date.weekday() == 6 else 'sab' if date.weekday() == 5 else 'lab'][json.dumps(value)] += 1
    return {k: json.loads(c.most_common(1)[0][0]) for k, c in seen.items()}


TRAIN_DAYS, BUS_DAYS = usual(H['cal']), usual(B['cal'])
trains = {k: [(n, line, stops) for n, line, stops in H['pats'][v]] for k, v in TRAIN_DAYS.items()}


def bus_trips(kind):
    out = []
    for service in BUS_DAYS.get(kind, []):
        for n, p, f, m0, *_ in B['trips'][service]:
            _, line, dest, stops, _ = B['pats'][p]
            times = []
            for v in B['prof'][f]:
                if isinstance(v, list):
                    v = v[1] if len(v) > 1 and v[1] is not None else v[0]
                times.append(m0 + v / 60)
            out.append((line, dest, [str(s) for s in stops], times))
    return sorted(out, key=lambda t: t[3][0])


buses = {k: bus_trips(k) for k, _ in KINDS}
LINES = sorted(B['lines'])
LINE_NAME = {'A0651': 'Bilbao – Balmaseda', 'A0652': 'Balmaseda – Lanestosa', 'A0653': 'Turtzioz – Artzentales', 'A0654': 'Balmaseda – Cruces – UPV/EHU', 'A3323': 'Portugalete – Galdames', 'A3334': 'Santurtzi – Balmaseda', 'A3341': 'Bilbao – Sodupe – Respaldiza', 'A3342': 'Bilbao – Sodupe – Artziniega', 'A3343': 'Bilbao – Sodupe – Gordexola'}
line_name = lambda c: LINE_NAME.get(c, B['lines'][c].title())
line_url = lambda c: f'horarios/bizkaibus-{c.lower()}/'

CSS = '''*{box-sizing:border-box}body{margin:0;background:#eef1f5;color:#14161a;font:500 16px/1.5 Figtree,system-ui,sans-serif;font-variant-numeric:tabular-nums}main{max-width:860px;margin:0 auto;padding:28px 18px 64px}nav{font-size:14.5px;color:#4d545e}a{color:inherit;font-weight:700}h1{font-size:clamp(28px,6vw,40px);line-height:1.12;letter-spacing:-.03em;margin:14px 0 10px}h2{font-size:23px;letter-spacing:-.02em;margin:0 0 4px}h3{font-size:17px;margin:20px 0 6px}p{margin:0 0 12px;color:#4d545e}section{background:#fff;border-radius:22px;padding:22px 20px;margin:18px 0}.cta{display:inline-block;background:#4b5c74;color:#fff;text-decoration:none;border-radius:25px;padding:13px 22px;margin:6px 0 4px}.t{display:flex;flex-wrap:wrap;gap:6px;padding:0;margin:0 0 8px;list-style:none}.t li{background:#eef1f5;border-radius:9px;padding:4px 9px;font-weight:600;font-size:15px}.l{padding:0;margin:0;list-style:none;columns:220px 3;gap:24px}.l li{padding:6px 0;break-inside:avoid}.s{overflow:auto;margin:0 -20px;padding:0 20px}table{border-collapse:collapse;font-size:14.5px;white-space:nowrap}th,td{padding:6px 10px;border-top:1px solid #e3e7ec;text-align:center}thead th{border:0;vertical-align:bottom;font-size:13.5px}footer{font-size:14px;color:#4d545e}.b{display:inline-block;background:#3f7d22;color:#fff;border-radius:8px;padding:1px 9px;font-size:15px;margin-right:6px}.b.c4{background:#7c1f63}.b.c5{background:#27509b}'''
urls = ['']


def page(path, title, desc, h1, body, crumbs):
    urls.append(path)
    up = '../' * path.count('/')
    trail = [('Mapa en directo', '')] + crumbs
    ld = {'@context': 'https://schema.org', '@type': 'BreadcrumbList', 'itemListElement': [{'@type': 'ListItem', 'position': i + 1, 'name': n, 'item': BASE + u} for i, (n, u) in enumerate(trail)]}
    nav = ' / '.join(f'<a href="{up}{u}">{esc(n)}</a>' if u != path else esc(n) for n, u in trail)
    out = f'''<!DOCTYPE html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{esc(title)}</title>
<meta name="description" content="{esc(desc)}">
<link rel="canonical" href="{BASE}{path}"><meta name="robots" content="index,follow,max-image-preview:large"><meta name="theme-color" content="#eef1f5">
<meta property="og:type" content="website"><meta property="og:locale" content="es_ES"><meta property="og:site_name" content="Transporte Enkarterri"><meta property="og:title" content="{esc(title)}"><meta property="og:description" content="{esc(desc)}"><meta property="og:url" content="{BASE}{path}"><meta property="og:image" content="{BASE}portada.jpg?v=4"><meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="{up}favicon.svg?v=2" type="image/svg+xml"><link rel="apple-touch-icon" href="{up}icono-180.png">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Figtree:wght@500;600;700;800&display=swap">
<script type="application/ld+json">{json.dumps(ld, ensure_ascii=False)}</script>
<style>{CSS}</style></head><body><main>
<nav>{nav}</nav>
<h1>{esc(h1)}</h1>
{body}
<footer><p>Actualizado el {STAMP}. En festivos y vísperas el horario puede cambiar: el del día concreto está en el <a href="{up or './'}">mapa en directo</a>. Datos de Renfe Data y Open Data Bizkaia (CC BY 4.0). Proyecto personal de JonanderAI, sin relación con Renfe ni con Bizkaibus.</p></footer>
</main></body></html>
'''
    file = ROOT / path / 'index.html'
    file.parent.mkdir(parents=True, exist_ok=True)
    file.write_text(out)


chips = lambda times: '<ul class="t">' + ''.join(f'<li>{hhmm(t)}</li>' for t in sorted(set(int(t) for t in times))) + '</ul>'
badge = lambda c, k='': f'<span class="b {k}">{c}</span>'


def by_day(table):
    """{day kind: [times]} as headed lists, joining the kinds that share them."""
    out, done = '', {}
    for kind, label in KINDS:
        times = tuple(sorted(set(int(t) for t in table.get(kind, []))))
        done.setdefault(times, []).append(label)
    for times, labels in done.items():
        if len(done) == 1:
            head = 'Todos los días'
        else:
            head = ' y '.join([labels[0], *[x.lower() for x in labels[1:]]])
        out += f'<h3>{head}</h3>' + (chips(times) if times else '<p>No circula.</p>')
    return out


# ---------- towns: a station and the stops around it, or a municipality that only has buses
SAME = {'13206': '05451', '05455': '05451', '05484': '05475', '05485': '05483', '05474': '05473', '05477': '05475'}
towns = {}
for s in dict.fromkeys(H['B'] + H['S'][:H['S'].index('05497') + 1]):
    k = SAME.get(s, s)
    towns.setdefault(k, {'name': sname(k).replace('Bilbao La Concordia', 'Bilbao').replace('Zorrotza Zorrozgoiti', 'Zorrotza'), 'st': [], 'stops': set()})['st'].append(s)
rest = defaultdict(set)
for sid, (name, x, z, town) in B['st'].items():
    near = min(((math.hypot(H['st'][s][1] - x, H['st'][s][2] - z), k) for k, t in towns.items() for s in t['st']), default=(9e9, None))
    if near[0] < 1100:
        towns[near[1]]['stops'].add(sid)
    else:
        rest[town].add(sid)
taken = {slug(t['name']) for t in towns.values()}
for town, stops in rest.items():
    if town and slug(town) not in taken and len(stops) > 1:
        towns['b' + town] = {'name': town, 'st': [], 'stops': stops}


def main_stop(stops, line, dest):
    """Of a town's stops, the one where most trips of a line call."""
    c = Counter(s for k in buses for ln, d, S, _ in buses[k] if (ln, d) == (line, dest) for s in S[:-1] if s in stops)
    if not c:
        return None
    mid = [sorted(B['st'][s][i] for s in stops)[len(stops) // 2] for i in (1, 2)]
    return min(c, key=lambda s: (-c[s], math.hypot(B['st'][s][1] - mid[0], B['st'][s][2] - mid[1])))


place = {s: t['name'] for t in towns.values() for s in t['stops']}
cards = []
for key, t in towns.items():
    name, body, lines, dests = t['name'], '', [], []
    # trains, by the end of the line they head for
    ways = defaultdict(lambda: defaultdict(list))
    for kind, L in trains.items():
        for _, line, S in L:
            hit = next((q for q in S if q[0] in t['st']), None)
            if hit and hit is not S[-1] and hit[0] not in [SAME.get(S[-1][0])]:
                end = sname('05483' if S[-1][0] == '05485' else S[-1][0]).replace('Bilbao La Concordia', 'Bilbao')
                if end != name:
                    ways[(line, end)][kind].append(hit[2])
    for (line, end), table in sorted(ways.items(), key=lambda w: -sum(map(len, w[1].values()))):
        code = 'C4' if line == 'B' else 'C5'
        dests.append(end)
        body += f'<section><h2>{badge(code, code.lower())}Tren de {esc(name)} a {esc(end)}</h2>{by_day(table)}</section>'
    for line, dest in sorted({(ln, d) for k in buses for ln, d, S, _ in buses[k] if t['stops'] & set(S[:-1])}):
        stop = main_stop(t['stops'], line, dest)
        table = {k: [T[S.index(stop)] for ln, d, S, T in buses[k] if (ln, d) == (line, dest) and stop in S[:-1]] for k in buses}
        if not any(table.values()) or slug(dest) == slug(name):
            continue
        lines.append(line)
        dests.append(dest)
        body += f'<section><h2>{badge(line)}Bus de {esc(name)} a {esc(dest)}</h2><p>Parada {esc(B["st"][stop][0])}. <a href="../bizkaibus-{line.lower()}/">Todos los horarios de la {line}</a></p>{by_day(table)}</section>'
    if not body:
        continue
    lines, dests = list(dict.fromkeys(lines)), list(dict.fromkeys(dests))
    what = ' y '.join((['FEVE'] if t['st'] else []) + (['Bizkaibus'] if lines else []))
    path = f'horarios/{slug(name)}/'
    top = ', '.join(dests[:3])
    intro = f'<p>Horas de paso de {"los trenes de FEVE (Renfe Cercanías de vía estrecha)" if t["st"] else ""}{" y de " if t["st"] and lines else ""}{"las líneas de Bizkaibus " + ", ".join(lines) if lines else ""} por {esc(name)}. Para ver por dónde viene ahora mismo y si lleva retraso, abre el mapa.</p><a class="cta" href="../../">Ver en directo en el mapa</a>'
    page(path, f'Horarios de {what} en {name} ({top})', f'Horarios de {what} en {name}: salidas hacia {top}, de lunes a viernes, sábados y domingos. Consulta en directo por dónde va y si llega con retraso.', f'Horarios de {what} en {name}', intro + body, [('Horarios', 'horarios/'), (name, path)])
    cards.append((name, path, bool(t['st'])))

# ---------- train lines: every train, every station
rail = []
for line, code, title, keep in (('B', 'C4', 'Bilbao – Balmaseda', H['B']), ('S', 'C5', 'Bilbao – Karrantza – Santander', None)):
    order, body = H[line], ''
    cols = [s for s in order if s not in ('05485', '05477', '05474')]
    for back in (False, True):
        ends = (sname(order[-1 if not back else 0]))
        ends = {'Bilbao La Concordia': 'Bilbao', 'La Calzada': 'Balmaseda'}.get(ends, ends)
        body += f'<section><h2>{badge(code, code.lower())}Hacia {esc(ends)}</h2>'
        for kind, label in KINDS:
            rows = []
            for _, ln, S in trains.get(kind, []):
                if ln != line or (order.index(S[-1][0]) < order.index(S[0][0])) != back:
                    continue
                at = {q[0]: q[2] for q in S}
                rows.append([at.get(s) for s in (cols[::-1] if back else cols)])
            rows.sort(key=lambda r: next(v for v in r if v is not None))
            if rows:
                body += f'<h3>{label}</h3><div class="s"><table><thead><tr>' + ''.join(f'<th>{esc(sname(s))}</th>' for s in (cols[::-1] if back else cols)) + '</tr></thead><tbody>' + ''.join('<tr>' + ''.join(f'<td>{hhmm(v) if v is not None else "–"}</td>' for v in r) + '</tr>' for r in rows) + '</tbody></table></div>'
        body += '</section>'
    path = f'horarios/feve-{slug(title)}/'
    page(path, f'Horarios FEVE {title} ({code}), ida y vuelta', f'Horario completo del tren FEVE {title} (Renfe Cercanías {code}): todas las estaciones, ida y vuelta, de lunes a viernes, sábados y domingos.', f'Horarios FEVE {title}', f'<p>Todos los trenes de la {code} con su hora en cada estación. Para ver los retrasos de hoy y dónde está cada tren, abre el mapa.</p><a class="cta" href="../../">Ver los trenes en directo</a>' + body, [('Horarios', 'horarios/'), (f'FEVE {title}', path)])
    rail.append((f'{badge(code, code.lower())}{esc(title)}', path))

# ---------- bus lines: one stop per town
for code in LINES:
    body = ''
    for dest in sorted({d for k in buses for ln, d, _, _ in buses[k] if ln == code}):
        body += f'<section><h2>{badge(code)}Hacia {esc(dest)}</h2>'
        for kind, label in KINDS:
            T = [(S, t) for ln, d, S, t in buses[kind] if (ln, d) == (code, dest)]
            if not T:
                continue
            count, order = Counter(s for S, _ in T for s in S), []
            longest = max((S for S, _ in T), key=len)
            for s in longest:
                town = place.get(s) or B['st'][s][3] or B['st'][s][0]
                if order and order[-1][0] == town:
                    order[-1][1].append(s)
                else:
                    order.append((town, [s]))
            cols = [max(L, key=lambda s: count[s]) for _, L in order]
            cols[0], cols[-1] = longest[0], longest[-1]
            rows = [[t[S.index(c)] if c in S else None for c in cols] for S, t in T]
            rows = sorted([r for r in rows if any(v is not None for v in r)], key=lambda r: next(v for v in r if v is not None))
            body += f'<h3>{label}</h3><div class="s"><table><thead><tr>' + ''.join(f'<th>{esc(place.get(c) or B["st"][c][3] or "")}<br>{esc(B["st"][c][0])}</th>' for c in cols) + '</tr></thead><tbody>' + ''.join('<tr>' + ''.join(f'<td>{hhmm(v) if v is not None else "–"}</td>' for v in r) + '</tr>' for r in rows) + '</tbody></table></div>'
        body += '</section>'
    path, title = line_url(code), line_name(code)
    page(path, f'Bizkaibus {code} {title}: horarios y paradas', f'Horarios de la línea {code} de Bizkaibus, {title}: salidas en los dos sentidos de lunes a viernes, sábados y domingos, y posición del bus en directo.', f'Bizkaibus {code} {title}', f'<p>Horas oficiales de la línea {code} en una parada de cada pueblo. El mapa enseña dónde está el bus ahora y a qué hora pasará de verdad por la tuya.</p><a class="cta" href="../../">Ver el bus en directo</a>' + body, [('Horarios', 'horarios/'), (f'Bizkaibus {code}', path)])

items = lambda L: '<ul class="l">' + ''.join(f'<li><a href="{p.removeprefix("horarios/")}">{n}</a></li>' for n, p in L) + '</ul>'
page('horarios/', 'Horarios de FEVE y Bizkaibus en Enkarterri, por pueblo y línea', 'Horarios de los trenes de FEVE y de Bizkaibus en Enkarterri: Bilbao, Sodupe, Güeñes, Zalla, Balmaseda, Gordexola, Sopuerta, Artzentales, Karrantza y más.', 'Horarios de FEVE y Bizkaibus en Enkarterri',
     '<p>Elige tu pueblo o tu línea. Todos salen de los datos oficiales y se renuevan cada día.</p><a class="cta" href="../">Ver trenes y buses en directo</a>'
     + '<section><h2>Trenes de FEVE</h2>' + items(rail) + '</section><section><h2>Líneas de Bizkaibus</h2>' + items([(badge(c) + esc(line_name(c)), line_url(c)) for c in LINES]) + '</section>'
     + '<section><h2>Pueblos con tren</h2>' + items([(esc(n), p) for n, p, st in cards if st]) + '</section><section><h2>Pueblos con Bizkaibus</h2>' + items(sorted((esc(n), p) for n, p, st in cards if not st)) + '</section>', [('Horarios', 'horarios/')])

(ROOT / 'sitemap.xml').write_text('<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + ''.join(f'  <url><loc>{BASE}{u}</loc><lastmod>{TODAY}</lastmod><changefreq>daily</changefreq></url>\n' for u in urls) + '</urlset>\n')
print(len(urls), 'pages')
