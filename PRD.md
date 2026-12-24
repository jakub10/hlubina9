# Hlubina 9 – PRD (co má hra umět)

Verze 4 · 2. 12. 2026

## 1. O čem hra je

3D hra v prohlížeči na odhalování sabotéra. Roboti s lucernou místo hlavy opravují
podmořskou stanici. Sabotéři jim zhasínají lucerny a posádka je musí odhalit.

- **Pro koho:** kamarádi, kteří si chtějí zahrát spolu, a kdokoli, kdo chce hrát s boty.
- **Počet robotů:** 4–10, chybějící hráče doplní boti.
- **Délka kola:** v simulacích asi 2,5–4 minuty a k tomu porady.
- **Vlastní svět:** název, mapa, postavy, role, vzhled i zvuky jsou vlastní. Hra nekopíruje
  mapy, postavy, názvy ani grafiku jiných her.

## 2. Cíle

1. Online hra bez vlastního herního serveru, stačí kód místnosti. Online hrají jen přihlášení přes Kamosféru.
2. Přípravna, kde se hráči sejdou, upraví si robota a hostitel nastaví hru.
3. Role, které mění způsob hraní a dají se zapnout nebo vypnout.
4. Upravený klient hosta nesmí měnit pravidla ani zjistit cizí role.
5. Hra se přizpůsobí i slabší grafice.

6. Účty se statistikami a dobrovolným žebříčkem. S boty jde hrát i bez účtu.

**Mimo verzi 3:** veřejný seznam místností, hlasový chat, návrat do rozehraného kola
a převzetí místnosti jiným hostitelem.

## 3. Průběh hry

1. **Menu:** přezdívka → hra s boty / vytvořit online hru / připojit se kódem.
2. **Přípravna:** hráči chodí po 3D místnosti, píšou si, převlékají se a hlásí připravenost.
3. **Odpočet 5 s:** hostitel ho může zrušit. Zruší ho i změna nastavení, příchod nebo
   odchod hráče a zrušená připravenost.
4. **Kolo:** ukáže se role, pak úkoly, schopnosti, sabotáže a porady.
5. **Konec:** výsledek a role všech, vítězové mají pohár. Hostitel vrátí všechny do přípravny.

## 3b. První ponor a dnešní výzva

- **První ponor** (tlačítko v menu, svítí, dokud ho hráč nezkusí): klidné kolo s pěti roboty, které krok za krokem naučí chodit, najít a splnit úkol,
  otevřít mapu, opravit sabotáž a svolat poradu. Hráč je vždy v posádce a sabotér zatím nezhasíná. Pak se dohraje jako běžné kolo. Do statistik se nepočítá, jde přeskočit.
- **Dnešní výzva:** každý den jiné kolo s boty, pro všechny stejné (12 druhů, vybírá datum). Splní se výhrou, prohranou jde hned zopakovat.
  V prohlížeči se pamatuje jen poslední splněný den a celkový počet. Vynechaný den nic nebere.

## 4. Role

| Role | Tým | Co umí |
|---|---|---|
| 🔧 Posádka | posádka | Plní úkoly. |
| 📡 Sonarista | posádka | Na 8 s vidí na mapě všechny roboty v jejich barvě a zhaslé roboty jako křížky. Přelud Ozvěny ho oklame. Při rušení nefunguje. |
| 🛠️ Mechanik | posádka | Pošle dron, který sabotáž opraví za 8 s. |
| 🔆 Světlonoš | posádka | Položí na 18 s bóji. Kdo je v jejím kruhu, toho nejde zhasnout. |
| 🦠 Biolog | posádka | Na 9 s vidí v okolí nedávné stopy v barvě robota, který tudy šel. |
| ⚡ Sabotér | sabotéři | Zhasíná roboty, dělá sabotáže a používá průlezy. |
| 🦑 Inkoustník | sabotéři | Navíc vypustí na 9 s mrak, který zakryje výhled. |
| 👥 Ozvěna | sabotéři | Navíc vytvoří na 14 s chodící přelud jiného robota. |
| 🐚 Lovec perel | sám | Vyhraje, když posbírá nastavený počet perel. Objevují se po jedné. |

**Rozdání:** sabotérů je vždy méně než ostatních a v kole jsou aspoň 2 členové posádky.
Když se nastavené role nevejdou, některé se vynechají. Sabotéři se navzájem znají.
Vybrat si vlastní roli jde jen při tréninku s boty.

