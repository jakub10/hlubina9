# Hlubina 9 – pokyny pro Claude

3D hra v prohlížeči na odhalování sabotéra, pro jednoho hráče i online.
Co má umět, popisuje [PRD.md](PRD.md). Texty ve hře i komentáře jsou **česky**.

## Nejdůležitější pravidla

1. **Vlastní hra.** Nepřidávej mapy, postavy, názvy, grafiku ani zvuky z jiných her,
   ani mírně upravené. Roboti mají lucernu místo hlavy a tři nohy.
2. **O pravidlech rozhoduje jen hostitel** (`sim.js`, `room.js`). Klient posílá přání,
   nikdy výsledek. Nová akce = kontrola v `Sim.input()` + test, že ji nejde zneužít.
3. **Neposílej nic navíc.** `slow(id)` a `fast(id)` obsahují jen to, co daný hráč smí vědět.
   Role, hlasy, zhaslé roboty a přeludy nesmí prozradit ani název pole nebo události.
4. **Data ze sítě jsou nedůvěryhodná na obou stranách.** Používej `cleanText`, `cleanChat` (chat), `cleanLook`
   a `cleanSettings`, u čísel `Number.isFinite` a u klíčů z cizích dat `Object.hasOwn`.
5. **Text od hráčů vypisuj jen přes `textContent`**, ne přes `innerHTML`.
6. **Žádné smajlíky (emoji).** Všude se používají ikony z `icons.js`: v HTML `<i data-ic="jméno">`,
   v kódu `H9.icon('jméno')` nebo `H9.iconText(...)`, na plátně `H9.drawIcon(...)`. Nová ikona =
   řádek v `ICONS` (mřížka 24 × 24, části začínající `!` se vyplní).
7. **Funkce hostitele** (`setSettings`, `launch`, `toLobby`, vyhození hráče)
   nikdy nepřipojuj k `Room.message()`.

## Soubory

