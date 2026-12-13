#!/bin/bash
# Pár obrázků z dílu na kontrolu kamer, složených do jedné mřížky.
# Použití: bash nastroje/nahled.sh dil04 10,25,40,55,70,85
# Výsledek: vystup/<díl>/mrizka.jpg (ten si prohlédni nástrojem Read)
set -e
D=$1; T=$2
cd "$(dirname "$0")/.."
# knihovny three + playwright (nainstalované v /root/three, viz skill)
export NODE_PATH=${H9_NODE:-/root/three/node_modules}
export THREE_DIR=$NODE_PATH/three
export CHROME_PATH=${CHROME_PATH:-/usr/bin/google-chrome}
rm -f vystup/$D/nahled_*.jpg
node nastroje/natoc.js $D --nahled $T > /tmp/nahled_$D.log 2>&1 || { tail -20 /tmp/nahled_$D.log; exit 1; }
cd vystup/$D
IN=""; N=0
for s in ${T//,/ }; do f=$(printf "nahled_%.1fs.jpg" $s); [ -f "$f" ] && IN="$IN -i $f" && N=$((N+1)); done
COLS=3; [ $N -le 4 ] && COLS=2
python3 - "$N" "$COLS" > /tmp/layout.txt <<'E'
import sys
n, c = int(sys.argv[1]), int(sys.argv[2])
print('|'.join('%s_%s' % ('+'.join(['w0'] * (i % c)) or '0', '+'.join(['h0'] * (i // c)) or '0') for i in range(n)))
E
ffmpeg -loglevel error -y $IN -filter_complex "xstack=inputs=$N:layout=$(cat /tmp/layout.txt):fill=black,scale=1500:-1" mrizka.jpg
echo "mrizka: vystup/$D/mrizka.jpg ($N obrazku, poradi po radcich: $T)"