**Kdo vyhraje**
- **Posádka:** všichni sabotéři jsou mimo hru, nebo jsou hotové všechny úkoly.
- **Sabotéři:** je jich aspoň tolik jako ostatních, nebo se stanice zaplaví.
- **Lovec perel:** posbírá všechny perly.

## 4b. Herní módy

Mód volí hostitel v nastavení (skupina Mód). Ke každému módu patří vlastní role.

- **Klasika:** tajní sabotéři, porady a hlasování (vše výše).
- **Na schovávanou:** Lovce (`hunter`) znají všichni. Nejsou porady, hlášení, zvon, sabotáže ani průlezy.
  Lovec čeká 10 s, než vyrazí, a smí zhasnout kohokoli poblíž (čekání nejvýš 12 s).
  Schovávači (`hider`) vyhrají, když vydrží do časového limitu nebo dodělají všechny úkoly.
  Lovec vyhraje, když zhasne všechny.
- **Jiskrová bitva:** každý sám za sebe (`fighter`). Na začátku nikdo nic nemá, po stanici se objevují
  jiskrové nástroje (hůlka, harpuna, sonický pulz) s různým dosahem, čekáním a počtem použití.
  Lepší nástroj nahradí horší, stejný doplní použití. Prvních 6 s se nebojuje. Vyhraje poslední svítící robot,
  po vypršení času ten s nejvíc zhasnutími, jinak je remíza.
- **Vlastní mód (+ Kód v menu):** hráč vloží kód (JavaScript), který popíše mód: základ, nastavení, až 6 vlastních
  rolí a reakce na události (start, každou sekundu, zhasnutí, schopnost, úkol, konec) pomocí příkazů `game.*`.
  Kód běží v uzavřeném workeru bez sítě a úložiště. Platí v sólo hře a v místnosti, kterou hráč hostuje, hosté
  dostanou upozornění. Kola s vlastním módem se neukládají do statistik ani odměn.
- **Vlastní mapy (Mapy v menu):** editor na mřížce 30×19 ve dvou patrech. Hráč maluje místnosti a chodby
  (název, barva), otevírá průchody mezi nimi, staví rampy mezi patry a výtah a rozmístí úkoly (stávající minihry,
  aspoň 4), tři opravy sabotáží, průlezy ve dvou sítích, pozorovací moduly, zvon a start. Tlačítko Zkontrolovat
  řekne, co nejde hrát (nedostupná místnost, pult mimo zeď…). Koncepty se ukládají v prohlížeči. Přihlášený hráč
  může mapu zveřejnit (nejvýš 20 map), ostatní přihlášení ji hodnotí 1–5 hvězdami (jeden hlas, dá se změnit,
  vlastní mapu ne). Seznam (Nejlepší, Nové, Moje) a hraní funguje i bez účtu. Autor svou mapu smaže. Mapu vybírá
  hostitel v menu nebo v přípravně, hosté ji dostanou od něj. Kola na vlastní mapě se neukládají do statistik ani odměn.
- **Upozornění na cizí lidi:** před prvním vstupem do veřejných her a před prvním zveřejněním místnosti hra nabídne i hraní přes kód.
- **Veřejné hry (menu):** seznam místností, které hostitel v nastavení přepnul na Veřejná (Místnost → Kdo se může
  připojit, výchozí je Soukromá). Každá místnost je jeden řádek: mapa, přezdívka zakladatele, hráčů z kolika,
  počet sabotérů (lovců) a tlačítko Připojit (Plno / Hraje se). Seznam otevře jen přihlášený hráč a veřejnou hru
  založí taky jen přihlášený (jedna na účet). Hostitel místnost obnovuje každých 20 s a při změně, bez ozvání zmizí po 75 s.

Když hráče někdo zhasne, uvidí krátkou 3D scénu (5 s): robot, který ho zhasl, vyjde z tmavé chodby, vyšle jiskru, hráčova lucerna zhasne a robot se převrátí. Jde přeskočit, při poradě se zrychlí.
Kliknutím jde přeskočit.

## 5. Pravidla kola

- Úkol uzná hostitel jen na správném místě, po zahájení a po nejkratším možném čase.
- **Sabotáže:** tma, zaplavení tunelu s odpočtem a rušení mapy i úkolů. Najednou jde jen
  jedna. Svolaná porada sabotáž ukončí.