| Soubor | Co dělá | Prohlížeč | Node |
|---|---|:-:|:-:|
| `js/data.js` | mapa, kolize, viditelnost, hledání cest, důležitá místa | ✓ | ✓ |
| `js/config.js` | role, nastavení, předvolby, vzhled, čištění dat, rozdání rolí | ✓ | ✓ |
| `js/catalog.js` | **obsah na úpravy:** obchod, odměny za fotky, pravidla odměn, mořská zvířata | ✓ | ✓ |
| `js/sim.js` | pravidla kola, boti, schopnosti, porady, pohledy hráčů, záznam kola pro přehrání (`rec`, `replay()`) | ✓ | ✓ |
| `js/room.js` | hráči, přípravna, odpočet, rozesílání zpráv, posílání přehrání kola (`sendReplay`) | ✓ | ✓ |
| `js/mods.js` | okénko „+ Kód“: kód hráče běží v uzavřeném Web Workeru (bez sítě, úložiště a stránky), vrací jen popis módu a příkazy | ✓ | – |
| `js/cloud-config.js` | adresa Supabase a **veřejný** klíč | ✓ | ✓ |
| `js/cloud.js` | Supabase: účty (jen přes Kamosféru), statistiky, žebříček, spojovací kanál. `syncKamosfera` čte `hra_profil` z Kamosféry tokenem `provider_token` (jen v paměti) | ✓ | – |
| `js/net.js` | WebRTC přes Supabase (nebo PeerJS), limity spojení. Když přímé spojení neprojde (není TURN), `relayLink` posílá zašifrované zprávy (`k: 'd'`) kanálem místnosti; `f`/`pos` se ředí. Test: `H9.forceRelay = true` u hráče před připojením | ✓ | – |
| `js/account.js` | Moje stanice: účet, bubliny, obchod, sbírka, statistiky, žebříček | ✓ | – |
| `js/editor.js` | vlastní mapy: editor na plátně, koncepty v prohlížeči, okno Mapy (zveřejněné mapy, hodnocení), `H9.maps` | ✓ | – |
| `js/rooms.js` | Veřejné hry: okno se seznamem místností (`list_rooms`) a ohlašování veřejné místnosti hostitelem (`H9.rooms.beat` z časovače místnosti) | ✓ | – |
| `js/shapes.js` | společné tvary: listy, korály, balvany, medúzy, ohnuté trubky, zaoblené díly robotů | ✓ | – |
| `js/textures.js` | povrchy stanice kreslené kódem: plechy, nýty, rez, škrábance | ✓ | – |
| `js/world.js` | 3D stanice, přípravna, moře, světla | ✓ | – |
| `js/sea.js` | zvířata u oken, míření na ně (skenování a fotky) | ✓ | – |
| `js/music.js` | hudba z kalimby (syntéza, žádné nahrávky), nálady menu/lobby/game/meeting | ✓ | – |
| `js/icons.js` | vlastní ikony (HTML i plátno), místo smajlíků | ✓ | – |
| `js/robots.js` | 3D roboti a zvuky | ✓ | – |
| `js/cutscene.js` | 3D scéna po zhasnutí (dva roboti v kulise chodby) | ✓ | – |
| `js/minigames.js` | minihry | ✓ | – |
| `js/guide.js` | První ponor: kroky výuky (`STEPS`) a nastavení výukového kola. Trenér v `game.js` (`startCoach`) mluví s `room.sim` přímo, protože výuka běží jen v sólu | ✓ | – |
| `js/game.js` | ovládání, obrazovky, vykreslování, okno přehrání kola | ✓ | – |
| `tests/run.js` | testy pravidel, bezpečnosti, webu, databáze a celých zápasů | – | ✓ |
| `tests/zatez.js` | zátěžový test: tisíce náhodných kol ve třech vláknech (`node tests/zatez.js 1000`), chybné kolo zopakuje `node tests/zatez.js 1 ČÍSLO` | – | ✓ |
| `supabase/migrations/*.sql` | tabulky, práva (RLS) a funkce, spouštějí se po pořadí | – | – |
| `supabase/catalog.sql` | ceny a pravidla z `catalog.js` (vytváří nástroj, ručně neupravovat) | – | – |
| `supabase/test-odmeny.sql` | zkouška odměn nanečisto (vše se vrátí zpět) | – | – |
| `supabase/test-kamaradi.sql` | zkouška kamarádů a pozvánek nanečisto (spouští se za migrací 003) | – | – |
| `supabase/test-mapy.sql` | zkouška zveřejnění a hodnocení map nanečisto (spouští se za migrací 004) | – | – |
| `supabase/test-verejne-hry.sql` | zkouška seznamu veřejných her nanečisto (spouští se za migrací 005) | – | – |
| `supabase/test-kamosfera.sql` | zkouška kámošů a bodů z Kamosféry nanečisto (spouští se za migrací 006) | – | – |
| `supabase/test-online.sql` | zkouška kanálu místnosti nanečisto: nepřihlášený a anonymní účet neprojdou, přihlášený ano (spouští se za migrací 008) | – | – |
| `tools/vercel-config.js` | vytvoří `vercel.json` s bezpečnostními hlavičkami | – | ✓ |
| `tools/catalog-sql.js` | vytvoří `supabase/catalog.sql` z `catalog.js` | – | ✓ |
| `tools/vykon.js` | změří výkon ve vlastním Chromu na pozadí: FPS, počet kreslení, záseky (`node tools/vykon.js [složka] [kam uložit obrázky]`) | – | ✓ |
| `tools/modely.html` | galerie všech modelů vedle sebe: `http://localhost:8099/tools/modely.html?co=zvirata` (`ozdoby`, `roboti`), `&blizko=3` jen třetí model zblízka, `&uhel=0.6` otočení | ✓ | – |
| `privacy.html` | zásady soukromí pro hráče | ✓ | – |
| `img/okno-*.jpg` | rám vyskakovacích oken (z obrázků od uživatele). Úzká okna: `okno-hlava` (průzor a lampy), `okno-pata` (podlaha), `okno-vypln`, vyříznuté z `okno-top/bot/fill`. Široká `.card.wide`: `-siroke-*`. Okno má `min-height`, aby byla vidět hlava i pata. Styl je na konci `style.css` | ✓ | – |

Skripty se načítají v pořadí z `index.html` a sdílejí objekt `window.H9`.
`data.js`, `config.js`, `catalog.js`, `sim.js`, `room.js` a `cloud-config.js` **nesmí používat DOM, Three.js ani síť**,
jinak přestanou fungovat testy.
Není tu žádný build ani npm balíčky.

**Proč nejsou `js/*.js` ES moduly:** přes `file://` by je prohlížeč nenačetl. Jediný modul
je proto přímo v `index.html`.

## Jak to spolu mluví

```text
game.js → session.send(zpráva) → [net.js] → Room.message(id) → Sim.input(id)
game.js ← receive(zpráva)      ← [net.js] ← Room.send(id)    ← Sim.slow / fast / events
```

Sólo hra používá stejnou cestu, jen bez `net.js`. Nedělej pro ni zvláštní pravidla.

- **Od hráče:** `hello` (jen při připojení), `pos`, `look`, `ready`, `emote`, `chat`,
  `act`, `work`, `vote`, `accuse`.
