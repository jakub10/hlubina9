# Seriál Hlubina 9 – jak se dělá díl

Nástroj v této složce udělá z jednoho scénáře hotové video na šířku (16:9, 1280 × 720).
Roboti, stanice, moře i světla jsou přímo ze hry (`../js/world.js`, `robots.js`, `sea.js`),
takže díl vypadá stejně jako hra.

**Přesuny:** roboti chodí po skutečných chodbách a rampách stanice (cesty hledá sama hra,
`js/data.js`). Dlouhou cestu nenatáčíme celou: někdo řekne, kam se jde, kamera roboty chvíli
sleduje (a oni si povídají), obraz ztmavne (`fade out`), roboti se přenesou (`jump`)
a obraz se rozsvítí už na místě (`fade in`). Střih je jen tam, kde je výslovně `"cut": true`.

**Skill pro agenty:** `hlubina9-serial` (návod krok za krokem, mapa míst a vzory kroků).
Příběh dosavadních dílů je v `PRIBEH.md`.

## Jak to funguje

```text
dily/dil01.json  ──►  nastroje/hlasy.py  ──►  vystup/dil01/zvuk.wav + timeline.json + scenar.md
   (scénář)          (hlasy ze Speko, hudba,         │
                      zvuky, cesty, časová osa)       ▼
                                       nastroje/natoc.js + studio.html + kamera.js
                                       (natočí snímky ve 3D a složí video)
                                                      │
                                                      ▼
                                       vystup/dil01/Hlubina9_dil01.mp4
```

1. **Scénář** (`dily/dil01.json`): postavy (vzhled jako v šatníku hry, hlas), kde kdo na začátku
   stojí (`start`) a kroky (`beats`) jeden za druhým.
2. **Hlasy** jsou nahrávky ze **Speko** ve složce `hlasy/`. Jméno souboru je otisk hlasu a textu,
   takže když změníš repliku, je potřeba nahrát ji znovu (nástroj napíše, která chybí a pod jakým jménem).
   K hlasu robota se přidá lehká kovová ozvěna, vysílačka zní jako z rádia.
   Hudba je kalimba v pentatonice (jako ve hře) a zvuky (alarm, jiskra, zvon…) se skládají synteticky.
3. **Cesty** (`nastroje/cesty.js`) volají hledání cest ze hry a vrátí body po půl metru i s výškou na rampě.
4. **Natáčení** (`nastroje/natoc.js`): otevře `studio.html` v Edgi nebo Chromu, vykreslí každý
   snímek a pošle ho do ffmpeg. Lucerna robota pulzuje podle toho, jak nahlas mluví.

Hlasy 1. dílu (Speko, zdarma z kreditu): Iskra = Milena, Šroubek = Jan, Ploutev = Marek,
Korál = Jana (Cartesia), Tlumič = Adrian, vypravěč = Daniel, hlas stanice = Grace (Soniox).

## Co potřebuješ nainstalovat (jen jednou)

- **Python 3** a v něm `pip install numpy scipy`
- **ffmpeg** – třeba `winget install ffmpeg`
- **Node.js** (už máš) a ve složce `serial`: `npm install`

## Výroba dílu

Ve složce `serial`:

```powershell
.\vyrob.bat dil01
```

Nebo po krocích:

```powershell
python nastroje\hlasy.py dil01                         # hlasy, hudba, cesty, časová osa
node nastroje\natoc.js dil01 --nahled 10,40,90         # pár obrázků na kontrolu
node nastroje\natoc.js dil01                           # celé video
```

**Náhled bez natáčení:** spusť ve složce `hlubina9` místní server (`npx serve .`)
a otevři `http://localhost:3000/serial/studio.html?dil=dil01`. Tlačítko přehraje díl se zvukem.

## Kroky scénáře