- **Zhaslý hráč** je signál: živí ho nevidí, plní dál úkoly a píše si jen s ostatními zhaslými.
- **Porada:** chat, jedno podezření a jeden hlas na živého hráče. Hlasy jsou do konce tajné.
  Při remíze nikdo neodchází.
- **Boti na poradě** řeknou, co viděli: útok, kdo byl v místnosti zhaslého robota ve chvíli útoku,
  nebo kdo byl poblíž. Hlasují pro toho, koho podezírají nejvíc, jinak hlasování přeskočí.
- **Obviněný bot se brání** (po „Podezírám“ nebo když ho jiný bot jmenuje): řekne, kde byl ve chvíli útoku.
  Posádka mluví pravdu. Sabotér, který byl v místnosti útoku, to napůl přizná a napůl zalže. Když ho tam
  někdo viděl, řekne „To nesedí!“ a ostatní boti lháři přestanou věřit.
- **Běh** spotřebovává energii. Hlídá ji klient, hostitel hlídá nejvyšší rychlost.
- **Boti poslouchají chat:** na „byl jsem v…“ odpoví svědek („Sedí to“ nebo „To nesedí!“), na „kde jsi byl, Šroubku?“ odpoví
  oslovený bot (posádka pravdu, sabotér může zalhat) a na „kdo to byl?“ řekne bot svůj největší tip. Každá odpověď padne za poradu jednou.
- **Rychlé věty:** na poradě jde mluvit i klepnutím (kde jsem byl, zeptat se robota, kdo to byl…). Místnosti, kterými hráč opravdu prošel, jsou zlaté.
- **Ocenění na konci kola:** Detektiv (správné hlasy), Opravář, Jiskra (zhasnutí), Perlař, Dříč (úkoly) a Poutník (ušlé metry).
  Každý robot má nejvýš jedno. Jsou jen pro radost, neukládají se a nejsou za ně bubliny.
- **Když hráč odejde z kola,** převezme jeho robota autopilot.

## 5b. Přehrání kola

- Po konci kola má okno konce tlačítko **Přehrát kolo**. Otevře mapu stanice (stejně vypadá jako mapa v kole,
  obě patra) a roboti se po ní pohybují jako barevné tečky se jménem. Sabotéři mají červený kroužek,
  zhaslí jsou průhlední, robot v průlezu má čárkovaný okraj, místo zhasnutí ukazuje červený křížek.
- Hraje 4× rychleji než skutečné kolo. Ovládá se jedním tlačítkem Přehrát/Pauza (na mobilu jedno klepnutí),
  posuvníkem času nebo klepnutím na událost v seznamu. Na posuvníku jsou značky událostí.
- Události: kdo koho zhasl a kde, začátek a oprava sabotáže, porada (kdo ji svolal, tělo nebo zvon),
  výsledek hlasování (vyhlasován, remíza, nikdo), odchod hráče a konec kola.
- **Porada:** přehrávání se na ní asi na 3 s zastaví a ukáže, co kdo řekl, a výsledek hlasování.
- **Nesedí:** když někdo na poradě napíše větu v první osobě („byl jsem…“) a v ní právě jednu místnost,
  porovná se s místností, kde jeho robot strávil nejvíc času za posledních 20 s kola před poradou.
  Když nesedí (a v té místnosti nebyl ani chvíli), věta dostane červené „Nesedí: byl v …“. Když si hra není jistá, nic neoznačí. Boti, kteří se brání,
  se porovnávají s tím, kde opravdu byli.
- Zvuky jen u událostí z přehrání, hudba při sledování mlčí a po zavření se vrátí. Okno se zavře při návratu do přípravny.
- **Nahrává jen hostitel** a záznam pošle **až po konci kola** (nikdy během kola ani porady, prozradil by sabotéry),
  a to jen lidem, kteří kolo hráli a jsou pořád připojení. Kdo odešel, toho převezme autopilot a nahrává se dál.
- Funguje v sólu s boty, na vlastních mapách i v módech bez porad. Za sledování nejsou odměny.

## 6. Přípravna

**Vzhled:** 12 barev (každý hráč má jinou), 6 světel, 4 kovy, 5 vzorů, 7 ozdob, 10 nálepek
a přezdívka do 12 znaků. Vzhled se ukládá v prohlížeči.

