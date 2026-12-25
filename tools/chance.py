#!/usr/bin/env python3
"""Estimate how much each lesson weighs in the exam, from the past papers only.

For every past paper (kind == 'past'), the points of each question go to the lessons it is tagged with
(rubric lines with their own lesson `l` first; otherwise split evenly over `lessons`). A lesson's share =
the average over the module's past papers of (its points / the paper's points). Written into
content/modules.json as lessons[].chance = {pct, papers, n, level, basis}. Re-run after any exam change.
"""
import json
from collections import defaultdict

SITE = '/home/user/site'
M = json.load(open(f'{SITE}/content/modules.json', encoding='utf-8'))


def level(pct, scope):
    if scope == 'out':
        return 'out'
    if scope == 'prep':
        return 'prep'
    if pct >= 20:
        return 'high'
    if pct >= 8:
        return 'mid'
    if pct > 0:
        return 'low'
    return 'none'


for m in M['modules']:
    E = json.load(open(f"{SITE}/content/exams/{m['id']}.json", encoding='utf-8'))
    past = [p for p in E['papers'] if p['kind'] == 'past']
    shares = defaultdict(list)
    seen = defaultdict(int)
    for p in past:
        got = defaultdict(float)
        total = 0.0
        for q in p['questions']:
            pts = float(q.get('pts') or 0)
            total += pts
            rub = [r for r in q.get('rubric') or [] if r.get('l') and r.get('pts')]
            rub_pts = sum(float(r['pts']) for r in rub)
            if rub and abs(rub_pts - pts) < 0.01:
                for r in rub:
                    for lid in str(r['l']).split(','):
                        got[lid.strip()] += float(r['pts']) / len(str(r['l']).split(','))
            elif q.get('lessons'):
                for lid in q['lessons']:
                    got[lid] += pts / len(q['lessons'])
        for lid in got:
            seen[lid] += 1
        for l in m['lessons']:
            shares[l['id']].append(100 * got.get(l['id'], 0) / total if total else 0)
    changed = bool(m.get('teacherChanged'))
    for l in m['lessons']:
        s = shares[l['id']]
        pct = round(sum(s) / len(s)) if s else 0
        lv = level(pct, l.get('scope'))
        basis = 'امتحان سابق واحد' if len(past) == 1 else f'{len(past)} امتحانات سابقة'
        if changed:
            basis += '، من الأستاذ السابق'
        l['chance'] = {'pct': pct if lv not in ('out', 'prep') else 0, 'papers': seen.get(l['id'], 0), 'n': len(past), 'level': lv, 'basis': basis}
    print(m['id'], [(l['id'], l['chance']['pct'], l['chance']['level']) for l in m['lessons']])

json.dump(M, open(f'{SITE}/content/modules.json', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