- **Od hostitele:** `s` = stav (při změně, nejvýš 4× za sekundu), `f` = pohyb (12× za sekundu),
  `e` = událost, `no` = odmítnutí, `map` = vlastní mapa (jednou každému, ještě v přípravně; stav `s` nese jen `map: [otisk, název]`),
  `rp` = část přehrání kola (`{ r: číslo kola, i, n, h?, ev, fr }`, jedna za tik, každá pod 12 kB, **jen po konci kola**).
- Při **nekompatibilní** změně zpráv zvyš `PROTOCOL` v `config.js`.
- **Navázání spojení:** hráč pošle do kanálu `room-KÓD` zprávu `hi`, hostitel odpoví veřejným
  klíčem (`key`) a pak si vymění zašifrovanou nabídku a odpověď (`offer`, `answer`, ECDH + AES-GCM).
  Kdo zná kód, kanál čte, proto v něm nesmí být nic nezašifrovaného kromě klíčů.
- **`tp`** je číslo polohy. Hostitel ho zvýší při každém přesunu nebo odmítnutém kroku.
  Klient pak převezme polohu a staré zprávy `pos` přestanou platit. K přesunu proto používej
  `Sim.place()`.

**Úrovně mapy:** 0 = dolní patro, 1 = horní patro, 2 = přípravna, −1 = rampy (patří do
pater 0 i 1). Výšku vždy zjišťuj přes `baseY()` nebo `heightAt()`, ne jako `level * 6`.

## Jak něco přidat

**Roli**
1. Přidej ji do `ROLES`, `ROLE_KEYS` a `SETTINGS` v `config.js`.
2. Přidej ji do příslušného seznamu v `dealRoles()`.
3. Schopnost napiš v `Sim.ability()` a urči, kdy ji použijí boti.
4. Když ji má být vidět, uprav `slow`/`fast`, kontrolu v `game.js` a vykreslení.
5. Napiš test schopnosti **i toho, že neprozradí tajné informace**. Doplň PRD.

**Herní módy:** `settings.mode` (0 Klasika, 1 Na schovávanou, 2 Jiskrová bitva), popisy v `MODES`, role mají `mode`
(`cfg.roleMode`). V `sim.js` se mód čte z `this.mode`: módy 1 a 2 nemají porady, hlášení, zvon, sabotáže ani průlezy
(`input` je zahodí, `startMeeting` nic neudělá). Nástroje bitvy jsou v `WEAPONS`, leží v `this.items`, klient je dostane
v `fast().it`, vlastní nástroj v `wp`, zbývající čas v `tl` a odpočet startu v `hd`. Lovce znají všichni (`slow().hunters`).
Nová role pro mód potřebuje i řádek v `finish_round` (nová migrace), jinak se výsledek nezapíše.

**Vlastní módy hráčů (+ Kód):** `mods.js` spustí kód ve workeru, `cfg.cleanMod` z něj vezme jen jméno, základní mód,
nastavení (v mezích `SETTINGS`), vlastní role (klíč `m_` + id) a seznam událostí. Platí jen u hostitele (`Room.setMod`), hosté
vidí `S.mod` a `game.modRoles`. Události jdou přes `Sim.hook()`, příkazy z `runtime.drain()` ověřuje `Sim.modCommands()`.
Nový příkaz = větev tam + test. Kola s módem se neukládají do statistik (`showEnd`). Kód nikdy nespouštěj mimo worker.

**Vlastní mapy (editor):** `data.js` umí načíst jinou stanici: `d.load(def)` přepíše data **na místě** (`setup`), takže
všechny moduly čtou aktuální mapu přes `d.X`. `null` = výchozí Hlubina 9, `d.mapKey` = otisk (`''` u výchozí). Formát v1:
`rooms` (název, barva, místnost/chodba), `g` = dvě patra po 30×19 znacích (`ALPHA`), `ramps` (`up` = směr stoupání,
otevřené jen na koncích), `lift`, `links` (průchod = celá stěna mezi dvěma místnostmi), `tasks`, `fixes`, `hatches`, `mods`,
`bell`, `start`. **Nic z cizí mapy nepoužívej bez `d.cleanMap`.** `d.checkMap` vrací seznam problémů (dosažitelnost,
pulty u zdi…). Hostitel: `Room.setMap` (jen v přípravně), `startNow` volá `d.load`. Host: `onMap` v `game.js` mapu uloží
podle otisku a `useMap` ji načte při startu kola. 3D: `world.loadMap()` postaví vlastní mapu do `groups.custom`
(výchozí stanice je v `groups.base` a schová se), `sea.loadMap()` přepočítá okna. Kola na vlastní mapě se neukládají.
Zveřejnění a hodnocení: migrace `004_mapy.sql` (jen funkce, tabulky jsou zavřené), v `cloud.js` `maps`, `getMap`,
`publishMap`, `rateMap`, `deleteMap`.

