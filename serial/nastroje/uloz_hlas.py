# Uloží nahrávku ze Speko pod správné jméno do složky hlasy/.
# Použití: python3 nastroje/uloz_hlas.py <cesta_k_wav_ze_Speko> <hash>
# (cestu k wav vypíše Speko v odpovědi: "saved to /tmp/.../mcp-Speko-blob-....wav")
import os
import shutil
import sys
import wave

HLASY = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'hlasy')
src, h = sys.argv[1], sys.argv[2]
if len(h) != 16:
    raise SystemExit('Hash má mít 16 znaků (z chybi.py), dostal jsem: %r' % h)
with wave.open(src) as w:      # kontrola, že je to opravdu zvuk
    sec = w.getnframes() / w.getframerate()
os.makedirs(HLASY, exist_ok=True)
shutil.copy(src, os.path.join(HLASY, h + '.wav'))
print('ulozeno hlasy/%s.wav (%.1f s)' % (h, sec))
