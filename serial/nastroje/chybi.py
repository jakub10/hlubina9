# Vypíše repliky dílu, kterým chybí nahrávka ze Speko.
# Použití: python3 nastroje/chybi.py dil04
# Každý řádek je JSON: {"hash", "body"}. "body" se pošle beze změny do Speko audio.synthesize,
# výsledný soubor se pak uloží příkazem: python3 nastroje/uloz_hlas.py <cesta_k_wav> <hash>
import json
import os
import sys

sys.path.insert(0, os.path.dirname(__file__))
from hlasy import clip_key, HLASY, SERIAL  # noqa: E402

name = sys.argv[1]
ep = json.load(open(os.path.join(SERIAL, 'dily', name + '.json'), encoding='utf-8'))
missing = 0
seen = set()
for b in ep['beats']:
    if 'say' not in b:
        continue
    v = ep['cast'][b['say']]['voice']
    h = clip_key(b['text'], v)
    if h in seen or os.path.exists(os.path.join(HLASY, h + '.wav')):
        continue
    seen.add(h)
    missing += 1
    body = {'text': b['text'], 'intent': {'language': 'cs'}, 'voice': v['id'],
            'constraints': {'allowedProviders': {'tts': [v['speko']]}}}
    print(json.dumps({'hash': h, 'body': body}, ensure_ascii=False))
print('# chybí %d replik' % missing, file=sys.stderr)
