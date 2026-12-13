# Hlubina 9 — grafika a výtvarný směr 2.0

České implementační zadání pro Jakuba a Claude Code · 13. 12. 2026

Výchozí stav: [jakub10/hlubina9, revize 56e5944](https://github.com/jakub10/hlubina9/tree/56e5944cd80c4eb148ecce1b83808424fe4b5e37). Cesty v tomto dokumentu jsou relativní ke kořeni **Hlubiny 9**. Není to zadání pro projekt, ve kterém byl dokument vytvořen.

## 0. První zpráva pro Claude Code

Otevři v Claude Code repozitář `jakub10/hlubina9`, přilož tento soubor a zadej:

> Přečti místní CLAUDE.md, stav pracovního stromu a dokument HLUBINA9_GRAPHICS_2_0.md. Proveď pouze pilot Můstku podle kapitol 1–6. Nejprve pořiď výchozí snímky a měření, potom uprav výchozí Můstek, ověř výsledek a ukaž srovnání před/po. Neměň herní pravidla, cizí rozpracované změny ani ostatní místnosti. Pokud něco nemůžeš změřit, označ to jako neověřené. Neprováděj deploy, push ani automatický commit. Po pilotu se zastav a počkej na Jakubovo hodnocení. Kapitoly 7–10 jsou plán, ne pokyn k okamžité implementaci.

**Rozhodnutí po pilotu:** Jakub si vybere „ponechat“, „upravit“ nebo „nepokračovat“. Nejde o hlasování, zda nový obrázek více svítí. Rozhoduje, jestli se ve stanici lépe vyzná, pozná roboty a chce v ní hrát.

## 1. Výtvarný cíl

**Devět set metrů pod hladinou. Uvnitř teplo používané výzkumné stanice, za okny studená voda.** Robot s lucernou a třemi nohami má být tím prvním, čeho si hráč všimne při setkání. Prostředí vypráví, k čemu místnost slouží. Nemá soutěžit s hráči o pozornost.

Na Můstku má hráč po startu před sebou čitelnou osu pohledu: **jižní otvor → zvon → severní otvor → průchod k Sonaru**. Není to přímá pěší trasa, otvory se obcházejí. Dvě modré konzole po stranách průchodu vytvoří jeden rozpoznatelný celek. Z bočních dveří hráč pozná stejnou místnost podle dvojitého pruhu na zábradlí. Po otočení směrem k moři zůstane výhled volný. V místnosti není nový úkol ani předmět ke sbírání.

### Hierarchie obrazu

1. **Hra:** silueta a barva robota, lucerna, aktivní oprava, značky úkolů, výstraha. Nejvyšší lokální kontrast.
2. **Orientace:** zvon, otvor, průchody, obrys konzolí. Poznatelné i bez záře, podle tvaru i zmenšené na telefon.
3. **Atmosféra:** plech, patina, spoje, odrazy. Při pohledu z druhého konce místnosti má drobná kresba splynout, ne blikat.

### Paleta Můstku

Barvy jsou sRGB vstupy pro jednotlivé díly, nikoli požadované hodnoty pixelů po osvětlení. Pro `add()` použij číselný hex, nikoli CSS řetězec. Neprováděj druhý převod sRGB do lineárního prostoru.

| Účel | Barva | Provedení |
|---|---|---|
| Zadní plocha přístroje | `#142B38` | neprůsvitný `matte`, jen uvnitř rámečku |
| Odřená hrana | `#708995` | `metal`, úzké boční lišty |
| Konstrukce | `#334D5D` | `metal`, širší než svítící vložka |
| Identita Můstku | `#8AB8FF` | stávající barva oblasti; zachovat i na mapě |
| Světlejší odečet | `#ACD9EA` | `glow`, počáteční `boost` 0,65–0,9 |
| Teplá lampa | `#FFD2A0` | existující `WARM`, ne nový zdroj |
| Akce a nebezpečí | stávající zlatá a červená hry | nepoužívat na neaktivní dekorace |

Na pilotu neměnit globální materiály. Pokud bude v dalších etapách nutný nový materiál, nejdřív srovnat se stávajícím pod stejnou lampou. Pro lakovaný plech začít s `roughness 0.55–0.75`, `metalness 0.15–0.35`; pro obnaženou hranu `0.32–0.48` a `0.65–0.85`. Parametry platí jen pro fyzikálně stínovaný materiál, ne pro `MeshBasicMaterial`. Nezavádět nový materiál pro každý odstín.

## 2. Co už funguje a co chránit

Starší snímky z recenze revize `fa57fbf` nejsou měřítko pro „před“. Novější verze má odlišné nasvícení. Nejprve porovnej skutečné symboly s tabulkou; pokud se změnily, uveď rozdíl v protokolu a respektuj novější řešení.

| Soubor / symbol | Stav na referenční revizi | Závazek pro pilot |
|---|---|---|
| `index.html` | Three.js 0.160.0, import mapa, skripty sdílejí `H9` | bez změny závislostí, importů a sestavení |
| `js/world.js` → `H9.buildWorld`, `add`, `flush` | díly se dávkují podle zóny, geometrie a materiálu | statické díly přidat před prvním `flush()`, ne samostatný mesh pro každý šroub |
| `buildShell`, `corners` | `aAo` ztmavuje hrany panelů a podlah | nepřepisovat shader ani `onBeforeCompile`, nevynechat poslední parametr `ao` v původních voláních |
| `world.update`, `power`, `pool` | čtyři skutečná světla se přemisťují k nejbližším lampám; `M.glow` reaguje na výpadek | nezvyšovat počet světel, neměnit základní jas ani přechod výpadku |
| `js/game.js` → `reflections`, `H9.start` | vlastní odrazy přes PMREM, ACES, expozice 1,08, bloom 0,26 / 0,5 / 0,95 | neměnit globální expozici, mlhu, záři, baterku ani odrazy kvůli jedné místnosti |
| `QUALITY`, `adaptQuality`, `resize` | úrovně 0–2 s kompozicí, 3–5 přímé vykreslení | motiv musí fungovat bez postprocessingu; nevynucovat kvalitu hráči |
| `js/robots.js` → `H9.makeRobot`, `shade`, `solid`, `setGhost` | měkký stín je součástí modelu; pohyb nohou, svit a emoce už existují | nepřidávat další stín, obrys ani světlo vázané samostatně na pozici hráče |
| `js/data.js` → `DEF_AREAS`, `edges`, `BELL`, `SPAWNS` | topologie, překážky a místa interakce | pouze číst; žádné nové překážky, změny kolizí ani navigace |
| `js/sea.js`, `js/sim.js`, `js/room.js` | cíle skenování, pravidla, stav místnosti | neměnit; výtvarné detaily nesmí měnit simulaci |

**Povolený produkční soubor pilotu: `js/world.js`.** Mimo něj jen lokální výstupy měření a případně poznámka v dokumentaci Hlubiny. Pokud je pro zamýšlený efekt nutná změna globálního vykreslování, vynech efekt a napiš proč. Nepřidávej přepínač do hráčského menu. Bez nových obrázků, generativních služeb, externích fontů a stažených modelů.

## 3. Výchozí měření A

Vše spouštěj v kořeni Hlubiny, nikoli v jiné aplikaci. Použij současnou pracovní kopii včetně případných necommitnutých změn. Zachovej si výchozí diff pro odlišení své práce. Pro srovnání není nutné vracet větev na starší commit.

```powershell
git status --short
git rev-parse HEAD
node --version
node tests/run.js
```

Zkontroluj, že název výstupní složky je nový. Stejnou relaci PowerShellu ponech otevřenou pro měření B.

```powershell
$out = Join-Path $env:TEMP ("hlubina9-pilot-" + (Get-Date -Format "yyyyMMdd-HHmmss"))
New-Item -ItemType Directory -Path $out | Out-Null
foreach ($i in 1..3) {
  $dir = Join-Path $out "A$i"
  New-Item -ItemType Directory -Path $dir | Out-Null
  node tools/vykon.js . "$dir" 2>&1 | Tee-Object -FilePath "$dir.log"
  if ($LASTEXITCODE -ne 0) { throw "Nedokončené měření A$i" }
}
```

`tools/vykon.js` spouští vlastní Chrome/Edge na Windows. Případně nastav `CHROME_PATH` na instalovaný prohlížeč. Spouštěj postupně, nástroj sdílí profil. Pokud prohlížeč nebo Three.js nenaběhne, odděl chybu prostředí od chyby hry. Nezapisuj nulu jako chybějící měření. Nepoužívej zapnutý úsporný režim pro jednu polovinu srovnání a napájení ze sítě pro druhou.

Nástroj testuje šest pohledů, deset robotů, zámek kvality 1 a 3, 12 zahřívacích a 30 měřených snímků. Pro každé místo a kvalitu vezmi medián tří hodnot `ms`, zvlášť počet kreslení a trojúhelníky, pokud je nástroj vypisuje. `readPixels` čeká na GPU; výsledek je srovnávací test, nikoli reálné FPS telefonu. Nástroj nehází chybu při každém varování, přečti i konec logu. Zapiš GPU, prohlížeč a rozlišení. Software renderer nesrovnávej s GPU.

### Ruční referenční pohledy

Spusť lokální server `python -m http.server 5190 --bind 127.0.0.1`, otevři `http://127.0.0.1:5190/index.html#debug&shadery`. Použij sólo kolo na výchozí mapě, ne veřejnou místnost. Stejné zorné pole, rozlišení, režim kamery a čas po náběhu světel před i po změně. Odlišuj snímky s roboty od pohledu bez nich. Živé kolo není pixelově deterministické.

| Záběr | Patro, buňka X/Z, yaw, pitch v radiánech | Kontrolní otázka |
|---|---|---|
| A – nástup | `1, 15, 17.5, 0, -0.1` | Vidím zvon, zábradlí a otvor mezi konzolemi? Shodné s `PLACES` v nástroji. |
| B – od Sonaru | `1, 15, 10, 3.14159, -0.12` | Je hrana šachty jasná i zezadu? Není zakrytý výhled k moři? |
| C – od Kajut | `1, 11, 14, -1.5708, -0.08` | Rozeznám Můstek z boku? Nezakrývá značení roboty? |
| D – od Dílny | `1, 19, 14, 1.5708, -0.08` | Vidím průchozí cestu kolem zvonu bez falešných šipek? |

Souřadnice jsou v buňkách, nikoli v metrech. Tyto čtyři body byly na referenční mapě ověřeny přes `d.blocked` s poloměrem 0,35 m. Pro opakovatelný laboratorní záběr lze v **dočasné lokální kopii měřicího nástroje** doplnit B–D do `PLACES` v uvedeném formátu, přitom vždy předávat kořen hry jako první argument. Použij stejnou kopii pro A i B. Šest původních míst zachovej; jejich průměr neporovnávej s průměrem rozšířené sady. Zmrazené kolo nástroje není test hratelnosti.

## 4. Implementace Můstku

### 4.1 Geometrie a rozsah

- Výchozí `bridge`, patro 1, rozsah `[10,20) × [9,19)` v buňkách. `d.CELL = 2 m`, `d.wx(c) = (c−15) × 2`, `d.wz(c) = (c−9.5) × 2`. Podlaha `d.baseY(1)`, ve výchozí stanici 6 m. Používej funkce, ne vlastní přepočty.
- Obdélník není celá podlaha. Oba otvory mají stejné ID `hole`: severní `[12,18) × [11,13)` a jižní `[12,18) × [15,17)`. Nevybírej je jediným `find()`. Pro práci s dlaždicemi rozhoduje `d.cell(1,x,z) === 'bridge'`. Nic nepokládat přes otvor, rampu nebo výtah.
- Zvon je na `wx(15), wz(14)` neboli světově X = 0, Z = 9 m. Nástupní místa leží v jižní části. Nezastavět střed ani místo pro deset robotů.
- Severní stěna: `wz(9) = −1 m`; průchod k Sonaru od X = −2 do +2 m. Stávající `screen(1, 'n', 9, 12, ...)` a `screen(1, 'n', 9, 18, ...)` mají středy X = −6 a +6 m. Obě místa mají plnou stěnu. Zachovat rozměry obrazovek 2,4 × 1,2 m i střed 1,9 m nad podlahou.
- Nevybírat oblast podle názvu „Můstek“: stejný název používá vlastní mapa. Statickou výzdobu volat jednou u původních dvou `screen` v sekci horního patra se `zone === 'station'`. `flush()` tuto zónu uloží do `groups.base`. Nevolat při každém `world.loadMap()` ani ze smyčky `update`.

### 4.2 První průchod: dvě konzole jako jeden přístroj

**Výsledek:** na severní stěně se z dálky rýsují dvě tmavé vodorovné konzole s dvojicí krátkých světle modrých rysek směřujících ke středu. Mezi nimi zůstává čitelný volný otvor. Zblízka jsou vidět hrany plechu. Žádné čitelné falešné statistiky, jména nebo poloha hráčů.

1. Zachovej oba existující `screen()` a jejich osm sloupců, nejprve uprav pouze jejich barvu nebo bezprostřední okolí. `screen()` spotřebovává `rnd()`; nepřidávej náhodná volání a neměň počet sloupců. Jinak se mohou změnit následující dekorace jinde ve stanici.
2. V lokálním pomocníkovi `bridgeTrim()` použij pro každý střed `(mid, dir)` dvojice `[12, 1]`, `[18, -1]`. `dir` znamená směr ke středu ve světové ose X. Pozice podle stávajícího `onWall('n', 9, mid, offset)`. Rozměry `add` jsou v metrech; `mid` je v buňkách.
3. Nejprve udělej horní a spodní lem. Stávající rámeček je široký 2,58 m a vysoký 1,38 m. Nové lemy šířky 2,70 m, výšky 0,06 m a hloubky 0,07 m vystřeď ve výškách `1.9 ± 0.73` m. Normálový posun od stěny přibližně 0,17 m. Nezastiň plochu obrazovky.
4. Na vnitřní straně každého displeje přidej dvě samostatné vodorovné rysky délky 0,44 a 0,28 m. Společný začátek 1,40 m od středu displeje, rozestup středů 0,17 m. Orientovat dovnitř, nikoli jako šipku. Podlož je tmavou deskou vysokou 0,46 m a širokou 0,64 m. Zbytková vzdálenost od otvoru je přes 1,9 m. Rysky nesmí vypadat jako tlačítko.
5. Vytvoř první snímek. Když je dvojice displejů příliš jasná, sniž pouze jejich lokální jas: přidej do `screen` poslední volitelný násobitel `gain = 1` pro všechny jeho svítící části, na Můstku začni na 0,8. Ostatní volání musí mít stejné výsledky jako předtím. Neměň globální `M.glow`.

Orientační výřez pro **jednu** desku a její rysky uvnitř pomocníka; před použitím ověř skutečné jméno a dosah `onWall`. Nejde o další samostatné volání vedle stejného motivu:

```js
const b = d.baseY(1);
const p = onWall('n', 9, mid, 0.17);
add('box', 'matte', p.X + dir * 1.64, b + 1.9, p.Z,
    0.64, 0.46, 0.07, 0x142b38, 0, p.ry);
const face = onWall('n', 9, mid, 0.22);
for (const [dy, width] of [[0.085, 0.44], [-0.085, 0.28]]) {
  add('box', 'glow', face.X + dir * (1.4 + width / 2), b + 1.9 + dy, face.Z,
      width, 0.045, 0.016, 0xacd9ea, 0, face.ry, 0, 0.8);
}
```

Ověř zblízka, že rysky neleží uvnitř podkladu ani se netřepou při pohybu. Pokud detail z dálky splyne, uprav nejprve jeho tloušťku a rozestup, ne svítivost. Při pohledu ze Sonaru nesmí být vidět skrz stěnu.

### 4.3 Druhý průchod: šachta a orientace z boku

Použij už existující větev `e.kind === 'rail'` v `buildShell(custom)`. Před změnou si vypiš skutečné hrany šachty a jejich sousedy; neodvozuj je z názvu pro hráče. Jen výchozí patro 1 u otvoru Můstku. Pokud konkrétní hrana neexistuje, nepřidávej vlastní zábradlí.

```powershell
node -e "const d=require('./js/data.js'); console.table(d.edges.filter(e=>e.L===1 && e.kind==='rail'))"
```

- Změň odstín horního kovového madla jen u vybraných hran na tlumenou modrošedou odvozenou z `#8AB8FF`. Ponech výšku a celý objem. Průhledné sklo ani `renderOrder` neměň.
- Na vybraných koncových dílech zopakuj dvojici rysek z konzolí jako **nesvítící** kovové objímky. Čtyři páry celkem: po jednom na obou koncích každého otvoru u příčné cesty se zvonem. V referenčních datech jsou to svislé hrany v půdorysu s X = ±6 m a středem Z = 6 nebo 12 m. Ověř `!custom`, `e.L === 1`, `e.vertical` a sousedy `bridge` a `hole` v libovolném pořadí. Počáteční rozměr objímky podél madla 0,08 m, celková výška 0,085 m, hloubka 0,12 m; rozteč 0,16 m. Ověř rozměry proti aktuálnímu madlu.
- Použij střed hrany a jednotkovou tečnu `(x1−x0,z1−z0)/délka` pro rozložení objímek, stejný `ry` jako madlo. Konce vybírej podle geometrie otvoru, ne podle pořadí v poli. Nepřekrývej sloupky. Nezvětšuj kolize. Nepoužívej vodorovné plochy nad celou podlahou.
- Zkontroluj pohled přes sklo na spodní patro. Při zhasnutí musí zůstat význam hrany patrný tvarem. Překáží-li objímky, nejprve je odstraň, neřeš to zvýšením jasu.

### 4.4 Třetí průchod: ubrat rušivé detaily

Srovnej nástupní pohled se snímkem A v šířce 390 px. Pokud oko přitahují nejprve displeje a ne roboti, ztlum rysky nebo vypusť část lemů. Pokud místnost vedle Sonaru působí stejně, zvýrazni dvojitý motiv tvarem, nikoli dalším hologramem. Holografická koule je znak Sonaru. Nezaváděj částice, pohybující se paprsky, pohyb kamery ani blikání. Tyto změny by ztížily posouzení pilotu.

## 5. Ověření B a podmínky přijetí

```powershell
node --check js/world.js
node tests/run.js
git diff --check
git diff --stat
foreach ($i in 1..3) {
  $dir = Join-Path $out "B$i"
  New-Item -ItemType Directory -Path $dir | Out-Null
  node tools/vykon.js . "$dir" 2>&1 | Tee-Object -FilePath "$dir.log"
  if ($LASTEXITCODE -ne 0) { throw "Nedokončené měření B$i" }
}
```

### Rozpočty pro tento pilot, ne naměřené vlastnosti hry

| Veličina | Cíl | Co dělat při překročení |
|---|---|---|
| Nová světla, textury, průchody postprocessingu | 0 / 0 / 0 | vrátit se k existujícím prostředkům |
| Nové statické díly | nejvýše 24 `box` instancí, tedy nejvýše 288 přidaných trojúhelníků při standardní krabici | ubrat objímky nebo lišty |
| Kreslení scény | očekávání +0 při použití existujících dávek; prošetřit každý opakovatelný nárůst | zkontrolovat `zone`, geometrii a materiál |
| Čas snímku v ms | pro Můstek i kontrolní místa při Q1 a Q3 prošetřit zhoršení větší než `max(0,5 ms; 5 % původního času)` | zopakovat za shodných podmínek, odlišit rozptyl a regresi |
| Stabilita | žádná nová chyba konzole ani shaderu, bez růstu počtu objektů po opakovaném návratu | prověřit, zda se díly nestaví při každém načtení |

Kritéria nejsou důvod měnit měřicí nástroj nebo oslabovat testy. Při rozdílných bězích uvést všechny hodnoty. `frustumCulled = false` u dávky znamená, že geometrie může stát výkon i mimo Můstek. Kontrolní místnosti proto měř také.

### Ruční kontrolní seznam

- [ ] **Normální hra:** z nástupu dojít ke zvonu, obejít šachtu oběma směry, projít do Sonaru, Kajut i Dílny a vrátit se. Bez zadrhnutí, falešné akce či blikání povrchů.
- [ ] **Porucha:** v tréninku se sabotérem vyzkoušet výpadek, baterku, obnovení proudu a navigaci při zaplavení. Místnost při výpadku neztmavla proti A, dekorace nesvítí naplno, navigační šipky mají přednost.
- [ ] **Viditelnost:** první i třetí osoba, dva roboti před displejem, pohled přes šachtu, zvon a porada. Žádná dekorace se netváří jako hráč, perla nebo úkol.
- [ ] **Izolace:** výchozí stanice → přípravna → vlastní „Malá stanice“ → přípravna → výchozí stanice, třikrát. Nové díly pouze na původním Můstku a právě jednou. Zkontrolovat i panoráma v menu.
- [ ] **Kvalita:** porovnat Q1 se září a Q3 bez ní. Zkusit Q5 na zmenšeném pohledu. V `#debug` lze po startu použít `H9.debug.lockQuality(5)`; zámek zrušit novým načtením stránky. Neupravovat produkční výchozí úroveň.
- [ ] **Zařízení:** 1366 × 768 myš, 390 × 844 a 844 × 390 dotyk. Na skutečném telefonu, je-li dostupný, dvě minuty pohybu a otáčení. Oddělit emulátor a telefon. Starší problém s přetékajícím HUD zapsat zvlášť, neřešit ho potají v pilotu.
- [ ] **Hráčský test:** bez ukázání názvu místnosti se zeptat „Kde jsi? Kudy k Sonaru? Co je tu použitelné?“ Nechat hráče ukázat, co ho zmátlo. Zapsat odpovědi bez jmen.

## 6. Co odevzdat a kde se zastavit

Předlož nejprve jednu dvojici ze stejného místa A/B bez ořezu. Pak pohled z boku, výpadek a mobil. V každé dvojici stejná kvalita a měřítko, žádné dodatečné zvýraznění barev. Připoj adresář s originály. Nevkládej velké snímky do repozitáře bez domluvy.

```text
Revize a výchozí lokální změny:
Co se změnilo / nezměnilo:
Soubory a cesta k obrázkům:
GPU, OS, prohlížeč, rozlišení:
Místo | Q | ms A1/A2/A3 | ms B1/B2/B3 | medián A→B | změna % | kreslení A→B
Testy před / po:
Ruční kontroly: prošlo / neprošlo / neověřeno:
Co bylo při hraní matoucí:
Co případně zjednodušit:
Rozhodnutí pro Jakuba: ponechat / upravit / nepokračovat
```

Pokud pilot neprojde, upravuj jen vlastní nové díly v opačném pořadí: objímky → jas displejů → rysky → lemy. Nesmazat původní `screen()` ani cizí změny. **Tady první úkol končí.**

---

## 7. Další místnosti — až po výběru směru

Každá etapa začíná porovnáním se skutečnou mapou a jednou větou o tom, podle čeho má být místnost poznat. V jedné změně uprav nejvýše dvě místnosti. Měř vždy stejný pohled před a po. Nezasahuj do editorových map podle textu názvu. Použij stávající vybavení jako dominantu, nepřidávej druhé stejné zařízení.

| Pořadí / ID | Motiv a paleta | První konkrétní změna | Jak poznat úspěch |
|---|---|---|---|
| 1 `sonar` · Sonar | kruhy, `#39D0FF` | sladit obroučky stolu a severní panely s existující koulí; zachovat jeden hologram | nezaměňuje se s dvojitými ryskami Můstku; bez falešných kontaktů |
| 1 `gen` · Generátor | žebra, `#FFF07A`, tmavá ocel | zvýraznit kryt stávající turbíny třemi pevnými žebry; jas podle `power` | i při výpadku je poznat opravný pult, neplést s aktivní šipkou |
| 2 `green` · Skleník řas | oblouky, `#5DFFA0` | odlišit nosníky a opakovat siluety listů u záhonů | rostliny nepřekážejí pohledu přes chodbu |
| 2 `pumps` · Čerpadla | párové trubky, `#4F9DFF` | dvě barevně oddělené příruby u existujícího rozvodu | hráč při záplavě rozezná cíl bez falešných ventilů |
| 3 `aqua` · Akvárium | skleněné rámy, `#2EE6D6` | ztmavit lem nádrže, ne sklo; zachovat čistý střed pohledu | běžná i vzácná ryba se dá zaměřit |
| 3 `samples` · Sklad vzorků | kazety, `#B58CFF` | tři rytmicky rozmístěné štítky na existující polici | viditelně jiný než Akvárium, nic nepřipomíná perlu |
| 4 `cabins` · Kajuty | měkké obdélníky, `#FF9ECB` | teplý lem stávající lampičky a malé osobní předměty na stole | působí obydleně, stále čitelné barvy robotů |
| 4 `workshop` · Dílna | perforace, `#FFD84D` | opakovat motiv otvorů na zadní desce existujícího stolu | žádný dekorativní předmět nevypadá jako sběratelný |
| 5 `dock` · Dok ponorky | široká pásma, `#FFB45C` | dva kontrastní pásy na nosnících, nikoli šipky na podlaze | hráč nezamění pásy za navigaci |
| 5 `airlock` · Tlaková komora | příruby, `#FF7A66` | matná obruba stávajícího zvonu, bez poplašného blikání | nezaměňuje se zvonem na poradu |

**Chodby až nakonec:** použít motiv cíle těsně u příslušných dveří, nikoli barevnou stopu přes celou mapu. Pevné značení nesmí soupeřit s `world.setTrail()` při opravě. U rozcestí ověř oba směry. Systém pro vlastní mapy řešit samostatně, bez změny formátu map kvůli pilotu.

## 8. HUD a první minuta — samostatné zadání

Začni chybou, ne výměnou skinu. `index.html` ponechává sémantické prvky; styly jsou v `style.css`, vykreslení v `js/game.js`. Nové texty česky, ikony ze `js/icons.js`. Překontroluj pozdější pravidla CSS se stejným selektorem, zejména dotyková a nízká okna.

### H1 · Úkoly, které se vždy vejdou

1. Reprodukuj 844 × 390, Posádka, 8 a 10 úkolů, rozbal `#tasks`. U starší revize panel končil na y = 454. Změř dnešní `getBoundingClientRect()` pro `#tasks`, `summary`, `ul`, `#stick`, `#actions`. Při skrytém joysticku nevyhrazuj jeho prostor.
2. Nech `summary` pevně viditelné. V otevřeném stavu omez dostupnou výšku od horního okraje seznamu po horní okraj joysticku minus 12 px, pouze při vodorovném překryvu. Jinak použij dolní bezpečnou oblast. Začni CSS proměnnými společnými s polohou joysticku, `100dvh` s náhradou `100vh` a `env(safe-area-inset-bottom)`. Nevytvářej měření layoutu v každém snímku.
3. Posouvej pouze `ul` s `overflow-y:auto`, `min-height:0`, `touch-action:pan-y` a `overscroll-behavior:contain`. Nezobrazuj obsah zavřeného `details`. Pokud zbývá méně než prostor pro dvě položky, nabídni čitelný větší panel s návratem, nikoli desetipixelové písmo.
4. Ověř poslední položku, změnu orientace s otevřeným seznamem, posun prstem bez otáčení kamery, klávesnici a nerušený joystick. V `drawTasks()` použij existující `tasks()` i v poslední větvi místo duplicitního mapování.

### H2 · Akce a schopnosti

- V `ACTIONS`, tvorbě tlačítek a `updateHud()` odděl název, klávesu a čas. Na dotyku „Dron · 8 s“, na klávesnici „Dron [G] · 8 s“. Po skončení čekání zmizí čas, ne název. Dlouhé názvy nejvýše na dva řádky. Skutečný obsah musí zůstat v DOM, ne pouze v CSS.
- Zachovej tlačítko, jeho posluchač, `disabled` a výrazný stav dostupnosti. Při změně struktury odstraň závislost na `lastChild.textContent`; aktualizuj konkrétní pojmenované části pouze při změně. Při přepnutí vstupního zařízení nesmaž zaměření klávesnice.
- Kruhové odpočítávání přidej pouze tam, kde je známá skutečná délka i zbývající čas. Normalizuj `remaining / duration` na 0–1, při nulové nebo neznámé délce nech pouze číslo. Nekresli další smyčku. Využij aktualizaci HUD přibližně po 120 ms. Sekundy neoznamuj čtečce každým snímkem.
- Pro dotyk mířit na plochu aspoň 48 × 48 CSS px. Zkontroluj nejdelší názvy, osm akcí, 390 × 844, 844 × 390 a 320 × 568. Aktivní popis má čitelný kontrast nad světlým oknem i tmavou stěnou. Při `prefers-reduced-motion` bez pulzování.

### H3 · Role, odchod a nácvik

- Znovuotevření popisu vlastní role nesmí opakovat start kola, měnit cooldown ani ukazovat cizí role. Využít existující data a oddělit vyplnění obsahu od pětisekundového úvodu. Na dotyku radit názvem tlačítka, ne pouze klávesou.
- Trvale dosažitelné menu „Pokračovat / Moje role / Zvuk / Odejít“. Esc nejdřív zavírá vrchní dialog, potom menu. Při otevření ukončit aktivní pohyb a otáčení, po zavření obnovit ovládání i fokus. Odchod přes existující `leave()`, hostiteli vysvětlit dopad. Online čas běží dál. Skutečná pauza sólo vyžaduje samostatný návrh časování, v první změně ji neslibovat.
- Dobrovolný „První ponor“ jen v sólo režimu posádky. Vybrat jeden skutečně přidělený nesplněný úkol podle délky dostupné cesty, ne přes zeď vzdušnou čarou. Nabídnout „Ukázat na mapě“ a „Přeskočit“. Při poruše má oprava přednost, při rušení neodkrývat skrytou mapu. Odměny ani pravidla neměnit.
- Samostatná oprava textů na vlastních mapách: `H9.SABOTAGE` a větev rušení v `drawTasks` nesmí napevno odkazovat na Generátor, Čerpadla a Sonar. Název brát ze stejného `d.byId[fix.area].name` jako `drawGuide`. Ověřit „Malá stanice“: Laboratoř, Strojovna, Dílna; po přejmenování se mění hlášení i navigace. Zachovat klíče poruch a oddělit tuto změnu od grafiky.

## 9. Roboti, moře a menu — volitelné experimenty

**R1 · Osobnost robota.** V `H9.makeRobot().animate(dt, speed, emote)` nejprve zkus jediný drobný náklon ve stoje: ±0,025 radiánu, perioda 4–6 s. Plynule stáhnout s rychlostí, nepřepisovat současný pohyb nohou, emoce ani klobouky. Nekumulovat úhel každý snímek. Při omezeném pohybu vypnout. Nepřidávat automatické reakce na jiné hráče. Ověřit nehybnost nohou, zhaslý model, ducha, přelud, deset robotů a převlékání. Bez nového bodového světla pro každý model.

**R2 · Hlavní menu.** Nejdřív vyzkoušet zmenšení maximální velikosti titulku podle šířky karty, aby „Hlubina 9“ držela pohromadě i při 1366 × 768 bez ořezu. Pak samostatně prototyp jednoho vlastního robota vpravo v existující scéně. Nepřidávat další WebGL renderer. Spravovat životní cyklus podobně jako náhled v šatníku, nesdílet měnitelný model s hráčem v kole. Ověřit 20 návratů do menu bez růstu objektů, průchod klávesou Tab a mobil bez zakrytí tlačítek. Na malém displeji má „Hrát s boty“ přednost před modelem.

**O1 · Vzdálený oceán.** V `js/sea.js` nejprve zmapuj `loadMap`, `update` a `target`. Doplň maximálně jednu vrstvu vzdálených siluet mimo interaktivní seznam. Musí být vizuálně odlišná od fotografovatelných tvorů, nezakrývat cíl a nepřidávat odměny. Vlastní deterministická fáze bez spotřeby herního RNG. Hlubina nemá vypadat jako prosluněné mělké moře; odlesky jen v dosahu umělých lamp. Při Q3–Q5 a omezeném pohybu vrstvu vypnout bez opakované tvorby objektů. Ověřit sken, vzácnou rybu, pozorovací modul a změnu mapy.

**O2 · Detail materiálu.** Až pokud hráči stále popisují povrchy jako plast: jedna procedurální opakovatelná textura přes existující `canvasTex`, nejdřív 256 × 256. Barevná mapa v sRGB, datová mapa drsnosti bez sRGB. Nevytvářet textury v `update`. Kontrolovat švy, třpyt při pohybu, odraz a čas prvního snímku. Nevyměnit společný materiál celé stanice pro lokální pokus.

## 10. Jak pokračovat s Claude Code

Vždy zadej jen jeden balíček a přilož schválený snímek. Příklad:

> Můstek je schválený. Proveď pouze první dvojici z kapitoly 7: Sonar a Generátor. Zachovej pravidla světla z kapitoly 2. Připrav vlastní stejné pohledy před a po včetně výpadku, porovnej Q1 a Q3 podle kapitoly 5, zkontroluj původní Můstek a vrať protokol podle kapitoly 6. Žádné další místnosti, HUD ani nasazení.

> Proveď pouze H1 z kapitoly 8. Nejprve ukaž měření před změnou, potom snímek s poslední úlohou po posunutí a kontrolu joysticku na výšku i na šířku. Neměň 3D scénu ani herní pravidla. Popiš, co je ověřeno na telefonu a co jen v emulaci.

Pro každou další etapu respektuj aktuální `CLAUDE.md` Hlubiny. Pokud pozdější schválená úprava změní skripty v `index.html`, postupuj podle místního návodu pro `node tools/vercel-config.js` a znovu spusť testy. Pro samotný pilot to není potřeba. O nasazení vždy rozhoduje vlastník projektu zvlášť.