**Setkání:** pohyb ve 3D, chat, 3 gesta, seznam hráčů, připravenost a kód nebo odkaz
na místnost. Hostitel může hráče odebrat.

**Nastavení (mění jen hostitel, ostatní ho vidí)**

| Skupina | Co jde nastavit |
|---|---|
| Hráči | nejvyšší počet, doplnění boty |
| Role | sabotéři celkem (1–3) a počet každé speciální role |
| Čekání | zhasnutí, schopnost, sabotáž, průlez, čas na odčerpání vody |
| Hra | úkoly, perly, rychlost, dosah zhasnutí, dohled botů |
| Porada | délka, počet zvonění, zobrazení týmu po hlasování |

Předvolby: **Klasika**, **Rychlá hra**, **Všechny role**.
Rozsahy a výchozí hodnoty jsou jen v `js/config.js`.

## 7. Online hra

- **Jen pro přihlášené.** Bez účtu se hraje jen s boty. Vytvořit online hru, Připojit se a Veřejné hry nepřihlášenému
  napíšou „Online hra je jen pro přihlášené…“ a otevřou okno Účet. Databáze to hlídá taky: kanál místnosti pustí jen
  přihlášeného hráče, ne anonymní účet (migrace 008, zkouška `supabase/test-online.sql`).
- Spojení WebRTC. Navázat ho pomůže kanál Supabase Realtime (bez Supabase server PeerJS).
  Nabídky spojení jsou šifrované, takže z kanálu nejde vyčíst IP adresy. Hostitel počítá celé kolo.
- Hra nemá vlastní TURN server. V sítích, kde přímé spojení nejde, se hráči nespojí.
- Bezplatný projekt Supabase se po týdnu bez používání uspí. Pak je potřeba ho v Supabase probudit.
- Hru s místností spojí kód o 6 znacích. V odkazu je za `#`, takže se neposílá webovému serveru.
- Karta hostitele může být na pozadí. Když hostitel odejde, místnost skončí.
- Ke spuštěnému kolu se nejde připojit.
- **Kamarádi potřebují stejnou verzi hry.** Odkaz funguje jen tehdy, když je hra na webu,
  kam se dostanou. Jinak potřebují vlastní kopii a kód.
- V některých sítích (škola, firma, mobilní data) se přímé spojení nemusí podařit.

## 8. Účty, statistiky a žebříček

- Přihlášení **jen přes Kamosféru** (Supabase custom OAuth poskytovatel `custom:kamosfera`, scope `openid`). Hra nedostane e-mail ani jméno. Uloží se přezdívka, vzhled a výsledky. Staré e-mailové účty dál fungují v databázi, ale okno přihlášení e-mail už nenabízí.
- Výsledek se zapíše jen přihlášenému hráči po online kole aspoň se dvěma lidmi.
  Databáze určí tým podle role, dovolí nejvýš 1 zápis za 45 s a 100 denně.
- V žebříčku je jen přezdívka a součty, a to jen po výslovném souhlasu.
- **Kamarádi:** přidání podle přezdívky, žádost, přijetí nebo odmítnutí, odebrání. Z přípravny online hry jde
  kamaráda pozvat, pozvánka se mu ukáže v menu (platí 10 minut). Tabulky `friends` a `invites` jdou jen přes funkce databáze.
- Po návratu z Kamosféry hra s tokenem Kamosféry (jen v paměti) zavolá `hra_profil` v Kamosféře a uloží přezdívku, body a kámoše přes `kamosfera_sync` (migrace 006). Kámoši z Kamosféry se stanou kamarády ve hře, jen když se uvedou oba (označení „Kamarád z Kamosféry“, ve hře je odebrat nejde). Body jsou jen na ukázku. Hráč v Kamosféře povoluje přístup na stránce `/oauth/souhlas` a ruší ho v Nastavení → Hry s přístupem.
- Účet jde smazat ve hře i se všemi výsledky. Podrobnosti jsou v `privacy.html`.
- **Výsledky posílá hra hráče, takže je jde zfalšovat.** Žebříček je jen pro zábavu.

## 9. Moje stanice, sbírka a obchod