**Odpověď bota na poradě:** `Sim.answer` (`sim.js`) hledá ve větě slova bez diakritiky. Každý druh odpovědi jen jednou za poradu
(`claims`, `told`, `guessed`), jinak by se dal chat zahltit. Bot smí říct jen to, co sám viděl (`seen`), nikdy ne roli. Rychlé věty kreslí `drawPhrases` v `game.js` do sloupce vedle chatu (`#phrases`, posouvá se dolů, do 700 px šířky je jen vedle zpráv a psaní má celou šířku);
věta o místě musí zůstat ve tvaru, který pozná `claimedRoom`.

**Dnešní výzva:** řádek do `DIVES` v `config.js`. Počet řádků nesmí být násobek 7 (den se násobí sedmi), test hlídá, že se dny neopakují a každá výzva se dohraje.

**Ocenění:** řádek do `AWARDS` v `config.js` a do `Sim.awards()`. Posílají se v `result.awards` až po konci kola.

**Sprosté slovo do filtru:** kousek do `RUDE` v `config.js` (bez diakritiky a zdvojených písmen). Test hlídá, že nezakryje běžné texty hry.

**Nastavení:** stačí řádek v `SETTINGS`, ovládání se vytvoří samo. Hodnotu čti
z `this.cfg`. Hodnoty ano/ne se teď vypisují zvlášť podle klíče `reveal` v `paintSettings()`.

**Vzhled:** nové možnosti přidávej **na konec** seznamu v `config.js`. Ukládá se jejich
pořadí, takže by se jinak hráčům změnil robot. Pak uprav `robots.js`.

**Kosmetika do obchodu nebo za fotky** (nejčastější aktualizace)
1. Vzhled na konec seznamu v `config.js` a nakreslit v `robots.js` (viz výše).
2. Řádek do `SHOP` (bubliny + skeny) nebo `REWARDS` (počet fotek) v `catalog.js`.
3. `node tools/catalog-sql.js` a výsledný `supabase/catalog.sql` spustit v SQL editoru Supabase.
4. `node tests/run.js` hlídá, že věc existuje, má cenu a databáze ji zná.

**Ceny a odměny:** jen v `catalog.js` (`RULES`, `SHOP`, `REWARDS`), pak krok 3 výše.
Databáze čte pravidla z tabulky `game_rules`, takže se nemusí měnit žádná funkce.

**Mořské zvíře:** řádek v `CREATURES` (`catalog.js`) a funkce se stejným `shape` v `SHAPES`
(`sea.js`). Vzácná zvířata (`rare: true`) jsou na fotky, ostatní na skeny.
Díly sbírá `creature()` (`put(tvar, barva, kam…)`, oko `put.eye`) a `put.done()` je spojí do jednoho kreslení s barvami uloženými ve tvaru.
Kůži a vlnění ocasu i chapadel dělá `shapes.critterMaterial` na grafické kartě. Běžné zvíře se dívá k +z, ryba plave k +x (hlavou napřed).
Každé zvíře se postaví jen jednou při načítání (`model`), u oken jsou kopie se společným tvarem, **neuvolňuj je**. Výsledek zkontroluj v `tools/modely.html`.

**Změna databáze:** nový soubor `supabase/migrations/00X_nazev.sql`, nikdy neměň starý.
Nejdřív ho vyzkoušej nanečisto (migrace + test v jednom dotazu, test končí chybou, takže se vše
vrátí, viz `test-odmeny.sql`), pak ho spusť doopravdy a zkontroluj poradce bezpečnosti.

**Úkol:** přidej místo do `STATIONS`, překážku v `data.js`, předmět ve `world.js`
a minihru se **stejným `id`** v `minigames.js`. Nesmí jít dohrát rychleji než `MIN_TASK`
v `sim.js`.

**Tvar místnosti:** obdélník v `AREAS` a vyříznuté buňky v `CUTS` (`data.js`). Výřez nesmí
zasáhnout úkol, průlez, modul ani průchod. Podlaha, zdi i mapa se podle něj řídí samy, hlídá to test map.

