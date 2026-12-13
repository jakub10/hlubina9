#!/bin/bash
# Natočí celý díl (dvě poloviny naráz, je to rychlejší), spojí je a přidá zvuk.
# Použití: bash nastroje/natoc_vse.sh dil04
# Trvá dlouho (asi 15 s natáčení na 1 s videa), proto ho spouštěj na pozadí
# (Bash s run_in_background) a průběh sleduj: tail -c 80 /tmp/<díl>_a.log
# Hotovo je, když existuje vystup/<díl>/Hlubina9_<díl>.mp4
set -e
D=$1
cd "$(dirname "$0")/.."
# knihovny three + playwright (nainstalované v /root/three, viz skill)
export NODE_PATH=${H9_NODE:-/root/three/node_modules}
export THREE_DIR=$NODE_PATH/three
export CHROME_PATH=${CHROME_PATH:-/usr/bin/google-chrome}
OUT=vystup/$D
[ -f $OUT/timeline.json ] || { echo "Nejdriv spust: python3 nastroje/hlasy.py $D"; exit 1; }
N=$(python3 -c "import json,math;t=json.load(open('$OUT/timeline.json'));print(math.ceil(t['duration']*t['fps']))")
H=$((N/2))
rm -f $OUT/obraz_*.mp4 $OUT/Hlubina9_$D.mp4
node nastroje/natoc.js $D --cast 0 $H > /tmp/${D}_a.log 2>&1 &
A=$!
node nastroje/natoc.js $D --cast $H 99999 > /tmp/${D}_b.log 2>&1 &
B=$!
wait $A; wait $B
cd $OUT
printf "file 'obraz_0.mp4'\nfile 'obraz_%s.mp4'\n" $H > casti.txt
ffmpeg -loglevel error -y -f concat -safe 0 -i casti.txt -c copy obraz.mp4
ffmpeg -loglevel error -y -i obraz.mp4 -i zvuk.wav -c:v copy -c:a aac -b:a 192k -shortest -movflags +faststart Hlubina9_$D.mp4
rm -f obraz_*.mp4 obraz.mp4 casti.txt
echo "HOTOVO: $OUT/Hlubina9_$D.mp4 ($(ffprobe -v error -show_entries format=duration -of csv=p=0 Hlubina9_$D.mp4) s)"
