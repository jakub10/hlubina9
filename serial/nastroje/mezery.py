# Najde v dílu dlouhá místa, kde nikdo nemluví (nudné chůze).
# Použití: python3 nastroje/mezery.py dil04   (po nastroje/hlasy.py)
# Mezera přes 5 s je chyba: zkrať ji přesunem ve tmě (jump) nebo dej robotům repliky během chůze.
import json
import os
import sys

SERIAL = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
name = sys.argv[1]
t = json.load(open(os.path.join(SERIAL, 'vystup', name, 'timeline.json'), encoding='utf-8'))
prev, bad = 0.0, 0
cards = [(c['t0'], c['t1']) for c in t['cards']]
for s in t['subs']:
    gap = s['t0'] - prev
    covered = sum(min(b, s['t0']) - max(a, prev) for a, b in cards if b > prev and a < s['t0'])
    if gap - max(0, covered) > 5:
        bad += 1
        print('MEZERA %.1f s pred %.1f s: "%s"' % (gap, s['t0'], s['text'][:50]))
    prev = s['t1']
print('Délka %.0f s, replik %d, dlouhých mezer %d' % (t['duration'], len(t['subs']), bad))
sys.exit(1 if bad else 0)