**Vybavení místností:** sekce „doplňky“ ve `world.js` (`screen`, `crate`, potrubí podél stěn). Obrazovky
dávej jen na plné stěny: venkovní stěna je plná jen tam, kde je souřadnice dělitelná 4, jinde je okno.
Každý předmět, do kterého by se dalo vejít, potřebuje překážku `solid`/`round` na konci `data.js`.
Pulty úkolů a oprav: `CONSOLES` ve `world.js`, každý podle `id` jinak (nový úkol = nová funkce tam).
Obrazovku na stěnu přidá `screen(…, druh)`: `bars`, `waves`, `sonar`, `log`, `floor` (kreslí je program v `M.screen`, jedna = jeden díl).
Při sabotáži ukazuje cestu k opravě `drawGuide` v `game.js` (šipka nahoře), `world.setTrail` (šipky na podlaze
po cestě z `d.findPath`) a `world.setBeacon` (šipka přes zdi). Rostliny: `plant` a `potted` ve `world.js`.
Stejná šipka (zlatá, bez `setBeacon`) vede k úkolu, který si hráč vybral klepnutím v seznamu nebo klávesou T (`goal`, `setGoal`, `nextGoal`).
Sabotáž má vždy přednost a při rušení signálu se cesta k úkolu neukáže (`myTasks()` je prázdné).
Mapu kreslí `drawMap` v `game.js` podle `d.edges` (stěna, okno, sklo, zábradlí, průchod).

**Průlezy:** `HATCHES` mají `net` (síť). Sabotér vleze dovnitř (`hatch`), přeleze jen ve své síti
(`act` `vent` s `to`) a vyleze (`hatch`). Uvnitř ho nikdo nevidí, nejvýš `VENT_MAX` s. Kdo na průlez
dohlédne, dostane ho v `fast().ha` a poklop se mu pootevře (`world.setVents`).

**Pozorovací moduly:** `MODULES` v `data.js`, nastavení `POD` v `catalog.js`. Běží jen u hráče
(robot stojí u dveří a dá se zhasnout). Ve vodě jde skenovat bez okna (`sea.target(..., true)`).

**Předmět na mapě:** když má bránit v chůzi, potřebuje 3D tvar ve `world.js`
**i** překážku v `data.js`. Díly přidávej přes `add()` a předtím nastav správnou `zone`.

## Testy

Ve složce `hlubina9`:

```powershell
node tests/run.js
```

- Spusť je po každé změně prvních čtyř souborů. Když test selže, nejdřív zjisti, jestli je
  chyba ve hře, nebo v testu. Kontrolu neoslabuj jen proto, aby prošel.
- Testy vypisují i počty výher. Výsledek 20 zápasů hodně kolísá, proto vyvážení porovnávej
  aspoň na 30 zápasech a nezapomeň, že lidé hrají jinak než boti.
- `game.js`, `net.js`, `world.js`, `robots.js` a minihry testy nekontrolují. Vyzkoušej je
  v prohlížeči přes místní server: přípravnu, šatník, nastavení, kolo, poradu, konec a návrat.
- Online změny zkus ve dvou kartách (dva přihlášené účty) včetně špatného kódu a odchodu hosta i hostitele.
- `index.html#debug` zpřístupní `H9.debug` a `H9.debugAccount(profil, věci)` (falešné přihlášení
  jen pro zkoušení vzhledu, nic nepošle do databáze). Bez `#debug` je nezveřejňuj.

## Supabase a Vercel

- **Do hry patří jen `sb_publishable_…` klíč.** Tajný klíč nikdy nedávej do souborů ani do chatu.
  Data chrání jen práva v `supabase/migrations/`. Novou tabulku vždy založ s RLS a výslovnými `grant`.
- Změny databáze napiš jako novou migraci a zkontroluj je přes poradce bezpečnosti.
- Po změně skriptů v `index.html`, adres knihoven nebo adresy Supabase spusť
  `node tools/vercel-config.js`. Jinak prohlížeč skript zablokuje a test selže.
- Výsledky kol, skeny a fotky posílá klient. **Statistiky ani sbírka nejsou důkaz.** Databáze
  odměny počítá sama (`finish_round`), omezuje je na kolo i na den a nákupy ověřuje (`buy_item`).
  Bubliny, skeny a fotky smí měnit jen tyto funkce, hráč nemá právo na ty sloupce.
- Zamčenou kosmetiku hlídá jen klient (`catalog.allowedLook`). Upravený klient by ji mohl nosit.
- Na Vercel jde jen to, co nepokrývá `.vercelignore`. Zveřejnění vždy potvrzuje uživatel.
- **Kde co je:** web https://hlubina9.vercel.app (Vercel, projekt `kamosfera/hlubina9`),
  Supabase projekt `hqticlaxgxcffqtxafzo` v organizaci „Hlubina 9“ (EU, Irsko).
  Veřejné kanály Realtime jsou vypnuté, Site URL je adresa webu.
- **Nahrání nové verze** (ve složce `hlubina9`, po testech a se souhlasem uživatele):
  `npx --yes vercel@68.2.0 deploy --prod --yes`