- **Moje stanice** (pro přihlášené): bubliny, skeny, fotky a záložky Obchod, Sbírka, Statistiky, Účet.
  Přihlášený hráč nemusí psát přezdívku, hra použije tu z účtu.
- **Bubliny** za výhru: 10 v online hře, 5 s boty. Utrácí se v obchodě.
- **Skeny** zvířat u oken stanice (📷 / P, zvíře držet chvíli v hledáčku): nejvýš 3 za kolo.
  Utrácí se v obchodě spolu s bublinami.
- **Fotky** vzácných ryb: ryba se ukáže asi v 60 % kol, plave sem a tam a musí být v hledáčku
  2,5 s. Nejvýš 1 fotka za kolo. Fotky se neutrácejí, za počet fotek se odemkne kosmetika.
- Ceny, odměny a zvířata jsou v `js/catalog.js`. Odměny počítá a omezuje databáze.
- **Hudba:** kalimba hraná syntézou: světlejší v menu a přípravně, tišší a tajemnější v kole,
  řídká při poradě. Vypíná se v menu (Hudba) nebo klávesou N se všemi zvuky.
- **Průlezy:** dvě sítě po čtyřech. Sabotér uvnitř vidí okolí průlezu, vybere cíl (1–3) nebo vyleze (C).
  Ostatní ho nevidí, ale kdo na průlez dohlédne, vidí pootevřený poklop. Uvnitř nejvýš 25 s.
- **Pozorovací moduly:** v Doku ponorky a v Tlakové komoře. Hráč vypluje ven a 25 s (kyslík) může
  fotit zvířata bez okna. Robot mezitím stojí u modulu a může být zhasnut. Pak 30 s doplňování.
- **Tvary místností:** zkosené rohy, výklenky a tvar L.
- **Cesta k úkolu:** klepnutím na úkol v seznamu (na počítači i klávesou T: nejbližší, další, … a nakonec vypnout) se zapne zlatá šipka
  se vzdáleností a světýlka na podlaze. Druhé klepnutí ji vypne, hotový úkol taky. Při sabotáži vede šipka k opravě (červená),
  při rušení signálu se cesta k úkolům neukazuje. Sabotér ji nemá.
- **Menu v kole:** pokračovat, moje role, zvuk, odejít (s otázkou, hostitel vidí, že hra skončí všem). Hra mezitím běží dál.
  Klepnutím na název role se její popis ukáže znovu.
- **Mobil:** klávesy se neukazují, dlouhý seznam úkolů se posouvá a nezakrývá joystick (na malém telefonu na šířku je joystick menší). Akční tlačítka jsou výš, dole vpravo je plocha na otáčení pohledu.
- **Pomalé načítání:** když se 3D nenačte do 20 s nebo vůbec, tlačítko „Hrát s boty“ nabídne „zkusit znovu“ (znovu načte stránku). Když načítání mezitím doběhne, tlačítko je zase normální.

## 10. Bezpečnost a soukromí

| Riziko | Ochrana |
|---|---|
| Vydávání se za jiného hráče | Totožnost určuje spojení, ne obsah zprávy. |
| Teleport, rychlý pohyb, chození zdí | Hostitel kontroluje rychlost i trasu a chybný krok vrátí. |
| Falešné zhasnutí, úkol, hlas nebo sabotáž | Hostitel ověří roli, místo, čekání a stav kola. |
| Zjištění rolí a hlasů | Každý hráč dostane vlastní pohled jen s tím, co smí vědět. |
| Změna nastavení nebo vyhození hráče | Jsou to funkce hostitele, zpráva po síti pro ně neexistuje. |
| Zahlcení | Limit zpráv, čekajících spojení, hráčů, délky textu a četnosti chatu. |
| Vložení HTML do jména nebo chatu | Text se čistí a vypisuje jen přes `textContent`. |
| Nadávky a osobní údaje v chatu | `cleanChat` je zakryje u hostitele i u každého hráče, sprostá přezdívka se změní na „Robot“, hráče jde ztlumit. |
| Podvržené knihovny | Pevné verze, kontrolní otisk (SRI) a CSP na Vercelu. |
| Cizí účet nebo výsledky | RLS: každý vidí a mění jen svůj profil, výsledky jen přes kontrolovanou funkci. |
| Odposlech spojovacího kanálu | Nabídky spojení jsou šifrované klíčem jen pro hostitele a hráče. |

