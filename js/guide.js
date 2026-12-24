// HLUBINA 9 – první ponor: krátké výukové kolo s boty, které krok za krokem ukáže, jak se hraje.
// Kroky jen čtou, co hráč vidí (now), a radí. Trenér (coach) běží u hostitele a drží sabotéra zpátky, než hráč umí základy.
(function () {
  'use strict';
  const H9 = window.H9;
  // Méně robotů a úkolů, sabotér čeká, porada je dlouhá
  const SETTINGS = { fillTo: 5, saboteurs: 1, nSonar: 0, nMech: 0, tasks: 4, killCd: 45, sabCd: 60, meetTime: 90, bells: 1 };
  const HOLD = 999;                                 // sabotér zatím nezhasíná (čekání v sekundách)

  // text(t) = rada, t = dotyková obrazovka. start = co se na začátku kroku stane. done(now) = splněno.
  // now: { walked, atTask, done, map, sab, meeting, alive, t } – t = sekund od začátku kroku
  const STEPS = [
    { icon: 'turn', text: (t) => (t ? 'Levým kolečkem choď, tažením vpravo dole se rozhlížej.' : 'Klikni do hry a rozhlížej se myší. Choď klávesami W, A, S, D, běháš se Shiftem.'),
      done: (n) => n.walked > 5 },
    { icon: 'map', start: (c) => c.goTask(), text: () => 'Jdi po zlatých šipkách ke svému prvnímu úkolu. Všechny úkoly máš v seznamu.',
      done: (n) => n.atTask || n.done > 0 },
    { icon: 'hand', text: (t) => 'Jsi u pultu. ' + (t ? 'Klepni na Použít' : 'Zmáčkni E') + ' a splň úkol.', done: (n) => n.done > 0 },
    { icon: 'map', text: (t) => (t ? 'Klepni na Mapu' : 'Zmáčkni M') + '. Uvidíš celou stanici, sebe a svoje úkoly.', done: (n) => n.map },
    { icon: 'warn', start: (c) => c.sabotage(), text: () => 'Sabotér ruší signál! Jdi po červených šipkách a oprav to.', done: (n) => !n.sab && n.t > 1 },
    { icon: 'bell', start: (c) => c.goBell(), text: (t) => 'Svolej poradu: dojdi ke zvonu a ' + (t ? 'klepni na Použít.' : 'zmáčkni E.'), done: (n) => n.meeting },
    { icon: 'megaphone', text: () => '', done: (n) => !n.meeting },
    { icon: 'trophy', start: (c) => c.release(), text: (t) => 'Základy umíš! Teď už sabotér opravdu zhasíná. Když najdeš zhaslého robota, ' + (t ? 'klepni na Nahlásit.' : 'zmáčkni R.') + ' Dodělej úkoly, nebo sabotéra odhalte.',
      done: (n) => n.t > 14 },
  ];
  const LEARNED = STEPS.length - 1;                 // od tohohle kroku je výuka hotová

  let on = false, at = 0, since = 0, coach = null;
  const box = () => document.getElementById('coach');
  function show(touch) {
    const step = STEPS[at], b = box(), text = step ? step.text(touch) : '';
    b.hidden = !text;
    if (!text) return;
    b.querySelector('span').replaceChildren(H9.icon(step.icon));
    b.querySelector('b').textContent = 'První ponor · ' + Math.min(at + 1, LEARNED) + ' z ' + LEARNED;
    b.querySelector('p').textContent = text;
  }
  H9.guide = {
    SETTINGS, HOLD,
    get on() { return on; },
    get learned() { return at >= LEARNED; },
    // coach = { goTask, goBell, sabotage, release } z game.js
    start(c, now, touch) { on = true; at = 0; since = now; coach = c; show(touch); },
    stop() {
      if (!on) return;
      on = false;
      box().hidden = true;
      coach.release();
      coach = null;
    },
    step(n, now, touch) {
      if (!on) return;
      if (!n.alive) { H9.guide.stop(); return; }
      n.t = now - since;
      if (!STEPS[at].done(n)) return;
      since = now;
      if (++at >= STEPS.length) { at = STEPS.length - 1; H9.guide.stop(); return; }
      if (STEPS[at].start) STEPS[at].start(coach);
      show(touch);
      H9.sound.good();
    },
  };
})();