**Přihlášení přes Kamosféru:** Kamosféra (Supabase projekt `zwgvspvgtfpjoolvvfxc`, kód v repozitáři `jakub10/kamosfera`) je OAuth 2.1 server. Hra je u ní zaregistrovaná jako klient a v Supabase hry je poskytovatel `custom:kamosfera` (tajný klíč klienta je jen v nastavení Supabase, nikdy v souborech). Token hry smí v Kamosféře jen do `hra_profil()` (přezdívka, body, kámoši), hlídá to migrace Kamosféry `20261210100000_prihlaseni_pro_hry.sql`. Veřejné údaje Kamosféry jsou v `cloud-config.js` (`kamosfera`), CSP je přidává `tools/vercel-config.js`.

## Na co si dát pozor

- **Čas hostitele:** posouvá ho časovač ve workeru i každý snímek (`session.beat` ve `frame()`). Samotný worker nestačí:
  když kreslení vytíží počítač, prohlížeč jeho zprávy sekundy nedoručí, hráči dojde zásoba pohybu (`budget`) a hra ho vrátí o metry zpět.
  Ze stejného důvodu `starving()` občas vynechá jeden obrázek, aby prošla síť a kliknutí. Měření (`H9.debug.frame`) nevynechává nic.
- **Skrytá karta zpomalí vykreslování**, takže se v ní nedá měřit FPS. Časovač místnosti
  proto běží ve Web Workeru a nesmí záviset na `requestAnimationFrame`.
- **Výkon:** cílem je i Intel HD. Pomáhá málo vykreslovacích volání (`InstancedMesh`,
  spojené díly), levné materiály a nejvýš 4 bodová světla. Nejdražší je záře (bloom).
  Před změnou grafiky i po ní spusť `node tools/vykon.js` (a totéž na záloze, střídavě, protože jiné
  programy a karty Chromu měření zkreslí). Jak je to udělané:
  - hrany se vyhlazují až nakonec (FXAA), ne přes `samples` ani `antialias` plátna (na Intel HD stály 15 ms a 5 ms na snímek).
    Obraz proto jde vždy přes `composer`, bez záře se jen vypne `bloom.enabled`. Barvy jsou díky tomu ve všech kvalitách stejné,
  - vyzkoušeno a zahozeno (nic neušetřilo): dělení InstancedMeshů podle místa kvůli zahození dílů za kamerou (každé kreslení navíc
    stojí víc než ušetřené trojúhelníky) a přeskakování světel, která na místo nedosvítí. Při měření střídej pořadí verzí,
    poslední vychází kvůli zahřátí notebooku pomalejší,
  - stěny a podlahy se nejdřív kreslí jen do hloubky (`depthOnly` ve `flush()`),
  - díly se stejným materiálem spojuje `H9.mergeByMat` (`world.js`), díl s vlastním pohybem označ `userData.wave`,
  - materiály robotů se stejným vzhledem jsou společné (`sharedMat`), **neměň je a neuvolňuj**,
  - `warmUp()` v `game.js` skládá programy grafiky na pozadí (`compileAsync`), hra se spustí až v `ready()`.
    Nový druh materiálu dej i do jeho vzorků,
  - InstancedMeshe nesdílí jeden tvar (`H9.shareGeo`) a materiál nekreslí InstancedMesh i obyčejný díl zároveň:
    three.js by jinak každý snímek přenastavoval kreslení. Prázdný InstancedMesh schovej (`visible = false`),
  - kolize pro boty a navigaci (`blocked` v `data.js`) se volají statisíckrát, drž je bez nových objektů a `Math.hypot`,
  - `adaptQuality` sníží kvalitu po dvou špatných měřeních (i při pěkné grafice) a po klidné chvíli ji vrací. Stupeň si pamatuje (`hlubina9-stupen`)
    a příště začne o jeden lépe,
  - při poradě, na konci a při přehrání se stanice za oknem kreslí jen každý třetí snímek (`covered` ve `frame()`),
  - změřeno 25. 12. 2026 na HD 4400: z 31 ms snímku je 22 ms osvětlování pixelů, tvary a JavaScript 10 ms, záře ani `backdrop-filter` skoro nic,
  - chyby v shaderech se hlásí jen s `#shadery` v adrese (kontrola brzdí start).
