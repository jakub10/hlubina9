// HLUBINA 9 – hudba z kalimby. Žádné nahrávky: každý tón se skládá z čistých
// vln (tělo, kovový podtón a ťuknutí do plíšku) a melodie se pořád trochu mění.
// Nálady: menu, lobby, game, meeting, off. Hlasitost řídí H9.sound (klávesa N).
(function () {
  'use strict';
  const H9 = window.H9;
  const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12);        // MIDI číslo -> Hz

  // Stupnice jako na kalimbě (pentatonika, nic nezní falešně)
  const SCALES = {
    light: [60, 62, 64, 67, 69, 72, 74, 76, 79, 81, 84],        // C dur
    deep: [57, 60, 62, 64, 67, 69, 72, 74, 76, 79, 81],         // a moll
  };
  // Krátké vlastní motivy: čísla = stupně stupnice, null = pauza, 8 osmin = 1 takt
  const MOTIFS = [
    [4, null, 5, 6, 5, null, 4, 2],
    [3, null, 4, null, 2, 3, 1, null],
    [5, 6, 7, null, 6, 5, 4, null],
    [2, null, 1, 2, 3, null, null, null],
    [7, null, 6, 5, 6, null, 8, null],
    [4, 5, 4, 2, 1, null, 0, null],
    [0, 2, 4, 5, 4, null, 2, null],
    [6, null, null, 5, 4, 5, 3, null],
  ];
  const MOODS = {
    menu: { scale: 'light', bass: [48, 45, 41, 43], beat: 0.34, vol: 0.5, cut: 6000, density: 1 },
    lobby: { scale: 'light', bass: [48, 45, 41, 43], beat: 0.32, vol: 0.42, cut: 6000, density: 1 },
    game: { scale: 'deep', bass: [45, 41, 48, 43], beat: 0.42, vol: 0.26, cut: 2600, density: 0.8 },
    meeting: { scale: 'deep', bass: [45, 43, 41, 40], beat: 0.5, vol: 0.2, cut: 3200, density: 0.45 },
  };

  let ac = null, bus = null, filter = null, noise = null, mood = 'off', on = true;
  let nextT = 0, step = 0, phrase = [], timer = 0;
  const rnd = Math.random;

  function build(ctx) {
    ac = ctx.ac;
    bus = ac.createGain();
    bus.gain.value = 0;
    filter = ac.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 6000;
    // Dozvuk jako ve velké podmořské hale (uměle vytvořený)
    const rev = ac.createConvolver(), len = Math.floor(ac.sampleRate * 2.8), imp = ac.createBuffer(2, len, ac.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = imp.getChannelData(c);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
    }
    rev.buffer = imp;
    const wet = ac.createGain(); wet.gain.value = 0.45;
    const echo = ac.createDelay(1), fb = ac.createGain(), echoGain = ac.createGain();
    echo.delayTime.value = 0.36; fb.gain.value = 0.28; echoGain.gain.value = 0.18;
    bus.connect(filter);
    filter.connect(ctx.master);
    filter.connect(rev).connect(wet).connect(ctx.master);
    filter.connect(echo).connect(fb).connect(echo);
    echo.connect(echoGain).connect(ctx.master);
    // Krátký šum na ťuknutí do plíšku
    noise = ac.createBuffer(1, Math.floor(ac.sampleRate * 0.03), ac.sampleRate);
    const nd = noise.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = (Math.random() * 2 - 1) * (1 - i / nd.length);
  }

  // Jeden tón kalimby
  function pluck(midi, t, vel) {
    t = Math.max(ac.currentTime + 0.005, t);                // nikdy do minulosti
    const f = NOTE(midi), ring = Math.max(0.9, 3.2 - (midi - 48) * 0.05);
    const out = ac.createGain();
    out.gain.setValueAtTime(0.0001, t);
    out.gain.exponentialRampToValueAtTime(vel, t + 0.004);
    out.gain.exponentialRampToValueAtTime(0.0001, t + ring);
    out.connect(bus);
    const body = ac.createOscillator();
    body.type = 'sine'; body.frequency.value = f;
    body.connect(out);
    // Kovový podtón plíšku, rychle zmizí
    const metal = ac.createOscillator(), mg = ac.createGain();
    metal.type = 'sine'; metal.frequency.value = f * 5.4;
    mg.gain.setValueAtTime(vel * 0.35, t);
    mg.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    metal.connect(mg).connect(bus);
    const oct = ac.createOscillator(), og = ac.createGain();
    oct.type = 'triangle'; oct.frequency.value = f * 2;
    og.gain.setValueAtTime(vel * 0.12, t);
    og.gain.exponentialRampToValueAtTime(0.0001, t + ring * 0.4);
    oct.connect(og).connect(bus);
    // ťuknutí
    const click = ac.createBufferSource(), bp = ac.createBiquadFilter(), cg = ac.createGain();
    click.buffer = noise;
    bp.type = 'bandpass'; bp.frequency.value = 2800 + midi * 10; bp.Q.value = 3;
    cg.gain.value = vel * 0.25;
    click.connect(bp).connect(cg).connect(bus);
    for (const o of [body, metal, oct]) { o.start(t); o.stop(t + ring + 0.05); }
    click.start(t);
  }

  // Nová fráze: 4 takty z motivů, s malými změnami, ať se neopakuje dokola
  function newPhrase() {
    const pick = () => MOTIFS[Math.floor(rnd() * MOTIFS.length)];
    const a = pick(), b = pick();
    const vary = (m) => m.map((n) => {
      if (n === null) return rnd() < 0.08 ? Math.floor(rnd() * 7) : null;
      if (rnd() < 0.12) return null;
      if (rnd() < 0.15) return Math.min(10, n + (rnd() < 0.5 ? 1 : 3));
      return n;
    });
    phrase = [...a, ...vary(b), ...vary(a), ...(rnd() < 0.5 ? pick() : vary(b))];
  }

  function tick() {
    const ctx = H9.sound.ctx();
    if (!ctx || mood === 'off' || !on || document.hidden) return;
    if (!ac) { build(ctx); apply(); }
    const m = MOODS[mood], scale = SCALES[m.scale];
    if (nextT < ac.currentTime + 0.02) nextT = ac.currentTime + 0.05;
    while (nextT < ac.currentTime + 0.3) {
      const inBar = step % 8, bar = Math.floor(step / 8) % 4;
      if (step % 32 === 0) newPhrase();
      const human = (rnd() - 0.5) * 0.016;
      if (inBar === 0) {                                     // basový tón a kvinta na začátku taktu
        pluck(m.bass[bar], nextT, 0.22);
        pluck(m.bass[bar] + 7, nextT + 0.02, 0.1);
      }
      const n = phrase[step % 32];
      if (n !== null && n !== undefined && rnd() < m.density) {
        pluck(scale[Math.min(scale.length - 1, n)], nextT + human, (inBar % 2 ? 0.11 : 0.15) * (0.8 + rnd() * 0.4));
        if (rnd() < 0.1) pluck(scale[Math.min(scale.length - 1, n + 2)], nextT + human + m.beat / 2, 0.07);   // ozdoba
      }
      nextT += m.beat;
      step++;
    }
  }

  function fade(to, s) {
    if (!ac) return;
    bus.gain.cancelScheduledValues(ac.currentTime);
    bus.gain.setValueAtTime(bus.gain.value, ac.currentTime);
    bus.gain.linearRampToValueAtTime(to, ac.currentTime + s);
  }
  function apply() {
    if (!ac) return;
    const m = MOODS[mood];
    fade(m && on ? m.vol : 0, m && on ? 2 : 0.8);
    if (m) filter.frequency.setTargetAtTime(m.cut, ac.currentTime, 0.8);
  }

  H9.music = {
    // Nálada podle toho, kde hráč je. Stejnou znovu nepřepíná.
    set(next) {
      if (next === mood || !(next === 'off' || MOODS[next])) return;
      const fromGame = mood === 'game' || mood === 'meeting', toGame = next === 'game' || next === 'meeting';
      mood = next;
      if (fromGame !== toGame) step = 0;                    // nová písnička při změně místa
      if (!ac && H9.sound.ctx()) build(H9.sound.ctx());
      apply();
    },
    enabled(v) { on = !!v; apply(); },
    get on() { return on; },
    get mood() { return mood; },
    start() { if (!timer) timer = setInterval(tick, 80); },
  };
})();