**Co ochrana neřeší**
- **Hostitel může podvádět,** protože hra běží u něj. Vyřešil by to jen vlastní server.
- **Upravený klient vidí polohu robotů do 34 m,** i když jsou za zdí, a pozná přelud.
- **Minihru nebo energii na běh jde v upraveném klientovi obejít.** Místo, nejkratší čas
  a nejvyšší rychlost hostitel hlídá dál.
- **Hráči mohou navzájem zjistit svou IP adresu.** Hra na to v menu upozorňuje.
- **Filtr chatu není neprůstřelný.** Zakryje běžná sprostá slova česky, slovensky a anglicky (i „k0k0t“ a „k u r v a“), telefon, e-mail a odkaz.
  Kdo chce, najde způsob, jak ho obejít. Proto jde každého hráče ztlumit (v přípravně a v menu kola) a hostitel ho může z přípravny vyhodit.
- **Three.js se načítá z unpkg bez SRI.** CSP povoluje jen pevnou verzi, ale lepší by bylo mít knihovny u hry.
- **Kdo zná kód, může se vydávat za hostitele** pro nově připojené. Kód proto posílej jen kamarádům.
- **Bez vlastního SMTP** posílá Supabase jen málo ověřovacích e-mailů a jen členům týmu projektu.

## 11. Kvalita

- Hra běží v aktuálním Chromu a Edgi, na počítači i dotykových zařízeních, a potřebuje internet.
- Sama upravuje rozlišení a záři podle plynulosti. Cíl je aspoň 30 FPS na integrované grafice.
- Jedna zpráva má i v plné místnosti méně než 16 kB.
- Prvky jdou ovládat klávesnicí a mají popisky. Samotné 3D hraní není přístupné pro čtečky.

## 12. Jak poznáme, že je hotovo

- [x] `node tests/run.js` projde bez chyby.
- [x] Dva klienti se spojí přes PeerJS, sejdou se v přípravně a začnou kolo.
- [x] Host nezmění nastavení, neteleportuje se a nedostane cizí role.
- [x] Po odchodu hráče kolo pokračuje.
- [x] Simulované zápasy všech předvoleb skončí a boti nechodí zdí.
- [x] `node tests/zatez.js 3000`: tisíce kol s náhodným nastavením, hráči, kteří hrají i zlobí, a kontrolou, že nic neprozradí role.
- [x] První ponor a Dnešní výzva v prohlížeči, porada na počítači i na mobilu (320 × 568, 390 × 844, 568 × 320, 844 × 390).
- [x] Šifrované spojování ve dvou kartách včetně CSP, špatného kódu, zahlcení a odchodu hostitele
  (se zkušebním kanálem místo Supabase).
- [x] Spojení přes skutečný Supabase a celé online kolo na hlubina9.vercel.app (dvě karty, jeden počítač).
- [x] Práva v databázi: nepřihlášený dostane jen žebříček, nic jiného nepřečte ani nezapíše.
- [ ] Registrace, přihlášení, statistiky, žebříček a smazání účtu se skutečným účtem
  (čeká na vyřešení ověřovacích e-mailů).
- [x] Odměny a obchod nanečisto v databázi: limity, nákupy, cizí data i nepřihlášený.
- [x] Skenování zvířete oknem, zámky v šatníku, Moje stanice (s falešným přihlášením).
- [x] Přehrání kola v sólu s boty: výchozí i vlastní mapa, bitva, porada se značkou Nesedí, mobil na výšku i na šířku.
- [ ] Přehrání kola online u hosta (dva přihlášené účty).
- [ ] Skutečný nákup a odměny po kole s opravdovým účtem.
- [ ] Fotka vzácné ryby v opravdové hře a mobil na skutečném telefonu.
- [ ] Celá hra na dvou počítačích v různých sítích.
- [ ] Hra s 5 a více lidmi.
- [ ] Hraní a změřené FPS na skutečném mobilu a na Intel HD.
- [ ] Vyvážení podle her se skutečnými lidmi.

## 13. Další nápady

1. Vlastní SMTP pro e-maily (ověření a zapomenuté heslo).
2. Přidat knihovny přímo ke hře.
3. Dovolit návrat do kola po výpadku spojení.
4. Vlastní TURN server pro sítě, kde přímé spojení nefunguje.
5. Druhá vlastní mapa a nové minihry.