- **Vzhled 3D světa:** cílem je tmavý odřený kov jako rámy oken (`img/okno-*`), ne čisté tvary z 3D programu.
  - Světlo: tlumené modré z moře (`hemi`), teplé jen pod lampami (`WARM`). Záře je slabá, ať z robotů nedělá mlhu.
  - Tmavé kouty dělá `corners` ve `world.js` podle údaje `aAo` (u podlahy a stropu strany se zdí, u stěn výška).
  - Stín pod robotem (`shade` v `robots.js`) je součást robota. Nekresli ho zvlášť, prozradil by neviditelné.
  - Odlesky v kovu a skle dává malá tmavá místnost `reflections()` v `game.js`.
  - Stěny, stropy a podlahy jsou jeden obrázek 2048 × 2048 z `textures.js` (`station`, po čtyřech dlaždicích).
    Dlaždici vybírá `aTile` podle místa ve `flush()`. Nekresli na ně mříže ani poklopy, pletly by se s průlezy.
  - Trubky, rámy a pulty (`metal`, `paint`) mají škrábance a rez ze společného vzoru `wear` (funkce `worn` ve `world.js`).
  - Svítící a skleněné díly (`glow`, `alive`, `glass`) mají objem z `volume()` ve `world.js`: oblé tvary jsou uprostřed jasné
    a ke kraji tmavší, rovné plochy se nemění. Rovné sklo (`box` + `glass`) si `add()` samo změní na `pane` (zpříma čiré, zešikma se leskne).
  - Moře v dálce je koule `deep` (`shapes.horizon`: barva vody a dvě řady skal), barvy se počítají jen ve vrcholech. Mění se s barvou mlhy.
    Chaluhy (`shapes.kelp`) a ryby (`shapes.fish`) jsou jedno kreslení na druh. Místa chaluh nejsou z `rnd()`, aby se neposunulo další vybavení.
  - Jméno robota (`textSprite`) se kreslí až po sklech (`renderOrder` 5,5), ale před inkoustem (6). Kdyby bylo až po něm, prosvítalo by mrakem.
  - Tvary z přírody (`shapes.js`) nesmí být pravidelné. Listu dává ohyb a zoubky až shader podle místa, takže je každý jiný
    a pořád je to jedno kreslení. Korály na mořském dně mají jednodušší tvar (`…far`).
  - `cyl`, `ball` a `ring` si `add()` podle velikosti sám přepne na hladké (`cylBig`…). Malé kusy nech jednoduché, jsou jich stovky.
  - Robot: tělo je `hexLathe` (šestihran s oblými hranami), odřený lak dělá `scuffed`, noha má barvy dílů uložené ve tvaru.
    Po změně zkontroluj všechny ozdoby, ducha i zhaslého robota (`tools/modely.html`).
    Vzory laku se kreslí na plátno 4 : 1 jako plech kolem těla, jinak jsou z puntíků šmouhy. Ležícího robota i jeho stín skládá `lay`.
    Levou a pravou stranu nedělej záporným zvětšením (tvar se obrátí naruby a ztmavne), zrcadli body.
  - Stejnou stanici používá i studio seriálu (`serial/studio.html`). Nový skript pro `world.js` přidej i tam.
  - Při výpadku proudu nesmí být roboti hůř vidět než dřív, jinak má sabotér výhodu.
- **Texty a názvy místností:** název místnosti nikdy nepiš do textu napevno, na vlastní mapě je jiný. Poplach skládá `sabotageText(typ)`,
  místnost opravy vrací `fixRoom(typ)` (oboje `sim.js`).
- **Dotyk:** klávesy se na dotykové obrazovce neukazují: v `game.js` podle `touch()`, v `index.html` třídou `pc`.
  Seznam úkolů má místo určené proměnnými `--nahore` a `--dole` (konec `style.css`), posouvá se jen `ul`. Po změně HUD zkus 844 × 390, 390 × 844, 320 × 568 i 568 × 320.
  Na výšce do 360 px je joystick menší (konec `style.css`), `padMove` v `game.js` počítá pohyb páčky podle jeho šířky.
  Porada zakrývá celý HUD, proto má v záhlaví vlastní tlačítko Menu (`meet-menu`), na mobilu není Esc.
  Na nízké obrazovce (výška do 500 px, mobil na šířku) mají okna místo velkého rámu z obrázků jen kovový trup s nýty
  (konec `style.css`), jinak by mapa, porada i minihry byly drobné.
  Minihry a mapa tam mají Zavřít v rohu, aby se vše vešlo bez posouvání. Nová minihra se musí vejít i na 568 × 320.
  Na výšku má mapa patra pod sebou. Velikost písma na mapě počítá `mapText`, ať má na obrazovce asi 11 px.
- **Třída `note`** patří jen upozorněním v textu (menu, Mapy, editor). Vyskakovací oznámení mají styl `#toasts .note`, jinak by upozornění
  nebyla vidět (byla tak schovaná i věta „Hraj jen s lidmi, které znáš“).
- **Načítání:** modul na konci `index.html` po 20 s nebo při chybě přepne tlačítko `solo` na „zkusit znovu“ (`location.reload`).
  Když 3D doběhne později, `onclick` smaže a spustí hru. Po úpravě modulu spusť `node tools/vercel-config.js` (otisk skriptu v CSP).
