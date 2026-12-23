"""Rebuilds site/data/horarios.json from Renfe's open GTFS feed (standard library only)."""
import collections
import io
import json
import pathlib
import urllib.request
import zipfile

URL = 'https://ssl.renfe.com/ftransit/Fichero_CER_FOMENTO/fomento_transit.zip'
OUT = pathlib.Path(__file__).resolve().parent.parent / 'site/data/horarios.json'


def rows(archive, name):
    with archive.open(name) as raw:
        text = io.TextIOWrapper(raw, encoding='utf-8-sig')
        header = [h.strip() for h in text.readline().split(',')]
        for line in text:
            yield dict(zip(header, (c.strip() for c in line.split(','))))


def minutes(value):
    h, m, _ = value.split(':')
    return int(h) * 60 + int(m)


def wanted(nucleus, line, number):
    # C4 and C5 of Bilbao, plus the Santander half (C3) of the through trains 718xx
    return nucleus == '60' and line in ('C4', 'C5') or nucleus == '62' and line == 'C3' and number.startswith('718')


def main():
    current = json.loads(OUT.read_text('utf-8'))
    line_b, line_s = current['B'], current['S']
    known = set(line_b) | set(line_s)
    request = urllib.request.Request(URL, headers={'User-Agent': 'Mozilla/5.0'})
    archive = zipfile.ZipFile(io.BytesIO(urllib.request.urlopen(request, timeout=120).read()))

    # each service runs on a single date
    dates = {r['service_id'][2:]: r['start_date'] for r in rows(archive, 'calendar.txt') if r['service_id'][:2] in ('60', '62')}
    trains = collections.defaultdict(dict)
    for r in rows(archive, 'stop_times.txt'):
        trip = r['trip_id']
        service, number, line = trip[:5], trip[5:10], trip[10:]
        if r['stop_id'] in known and wanted(trip[:2], line, number):
            trains[dates[service[2:]], number][r['stop_id']] = (minutes(r['arrival_time']), minutes(r['departure_time']))

    days = collections.defaultdict(list)
    for (day, number), stops in trains.items():
        ordered = sorted(stops.items(), key=lambda s: s[1])
        if len(ordered) < 2:
            continue
        on_b = all(s in line_b for s, _ in ordered)
        reference = line_b if on_b else line_s
        index = [reference.index(s) for s, _ in ordered]
        if index not in (sorted(index), sorted(index, reverse=True)):
            raise SystemExit(f'Unexpected stop order in train {number} on {day}')
        days[day].append([number, 'B' if on_b else 'S', [[s, a, d] for s, (a, d) in ordered]])
    if len(days) < 7:
        raise SystemExit(f'Only {len(days)} days in the feed, keeping the current timetable')

    patterns, calendar = [], {}
    for day in sorted(days):
        pattern = sorted(days[day], key=lambda t: (t[2][0][2], t[0]))
        if pattern not in patterns:
            patterns.append(pattern)
        calendar[day] = patterns.index(pattern)
    current.update(cal=calendar, pats=patterns)
    OUT.write_text(json.dumps(current, ensure_ascii=False, separators=(',', ':')), 'utf-8')
    print(f'{min(days)} - {max(days)}: {len(days)} days, {len(patterns)} patterns')


if __name__ == '__main__':
    main()