| Krok | Co udělá |
|---|---|
| `{ "say": "iskra", "text": "…" }` | robot mluví; kdo stojí blízko, otočí se k němu a kamera se k němu trochu natočí. `"cam": "none"` = kamera se nehne, `"radio": true` = mluví vysílačkou |
| `{ "walk": "ploutev", "to": [x, z, patro], "speed": 2.4, "delay": 0.5 }` | robot jde po cestě ze hry (i po rampách). Neblokuje, ostatní kroky běží dál |
| `{ "until": "ploutev" }` | počkat, až robot dojde (`"before": 2` = o 2 s dřív) |
| `{ "cam": { "pos": [x,y,z], "look": ["iskra", "koral"], "fov": 50 } }` | kamera stojí a dívá se na roboty (nebo na bod `[x,y,z]`), k novému místu dojede plynule |
| `{ "cam": { "follow": "sroubek", "look": ["ploutev"] } }` | kamera jde po stopách robota (vždy v chodbě, nenarazí) |
| `{ "cam": { "look": ["koral"], "dolly": 0.45 } }` | jen se otočit / přiblížit (0 až 0,8) |
| `"cut": true` v `cam` | tvrdý střih (jen když je opravdu potřeba) |
| `{ "wait": 1.5 }` | pauza v sekundách |
| `{ "face": "sroubek", "to": "iskra" }` | otočit se k robotovi, bodu `[x, z]` nebo na úhel |
| `{ "place": "Sonar" }` | nápis místa vlevo nahoře |
| `{ "music": "napeti" }` | nálada hudby: `klid`, `napeti`, `porada`, `zahada` |
| `{ "sfx": "alarm" }` | zvuk: `alarm`, `jiskra`, `vypadek`, `zapnuti`, `zvon`, `uder`, `napeti`, `hlas`, `duch` |
| `{ "blackout": true }` | výpadek proudu (tma, svítí jen lucerny), `false` = světla zpět |
| `{ "off": "ploutev" }` | robot zhasne (jiskra, lucerna zhasne, spadne) |
| `{ "signal": "ploutev", "at": [x, z, patro] }` | světlo zhaslého robota se objeví jako přelud (id `ploutev_signal`, může chodit) |
| `{ "emote": "iskra", "e": 1, "dur": 1.2 }` | gesto: 1 zamávání, 2 otočka, 3 blikání lucernou |
| `{ "card": "REMÍZA", "small": "…", "dur": 3 }` | velký nápis přes obraz |
| `{ "fade": "in" }` / `{ "fade": "out" }` | rozsvícení / ztmavení obrazu (na začátku, na konci a při přesunu) |
| `{ "jump": "iskra", "to": [x, z, patro], "look": [x, z] }` | robot je hned jinde (jen během tmy mezi `fade out` a `fade in`) |
| `{ "on": "ploutev" }` | zhaslý robot se znovu rozsvítí a postaví |
| `{ "hide": "koral", "bubbles": [x, y, z] }` | robot zmizí (odpluje), vyletí bublinky |
| v `start` pátý prvek `"off"` | robot je od začátku zhaslý |

**Souřadnice:** jedno políčko mapy jsou 2 m, střed stanice je `[0, 0]`. Patra: 0 = dolní,
1 = horní (výška 6 m). Místa z 1. dílu: sonar `[0, -13]` (1), skleněný tunel `z = 9`,
`x` od −13 do 13 (0), zvon na Můstku `[0, 9]` (1), skleník `[-21, -12]` (1), generátor `[22, 11]` (0).
Rampy jsou na `x = 11` (východní) a `x = -11` (západní).

Vzhled postav (`look`) jsou čísla ze šatníku: barva, světlo, kov, vzor, ozdoba, nálepka
(pořadí je v `js/config.js`).

## Pomocné příkazy (v pracovním prostoru Claude, Linux)

| Příkaz | Co dělá |
|---|---|
| `python3 nastroje/chybi.py dil04` | vypíše repliky bez nahrávky (rovnou jako dotaz pro Speko) |
| `python3 nastroje/uloz_hlas.py <wav> <hash>` | uloží nahrávku ze Speko pod správné jméno |
| `python3 nastroje/mezery.py dil04` | najde místa, kde se přes 5 s nemluví |
| `bash nastroje/nahled.sh dil04 10,30,50` | obrázky na kontrolu složené do `vystup/dil04/mrizka.jpg` |
| `bash nastroje/natoc_vse.sh dil04` | natočí celý díl ve dvou polovinách naráz a přidá zvuk |

## Poznámky

- Složka `serial` se nenahrává na web hry (je v `.vercelignore`).
- Natáčení na počítači s grafickou kartou trvá pár minut, bez ní déle.
