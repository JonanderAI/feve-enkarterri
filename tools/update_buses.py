"""Rebuilds site/data/buses.json from the open GTFS feed of Bizkaibus (standard library only).

Roads already fitted to the map are kept; a route that changes its path uses the one in the feed."""
import collections
import csv
import datetime
import io
import json
import math
import pathlib
import re
import urllib.request
import zipfile

URL = 'https://ctb-gtfs.s3.eu-south-2.amazonaws.com/bizkaibus.zip'
OUT = pathlib.Path(__file__).resolve().parent.parent / 'site/data/buses.json'
KX, KZ = 111320 * math.cos(math.radians(43.31)), 111132


def rows(archive, name):
    with archive.open(name) as raw:
        yield from csv.DictReader(io.TextIOWrapper(raw, encoding='utf-8-sig'))


def seconds(value):
    h, m, s = value.split(':')
    return int(h) * 3600 + int(m) * 60 + int(s)


def place(lat, lon):
    return (float(lon) + 3.365) * KX, (43.31 - float(lat)) * KZ


def decode(a):
    x, z, out = a[0], a[1], [(a[0] / 10, a[1] / 10)]
    for i in range(2, len(a), 2):
        x, z = x + a[i], z + a[i + 1]
        out.append((x / 10, z / 10))
    return out


def encode(points):
    a = [(round(x * 10), round(z * 10)) for x, z in points]
    out = [*a[0]]
    for p, q in zip(a, a[1:]):
        out += [q[0] - p[0], q[1] - p[1]]
    return out


def distances(points, stops):
    """Distance of each stop along the path, always moving forward."""
    samples, total = [], 0
    for (ax, az), (bx, bz) in zip(points, points[1:]):
        length = math.hypot(bx - ax, bz - az)
        n = max(1, int(length / 6))
        samples += [(total + length * k / n, ax + (bx - ax) * k / n, az + (bz - az) * k / n) for k in range(n)]
        total += length
    samples.append((total, *points[-1]))
    out, start = [], 0
    for x, z in stops:
        best, at = 1e9, start
        for i in range(start, len(samples)):
            d, sx, sz = samples[i]
            if d > samples[start][0] + 16000:
                break
            gap = math.hypot(sx - x, sz - z)
            if gap < best - .5:
                best, at = gap, i
            elif best < 40 and d > samples[at][0] + 1100:
                break
        start = at
        out.append(round(samples[at][0]))
    return out


def tidy(name):
    name = re.sub(r'\s*\(\d+\)\s*$', '', name).strip()
    if name.upper() == name:
        name = re.sub(r"[^\W\d_][^\W\d_']*", lambda m: m.group(0).capitalize(), name)
    return re.sub(r'\s+', ' ', name)


def main():
    old = json.loads(OUT.read_text('utf-8'))
    lines, heads = old['lines'], {}
    request = urllib.request.Request(URL, headers={'User-Agent': 'Mozilla/5.0'})
    archive = zipfile.ZipFile(io.BytesIO(urllib.request.urlopen(request, timeout=180).read()))
    routes = {r['route_id']: r['route_short_name'] for r in rows(archive, 'routes.txt') if r['route_short_name'] in lines}
    trips = {t['trip_id']: t for t in rows(archive, 'trips.txt') if t['route_id'] in routes}
    calls = collections.defaultdict(list)
    for r in rows(archive, 'stop_times.txt'):
        if r['trip_id'] in trips:
            calls[r['trip_id']].append((int(r['stop_sequence']), r['stop_id'], seconds(r['arrival_time']), seconds(r['departure_time'])))
    where = {r['stop_id']: (r['stop_name'], *place(r['stop_lat'], r['stop_lon'])) for r in rows(archive, 'stops.txt')}

    shapes = dict(old['sh'])
    missing = {t['shape_id'] for t in trips.values() if t['shape_id'][4:] not in shapes}
    raw = collections.defaultdict(list)
    if missing:
        for r in rows(archive, 'shapes.txt'):
            if r['shape_id'] in missing:
                raw[r['shape_id']].append((int(r['shape_pt_sequence']), place(r['shape_pt_lat'], r['shape_pt_lon'])))
        for key, points in raw.items():
            shapes[key[4:]] = encode([p for _, p in sorted(points)])

    stops = dict(old['st'])
    for trip in calls.values():
        for _, stop, _, _ in trip:
            if stop not in stops:
                name, x, z = where[stop]
                town = min(old['st'].values(), key=lambda s: math.hypot(s[1] - x, s[2] - z))[3]
                stops[stop] = [tidy(name), round(x), round(z), town]
    for sh, line, dest, *_ in old['pats']:
        heads[sh] = dest

    known = {(p[0], p[2], tuple(p[3])): p[4] for p in old['pats']}
    patterns, profiles, services = {}, {}, collections.defaultdict(list)
    for key, trip in trips.items():
        call = sorted(calls[key])
        if len(call) < 2:
            continue
        shape = trip['shape_id'][4:]
        ids = tuple(c[1] for c in call)
        dest = heads.get(shape) or tidy(trip['trip_headsign'])
        pattern = (shape, ids)
        if pattern not in patterns:
            along = known.get((shape, dest, ids)) or distances(decode(shapes[shape]), [stops[i][1:3] for i in ids])
            patterns[pattern] = (len(patterns), [shape, routes[trip['route_id']], dest, list(ids), along])
        start = call[0][3]
        profile = tuple((a - start, d - start) if d - a > 20 else (a - start,) for _, _, a, d in call)
        services[trip['service_id']].append([key[4:], patterns[pattern][0], profiles.setdefault(profile, len(profiles)), round(start / 60, 2)])

    calendar = collections.defaultdict(list)
    first = (datetime.date.today() - datetime.timedelta(days=2)).strftime('%Y%m%d')
    for r in rows(archive, 'calendar_dates.txt'):
        if r['service_id'] in services and r['exception_type'] == '1' and r['date'] >= first:
            calendar[r['date']].append(r['service_id'])
    if len(calendar) < 5 or len(trips) < 300:
        raise SystemExit(f'Only {len(calendar)} days and {len(trips)} trips in the feed, keeping the current timetable')

    used = {i for _, p in patterns.values() for i in p[3]}
    data = {'lines': lines, 'st': {k: v for k, v in stops.items() if k in used}, 'sh': {k: v for k, v in shapes.items() if any(p[0] == k for _, p in patterns.values())},
            'pats': [p for _, p in patterns.values()], 'prof': [[list(c) if len(c) > 1 else c[0] for c in p] for p in profiles], 'trips': services, 'cal': dict(sorted(calendar.items()))}
    OUT.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')), 'utf-8')
    print(len(calendar), 'days,', len(trips), 'trips,', len(patterns), 'patterns')


if __name__ == '__main__':
    main()
