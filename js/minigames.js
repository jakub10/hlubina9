// HLUBINA 9 – minihry. Každá dostane (box, win, every): box = kam kreslit,
// win() = splněno, every(fn) = volat každý snímek, dokud je okno otevřené.
(function () {
  'use strict';
  const H9 = window.H9, snd = () => H9.sound;
  const el = (tag, cls, text, parent) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    if (parent) parent.appendChild(n);
    return n;
  };
  const shuffle = (a) => {
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  };
  // text začínající „#“ je jméno ikony z icons.js
  const face = (b, text) => { if (String(text)[0] === '#') b.replaceChildren(H9.icon(text.slice(1))); else b.textContent = text; };
  const button = (parent, cls, text, fn) => {
    const b = el('button', cls, undefined, parent);
    face(b, text);
    b.type = 'button';
    b.addEventListener('click', () => { snd().click(); fn(b); });
    return b;
  };
  const canvas = (box, w, h) => {
    const c = el('canvas', 'mg-canvas', undefined, box);
    c.width = w; c.height = h;
    return c;
  };
  const slider = (box, label, value, fn) => {
    const row = el('label', 'mg-slider', undefined, box);
    el('span', '', label, row);
    const i = el('input', '', undefined, row);
    i.type = 'range'; i.min = 0; i.max = 100; i.value = value;
    i.addEventListener('input', () => fn(Number(i.value)));
    return i;
  };
  // Tlačítko, které se drží (myš, dotyk i mezerník)
  const holdButton = (box, text) => {
    const b = el('button', 'btn big', undefined, box), s = { down: false, released: false, el: b };
    face(b, text);
    b.type = 'button';
    const up = () => { if (s.down) { s.down = false; s.released = true; } };
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault(); s.down = true;
      try { b.setPointerCapture(e.pointerId); } catch (err) { /* nevadí */ }
    });
    ['pointerup', 'pointercancel', 'blur'].forEach((n) => b.addEventListener(n, up));
    b.addEventListener('keydown', (e) => { if (e.code === 'Space') { e.preventDefault(); s.down = true; } });
    b.addEventListener('keyup', (e) => { if (e.code === 'Space') { e.preventDefault(); up(); } });
    return s;
  };
  const bar = (box) => { const o = el('div', 'mg-bar', undefined, box); return el('i', '', undefined, o); };

  const GAMES = {
    algae: ['Klikni na řasu ve chvíli, kdy se její kruh rozzáří. Zasaď všech 6.', (box, win, every) => {
      const row = el('div', 'mg-grid three', undefined, box);
      let left = 6;
      for (let i = 0; i < 6; i++) {
        const s = { t: Math.random() * 3, ok: false };
        const b = button(row, 'mg-pot', '#sprout', () => {
          if (s.ok) return;
          if (!s.ripe) { snd().bad(); s.t = 0; return; }
          s.ok = true; face(b, '#plant'); b.className = 'mg-pot done';
          if (--left === 0) win();
        });
        every((dt) => {
          if (s.ok) return;
          s.t += dt;
          s.ripe = s.t % 3 > 1.7;
          b.classList.toggle('ripe', s.ripe);
        });
      }
    }],

    sonar: ['Posuvníky nastav tak, aby se obě vlny překryly.', (box, win, every) => {
      const c = canvas(box, 420, 180), g = c.getContext('2d');
      const goal = { f: 25 + Math.random() * 55, a: 30 + Math.random() * 60 };
      const my = { f: goal.f > 52 ? 10 : 95, a: goal.a > 60 ? 12 : 98 };
      slider(box, 'Frekvence', my.f, (v) => { my.f = v; });
      slider(box, 'Síla', my.a, (v) => { my.a = v; });
      let t = 0, hold = 0;
      const wave = (s, color, width) => {
        g.strokeStyle = color; g.lineWidth = width; g.beginPath();
        for (let x = 0; x <= 420; x += 3) g.lineTo(x, 90 + Math.sin(x * (0.015 + s.f * 0.0006) + t) * s.a * 0.78);
        g.stroke();
      };
      every((dt) => {
        t += dt * 2;
        const ok = Math.abs(goal.f - my.f) < 5 && Math.abs(goal.a - my.a) < 7;
        hold = ok ? hold + dt : 0;
        g.fillStyle = '#031a28'; g.fillRect(0, 0, 420, 180);
        wave(goal, 'rgba(255,200,90,.7)', 6);
        wave(my, ok ? '#8dffb0' : '#4fe3ff', 3);
        if (hold > 0.8) win();
      });
    }],

    bolts: ['Drž šroub a pusť ho, až bude ukazatel v zeleném poli.', (box, win, every) => {
      let left = 4;
      for (let i = 0; i < 4; i++) {
        const row = el('div', 'mg-bolt', undefined, box), h = holdButton(row, '#nut');
        const fill = bar(row);
        fill.parentElement.classList.add('zone');
        let v = 0, ok = false;
        every((dt) => {
          if (ok) return;
          if (h.down) v = Math.min(100, v + dt * 55);
          if (h.released) {
            h.released = false;
            if (v >= 65 && v <= 85) {
              ok = true; h.el.disabled = true; face(h.el, '#check'); snd().click();
              if (--left === 0) win();
            } else { v = 0; snd().bad(); }
          }
          fill.style.width = v + '%';
        });
      }
    }],

    pairs: ['Otáčej nálepky a najdi všechny tři dvojice.', (box, win) => {
      const row = el('div', 'mg-grid three', undefined, box);
      let first = null, lock = false, left = 3;
      shuffle(['octopus', 'octopus', 'shell', 'shell', 'crab', 'crab']).forEach((pic) => {
        const b = button(row, 'mg-pot', '?', () => {
          if (lock || b === first || b.disabled) return;
          face(b, '#' + pic);
          b.dataset.pic = pic;
          if (!first) { first = b; return; }
          const a = first;
          first = null;
          if (a.dataset.pic === pic) {
            a.disabled = b.disabled = true;
            a.classList.add('done'); b.classList.add('done');
            if (--left === 0) win();
          } else {
            lock = true;
            setTimeout(() => { face(a, '?'); face(b, '?'); a.dataset.pic = b.dataset.pic = ''; lock = false; }, 750);
          }
        });
      });
    }],

    memory: ['Sleduj světla a potom je zopakuj ve stejném pořadí.', (box, win, every) => {
      const row = el('div', 'mg-grid two', undefined, box), info = el('p', 'mg-info', 'Sleduj…', box);
      const seq = Array.from({ length: 4 }, () => Math.floor(Math.random() * 4));
      let t = -0.6, show = true, pos = 0;
      const pads = [0, 1, 2, 3].map((i) => button(row, 'mg-pad p' + i, ['#diamond', '#dot', '#triangle', '#star'][i], () => {
        if (show) return;
        if (i !== seq[pos]) { snd().bad(); info.textContent = 'Ještě jednou, sleduj…'; show = true; t = -0.8; pos = 0; return; }
        info.textContent = ++pos + ' / ' + seq.length;
        if (pos === seq.length) win();
      }));
      every((dt) => {
        if (!show) return;
        t += dt;
        const k = Math.floor(t / 0.7);
        pads.forEach((p, i) => p.classList.toggle('lit', t >= 0 && k < seq.length && seq[k] === i && t % 0.7 < 0.48));
        if (k >= seq.length) { show = false; info.textContent = 'Teď ty!'; }
      });
    }],

    feed: ['Klikáním hoď krmení přímo k šesti hladovým rybám.', (box, win, every) => {
      const c = canvas(box, 420, 230), g = c.getContext('2d');
      const list = Array.from({ length: 6 }, (_, i) => ({
        x: Math.random() * 420, y: 30 + i * 33, v: (i % 2 ? 1 : -1) * (45 + Math.random() * 55), fed: false,
        c: ['#ffb45c', '#5de8ff', '#ff8fb3'][i % 3],
      }));
      c.addEventListener('pointerdown', (e) => {
        const r = c.getBoundingClientRect();
        const x = (e.clientX - r.left) * 420 / r.width, y = (e.clientY - r.top) * 230 / r.height;
        const f = list.find((q) => !q.fed && Math.hypot(q.x - x, q.y - y) < 30);
        if (!f) return;
        f.fed = true; snd().click();
        if (list.every((q) => q.fed)) win();
      });
      every((dt) => {
        const bg = g.createLinearGradient(0, 0, 0, 230);
        bg.addColorStop(0, '#0d6a80'); bg.addColorStop(1, '#052636');
        g.fillStyle = bg; g.fillRect(0, 0, 420, 230);
        for (const f of list) {
          f.x = (f.x + f.v * dt + 480) % 480;
          const s = Math.sign(f.v), x = f.x - 30;
          g.globalAlpha = f.fed ? 0.35 : 1;
          g.fillStyle = f.c;
          g.beginPath(); g.ellipse(f.x, f.y, 19, 10, 0, 0, 7); g.fill();
          g.beginPath(); g.moveTo(f.x - s * 15, f.y); g.lineTo(f.x - s * 29, f.y - 10); g.lineTo(f.x - s * 29, f.y + 10); g.fill();
          g.fillStyle = '#04202c'; g.beginPath(); g.arc(f.x + s * 11, f.y - 2, 2.5, 0, 7); g.fill();
          g.globalAlpha = 1;
          if (f.fed) H9.drawIcon(g, 'heart', x + 30, f.y - 18, 14, '#8dffb0');
        }
      });
    }],

    timing: ['Zmáčkni PUMPOVAT, když je ukazatel v zeleném poli. Třikrát.', (box, win, every) => {
      const c = canvas(box, 420, 80), g = c.getContext('2d'), info = el('p', 'mg-info', '0 / 3', box);
      let t = 0, n = 0, zone = 0.55;
      const pos = () => (Math.sin(t) + 1) / 2;
      button(box, 'btn big', 'PUMPOVAT', () => {
        if (Math.abs(pos() - zone) < 0.1) { n++; zone = 0.2 + Math.random() * 0.6; } else { snd().bad(); n = Math.max(0, n - 1); }
        info.textContent = n + ' / 3';
        if (n >= 3) win();
      });
      every((dt) => {
        t += dt * (1.9 + n * 0.35);
        g.fillStyle = '#031a28'; g.fillRect(0, 0, 420, 80);
        g.fillStyle = '#2bb673'; g.fillRect((zone - 0.1) * 400 + 10, 14, 80, 52);
        g.fillStyle = '#fff'; g.fillRect(pos() * 400 + 7, 6, 6, 68);
      });
    }],

    match: ['Který vzorek má stejný tvar i počet teček? Urči tři.', (box, win) => {
      const big = canvas(box, 130, 130), row = el('div', 'mg-grid three', undefined, box), info = el('p', 'mg-info', '0 / 3', box);
      let n = 0;
      const draw = (cv, s) => {
        const g = cv.getContext('2d');
        g.clearRect(0, 0, 130, 130);
        g.fillStyle = '#b58cff'; g.beginPath();
        for (let i = 0; i <= 80; i++) {
          const a = (i / 80) * Math.PI * 2, r = 44 + Math.cos(a * s.p) * 13;
          g.lineTo(65 + Math.cos(a) * r, 65 + Math.sin(a) * r);
        }
        g.fill();
        g.fillStyle = '#fff';
        for (let i = 0; i < s.n; i++) {
          const a = (i / s.n) * Math.PI * 2;
          g.beginPath(); g.arc(65 + Math.cos(a) * 17, 65 + Math.sin(a) * 17, 5, 0, 7); g.fill();
        }
      };
      const round = () => {
        const goal = { p: 3 + Math.floor(Math.random() * 4), n: 2 + Math.floor(Math.random() * 4) };
        draw(big, goal);
        row.replaceChildren();
        shuffle([{ ...goal, ok: true }, { p: goal.p, n: goal.n + 1 }, { p: goal.p + 1, n: goal.n }]).forEach((s) => {
          const b = button(row, 'mg-pot wide', '', () => {
            if (s.ok) n++; else { snd().bad(); n = 0; }
            info.textContent = n + ' / 3';
            if (n >= 3) win(); else round();
          });
          b.setAttribute('aria-label', s.p + ' laloků, ' + s.n + ' teček');
          draw(canvas(b, 130, 130), s);
        });
      };
      round();
    }],

    pressure: ['Nastav všechny tři ventily do zelených polí.', (box, win, every) => {
      const list = [0, 1, 2].map((i) => {
        const goal = 25 + Math.random() * 60, s = { v: 0, goal };
        const tube = el('div', 'mg-bar', undefined, box), zone = el('b', '', undefined, tube), fill = el('i', '', undefined, tube);
        zone.style.left = goal - 7 + '%';
        slider(box, 'Ventil ' + (i + 1), 0, (v) => { s.v = v; fill.style.width = v + '%'; });
        return s;
      });
      let hold = 0;
      every((dt) => {
        hold = list.every((s) => Math.abs(s.v - s.goal) < 7) ? hold + dt : 0;
        if (hold > 0.7) win();
      });
    }],

    circuit: ['Otáčej díly, aby proud došel zleva až doprava.', (box, win) => {
      // Cesta 4 × 3; čísla = otevřené strany (0 nahoře, 1 vpravo, 2 dole, 3 vlevo)
      const path = [[3, 2], null, [2, 1], [3, 1], [0, 2], null, [0, 2], null, [0, 1], [3, 1], [3, 0], null];
      const row = el('div', 'mg-grid four', undefined, box), tiles = [];
      const same = (a, b) => a.length === b.length && a.every((v) => b.includes(v));
      const now = (t) => t.sides.map((s) => (s + t.turn) % 4);
      path.forEach((sides, i) => {
        if (!sides) { el('span', 'mg-tile empty', '', row); return; }
        const t = { sides, turn: 1 + (i % 2) * 2 };
        const b = button(row, 'mg-tile', '', () => { t.turn = (t.turn + 1) % 4; paint(); });
        b.setAttribute('aria-label', 'Otočit díl ' + (i + 1));
        const cv = canvas(b, 64, 64);
        t.draw = (on) => {
          const g = cv.getContext('2d');
          g.clearRect(0, 0, 64, 64);
          g.strokeStyle = on ? '#fff07a' : '#4f7f95'; g.lineWidth = 12; g.lineCap = 'round'; g.lineJoin = 'round';
          const p = now(t).map((s) => [[32, 0], [64, 32], [32, 64], [0, 32]][s]);
          g.beginPath(); g.moveTo(...p[0]); g.lineTo(32, 32); g.lineTo(...p[1]); g.stroke();
        };
        tiles.push(t);
      });
      const paint = () => {
        const ok = tiles.map((t) => same(now(t), t.sides));
        tiles.forEach((t, i) => t.draw(ok[i]));
        if (ok.every(Boolean)) win();
      };
      paint();
    }],

    fix: ['Drž tlačítko, dokud se oprava nedokončí.', (box, win, every) => {
      const fill = bar(box), h = holdButton(box, 'OPRAVOVAT (drž)');
      let v = 0;
      every((dt) => {
        v = Math.max(0, Math.min(100, v + dt * (h.down ? 36 : -25)));
        fill.style.width = v + '%';
        if (v >= 100) win();
      });
    }],
  };
  H9.GAMES = GAMES;

  let current = null;
  H9.minigame = {
    get isOpen() { return !!current; },
    open(type, title, onDone) {
      if (!Object.hasOwn(GAMES, type)) return;
      this.close();
      const [help, build] = GAMES[type];
      const root = document.getElementById('task'), box = document.getElementById('task-body');
      document.getElementById('task-title').textContent = title;
      document.getElementById('task-help').textContent = help;
      box.replaceChildren();
      root.hidden = false;
      const me = { ticks: [], won: false };
      current = me;
      build(box, () => {
        if (me.won || current !== me) return;
        me.won = true;
        H9.sound.good();
        root.classList.add('won');
        setTimeout(() => { if (current === me) { this.close(); onDone(); } }, 550);
      }, (fn) => me.ticks.push(fn));
    },
    update(dt) { if (current && !current.won) for (const f of current.ticks) f(dt); },
    close() {
      current = null;
      const root = document.getElementById('task');
      root.hidden = true;
      root.classList.remove('won');
    },
  };
})();