- **Barvy jmen:** jméno robota na tmavém pozadí barvi přes `textHex()` v `game.js` (tmavé barvy jako Půlnoční zesvětlí).
- **Přehrání kola:** nahrává jen hostitel v `sim.js` (`this.rec`): polohy každou sekundu (`fr`, po 600 snímcích se zředí na půl
  a zdvojí `dt`), události `ev` (`[čas, druh, …]`, druhy z, m, c, v, s, f, l, e) a věty z porad. `replay()` vrátí záznam **jen ve stavu `end`**
  a `room.js` (`sendReplay`) ho rozešle po částech `rp` jen lidem z kola, kteří jsou pořád připojení.
  **Nikdy ho neposílej dřív ani ho nedávej do `slow`/`fast`:** prozradil by sabotéry a polohy. Hlídají to testy „přehrání kola“.
  Klient každou část kontroluje přes `cfg.cleanReplay` (`config.js`), jinak záznam zahodí.
  Značka „Nesedí“: `claimedRoom(text)` najde v první osobě právě jednu místnost, `recLine` ji porovná s tím, kde robot byl
  nejvíc za posledních 20 s (`whereWas`; kdo tam byl aspoň chvíli, toho neoznačí). Bot, který se brání, nese skutečné místo ve `.real` u věty. Když si není jistá, nic neoznačí.
  Okno je v `game.js` (`openReplay`, `stepReplay`, `rpPaint`). Podklad mapy kreslí `paintStation`, stejná funkce jako mapa v kole (M):
  po změně zkontroluj obě. Při otevření `H9.music.set('off')`, při zavření se vrátí `H9.music.mood`, `onState` hudbu během přehrání nemění.
- **Scéna po zhasnutí:** `cutscene.js` má vlastní scénu a kameru, `frame()` ji kreslí místo stanice (`showZapped`, `stepZapped` v `game.js`).
  Vidí ji jen zhaslý a smí ukázat jen to, co přišlo v události `zapped` (vzhled toho, kdo zhasl). Kulisu staví `world.stage()`.
  Musí mít **stejný počet a druh světel jako hra**, jinak se při zhasnutí skládají nové programy grafiky a hra se zasekne.
  Porada nebo konec kola scénu nezruší, jen zrychlí (`cut.hurry`), klepnutí nebo Esc ji přeskočí. Při omezeném pohybu v počítači se netřese ani nebliká.
- **Menu v kole:** `openPause` v `game.js` (tlačítko vlevo nahoře nebo Esc, když není nic otevřené). Hra při něm běží dál.
- **Cizí lidé:** před prvním otevřením Veřejných her a před prvním zveřejněním místnosti se ptá `H9.rooms.consent` (`rooms.js`).
- **Online jen pro přihlášené:** bez účtu se hraje jen s boty. Vytvořit, Připojit a Veřejné hry jdou přes `mayGoOnline()`
  v `game.js` (`H9.cloud.signedIn()`, jinak `H9.account.openLogin`). Nové online tlačítko musí jít taky přes ni, hlídá to test.
  Zámek je i v databázi (migrace 008: kanál místnosti jen pro `authenticated`, ne anonymní účet).
  Online proto zkoušej se dvěma přihlášenými účty. Nepřihlášená karta se nespojí ani obejitím menu.
- **Uvolňuj paměť:** co vznikne během hry, musí mít `dispose()`. Díly v `sharedParts()`
  jsou společné, ty neuvolňuj.
- **PeerJS a supabase-js:** při změně verze změň URL i SRI a vytvoř znovu `vercel.json`. Spojení musí zůstat `serialization: 'json'`
  a zprávy pod 16 kB.
- **Hudba:** `H9.music.set(nálada)` v `game.js`. Melodie skládá `music.js` z vlastních motivů
  (`MOTIFS`) v pentatonice. Žádné cizí skladby ani nahrávky. Zvuk začne až po první akci hráče.
- **Oznámení:** `toast(text, ikona, druh)` v `game.js`, druh `''`, `'good'`, `'bad'` nebo `'gold'`.
  Zprávy z místnosti (`Sim.say`) dostanou ikonu podle tabulky `SAYS`.
- **Soukromí:** nepřidávej analytiku ani další sběr dat. Co se ukládá, musí odpovídat `privacy.html`.
  Na zveřejnění hry a změny v Supabase se vždy zeptej.
- Složka je v gitu (větev `main`). **Repozitář na GitHubu je veřejný**, nepatří do něj klíče ani popis neopravených děr (`audit/` je v `.gitignore`). Po každém kroku, který funguje, udělej commit s jasnou anglickou zprávou.
  Hotová videa (`serial/vystup`) v gitu nejsou, jsou moc velká. Původní hru mimo `hlubina9/`
  měň jen tehdy, když o to uživatel požádá.
