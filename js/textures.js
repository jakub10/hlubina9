// HLUBINA 9 – povrch stanice: odřený kov, nýty, rez a stopy po vodě.
// Všechno se kreslí kódem při načtení hry, nic se nestahuje. Používá to world.js.
(function () {
  'use strict';
  const H9 = window.H9;

  // Vlastní náhoda: obrázky jsou pokaždé stejné a nemíchají se do rozmístění skal a ryb
  function random(seed) {
    let s = seed;
    return () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  }

  // ---------- štětce ----------
  function brushes(g, r) {
    const b = {
      // Měkká skvrna (patina, vlhkost, rez)
      spot(x, y, rad, rgb, a, sy = 1) {
        g.save();
        g.translate(x, y); g.scale(1, sy);
        const gr = g.createRadialGradient(0, 0, 0, 0, 0, rad);
        gr.addColorStop(0, `rgba(${rgb},${a})`);
        gr.addColorStop(0.55, `rgba(${rgb},${a * 0.45})`);
        gr.addColorStop(1, `rgba(${rgb},0)`);
        g.fillStyle = gr;
        g.fillRect(-rad, -rad, rad * 2, rad * 2);
        g.restore();
      },
      // Plech: světlá hrana nahoře a vlevo, tmavá dole a vpravo, takže vypadá vystouplý
      plate(x, y, w, h, tone = '#8d979b') {
        g.fillStyle = 'rgba(8,14,18,.75)'; g.fillRect(x - 3, y - 3, w + 6, h + 6);
        g.fillStyle = tone; g.fillRect(x, y, w, h);
        const gr = g.createLinearGradient(0, y, 0, y + h);
        gr.addColorStop(0, 'rgba(255,255,255,.12)'); gr.addColorStop(0.4, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(0,0,0,.22)');
        g.fillStyle = gr; g.fillRect(x, y, w, h);
        for (let i = 0; i < (w * h) / 5200; i++) {
          const dark = r() > 0.45;
          b.spot(x + r() * w, y + r() * h, 14 + r() * 46, dark ? '18,28,34' : '205,215,215', 0.05 + r() * 0.13, 0.5 + r() * 0.8);
        }
        g.fillStyle = 'rgba(235,245,245,.5)'; g.fillRect(x, y, w, 2.5); g.fillRect(x, y, 2, h);
        g.fillStyle = 'rgba(0,0,0,.5)'; g.fillRect(x, y + h - 3, w, 3); g.fillRect(x + w - 2.5, y, 2.5, h);
        b.edges(x, y, w, h);
      },
      // Odřené hrany: ošoupaný lak, pod kterým je vidět holý kov nebo rez
      edges(x, y, w, h) {
        for (let i = 0; i < (w + h) / 9; i++) {
          const t = r(), k = Math.floor(r() * 4), l = 3 + r() * 16, d = 1 + r() * 4;
          g.fillStyle = r() > 0.4 ? `rgba(214,224,224,${0.2 + r() * 0.4})` : `rgba(112,62,34,${0.3 + r() * 0.4})`;
          if (k < 2) g.fillRect(x + t * (w - l), k ? y + h - d - 2 : y + 1, l, d);
          else g.fillRect(k === 2 ? x + 1 : x + w - d - 2, y + t * (h - l), d, l);
        }
      },
      rivet(x, y, rad = 6) {
        g.fillStyle = 'rgba(0,0,0,.5)'; g.beginPath(); g.arc(x + 1.5, y + 2.5, rad + 1.5, 0, 7); g.fill();
        g.fillStyle = '#707b80'; g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill();
        g.fillStyle = 'rgba(240,248,248,.65)'; g.beginPath(); g.arc(x - rad * 0.3, y - rad * 0.35, rad * 0.45, 0, 7); g.fill();
      },
      // Řada nýtů, z některých teče rez
      rivets(x0, y0, x1, y1, n, rust = 0.25) {
        for (let i = 0; i < n; i++) {
          const x = x0 + (x1 - x0) * i / Math.max(1, n - 1), y = y0 + (y1 - y0) * i / Math.max(1, n - 1);
          if (r() < rust) b.drip(x, y, 5 + r() * 7, 30 + r() * 110);
          b.rivet(x, y);
        }
      },
      // Pramínek rzi stékající dolů
      drip(x, y, w, h) {
        const gr = g.createLinearGradient(0, y, 0, y + h);
        gr.addColorStop(0, 'rgba(116,60,28,.6)'); gr.addColorStop(0.35, 'rgba(116,62,32,.3)'); gr.addColorStop(1, 'rgba(116,62,32,0)');
        g.fillStyle = gr;
        g.fillRect(x - w / 2, y, w, h);
        g.fillRect(x - w / 5, y, w / 2.5, h * 1.15);
        b.spot(x, y, w * 1.5, '104,52,24', 0.45);
      },
      scratches(x, y, w, h, n, flat = false) {
        g.lineCap = 'round';
        for (let i = 0; i < n; i++) {
          const a = flat ? r() * Math.PI : 0.5 + (r() - 0.5) * 1.6, l = 8 + r() * r() * 90, X = x + r() * w, Y = y + r() * h;
          g.strokeStyle = r() > 0.35 ? `rgba(225,235,235,${0.1 + r() * 0.3})` : `rgba(10,16,20,${0.15 + r() * 0.3})`;
          g.lineWidth = 0.6 + r() * 1.4;
          g.beginPath(); g.moveTo(X, Y); g.lineTo(X + Math.cos(a) * l, Y + Math.sin(a) * l); g.stroke();
        }
      },
      grain(x, y, w, h, n) {
        for (let i = 0; i < n; i++) {
          g.fillStyle = r() > 0.5 ? `rgba(255,255,255,${r() * 0.11})` : `rgba(0,0,0,${r() * 0.17})`;
          g.fillRect(x + r() * w, y + r() * h, 1 + r() * 3, 1 + r() * 2);
        }
      },
      rust(x, y, rad) {
        for (let i = 0; i < 9; i++) b.spot(x + (r() - 0.5) * rad * 1.6, y + (r() - 0.5) * rad * 1.3, rad * (0.2 + r() * 0.55), ['112,58,28', '84,42,24', '140,80,40'][i % 3], 0.22 + r() * 0.3);
        for (let i = 0; i < 40; i++) { g.fillStyle = `rgba(62,32,20,${0.2 + r() * 0.4})`; g.fillRect(x + (r() - 0.5) * rad * 1.7, y + (r() - 0.5) * rad * 1.4, 1 + r() * 4, 1 + r() * 3); }
      },
      // Voda a řasy u podlahy
      damp(x, y, w, h) {
        const gr = g.createLinearGradient(0, y, 0, y + h);
        gr.addColorStop(0, 'rgba(14,34,34,0)'); gr.addColorStop(1, 'rgba(12,32,30,.6)');
        g.fillStyle = gr; g.fillRect(x, y, w, h);
        for (let i = 0; i < 12; i++) b.spot(x + r() * w, y + h - r() * h * 0.45, 12 + r() * 34, '30,62,44', 0.1 + r() * 0.2, 0.7);
      },
      ribs(x, y, w, h, n) {                                  // vlnitý plech
        for (let i = 0; i < n; i++) {
          const X = x + (w * i) / n, W = w / n, gr = g.createLinearGradient(X, 0, X + W, 0);
          gr.addColorStop(0, 'rgba(0,0,0,.42)'); gr.addColorStop(0.3, 'rgba(255,255,255,.2)'); gr.addColorStop(0.6, 'rgba(255,255,255,.02)'); gr.addColorStop(1, 'rgba(0,0,0,.36)');
          g.fillStyle = gr; g.fillRect(X, y, W, h);
        }
      },
    };
    return b;
  }

  // ---------- jednotlivé dlaždice (počátek vlevo nahoře, 256 bodů = 1 metr) ----------
  const WALLS = [
    (b) => {                                                 // velké pláty
      b.plate(6, 6, 500, 400); b.plate(6, 414, 247, 604, '#858f94'); b.plate(259, 414, 247, 604, '#8b9599');
      b.rivets(26, 28, 486, 28, 7, 0.15); b.rivets(26, 384, 486, 384, 7);
      b.rivets(26, 436, 233, 436, 4); b.rivets(279, 436, 486, 436, 4); b.rivets(26, 996, 233, 996, 4, 0); b.rivets(279, 996, 486, 996, 4, 0);
      b.scratches(0, 400, 512, 500, 34);
    },
    (b) => {                                                 // dole vlnitý plech, nahoře pláty
      b.plate(6, 6, 247, 520, '#899397'); b.plate(259, 6, 247, 520);
      b.plate(6, 590, 500, 428, '#7c878c'); b.ribs(22, 610, 468, 388, 13);
      b.plate(0, 534, 512, 48, '#929b9e');
      b.rivets(26, 558, 486, 558, 8, 0.3); b.rivets(26, 30, 233, 30, 4, 0.1); b.rivets(279, 30, 486, 30, 4, 0.1);
      b.scratches(0, 420, 512, 220, 22);
    },
    (b) => {                                                 // svislé nosníky
      b.plate(70, 6, 372, 640, '#838d92'); b.plate(70, 654, 372, 364, '#8c9699');
      b.plate(4, 4, 56, 1016, '#98a1a3'); b.plate(452, 4, 56, 1016, '#98a1a3');
      b.rivets(32, 40, 32, 984, 11, 0.2); b.rivets(480, 40, 480, 984, 11, 0.2);
      b.rivets(96, 676, 416, 676, 5, 0.35); b.rivets(96, 624, 416, 624, 5, 0.1);
      b.scratches(70, 500, 372, 420, 26);
    },
    (b) => {                                                 // opravovaná stěna se záplatou a rzí
      b.plate(6, 6, 500, 1012, '#848e92');
      b.rust(150, 590, 95); b.drip(120, 560, 22, 260); b.drip(190, 610, 13, 190);
      b.plate(236, 430, 220, 250, '#9aa3a4');
      b.rivets(254, 448, 438, 448, 4, 0.4); b.rivets(254, 662, 438, 662, 4, 0.5);
      b.rust(440, 880, 50); b.rivets(26, 28, 486, 28, 7, 0.4); b.rivets(26, 996, 486, 996, 7, 0);
      b.scratches(0, 300, 512, 600, 40);
    },
  ];
  const CEILINGS = [
    (b) => { b.plate(5, 5, 502, 502, '#7f898e'); b.rivets(24, 24, 488, 24, 6, 0); b.rivets(24, 488, 488, 488, 6, 0); },
    (b) => { b.plate(5, 5, 502, 502, '#7b858a'); b.ribs(20, 20, 472, 472, 9); },
    (b) => { b.plate(5, 5, 247, 502, '#7f898e'); b.plate(260, 5, 247, 502, '#858f93'); b.rivets(24, 24, 24, 488, 6, 0); b.rivets(488, 24, 488, 488, 6, 0); },
    (b) => { b.plate(5, 5, 502, 502, '#7a8489'); b.plate(0, 214, 512, 84, '#8d9699'); b.rivets(26, 256, 486, 256, 7, 0); b.rust(380, 130, 60); },
  ];
  // Vystouplý vzorek protiskluzového plechu, uprostřed ošlapaný
  function tread(g, r, x, y, w, h) {
    g.lineCap = 'round';
    for (let j = 0; j * 32 < h - 16; j++) for (let i = 0; i * 32 < w - 16; i++) {
      const X = x + 20 + i * 32, Y = y + 20 + j * 32, a = (i + j) % 2 ? 0.8 : -0.8, c = Math.cos(a) * 9, s = Math.sin(a) * 9;
      const worn = 0.35 + 0.65 * Math.min(1, Math.hypot(X - 256, Y - 256) / 230) * (0.7 + r() * 0.3);
      g.lineWidth = 6; g.strokeStyle = `rgba(0,0,0,${0.4 * worn})`;
      g.beginPath(); g.moveTo(X - c + 1.5, Y - s + 2); g.lineTo(X + c + 1.5, Y + s + 2); g.stroke();
      g.lineWidth = 4; g.strokeStyle = `rgba(205,216,218,${0.55 * worn})`;
      g.beginPath(); g.moveTo(X - c, Y - s); g.lineTo(X + c, Y + s); g.stroke();
    }
  }
  const FLOORS = [
    (b, g, r) => { b.plate(4, 4, 504, 504, '#7c868a'); tread(g, r, 4, 4, 504, 504); b.scratches(0, 0, 512, 512, 46, true); },
    (b, g, r) => {                                           // čtyři menší desky se šrouby
      for (const [x, y] of [[4, 4], [259, 4], [4, 259], [259, 259]]) {
        b.plate(x, y, 249, 249, ['#7a8488', '#828c90', '#778185'][Math.floor(r() * 3)]);
        for (const [i, j] of [[18, 18], [231, 18], [18, 231], [231, 231]]) b.rivet(x + i, y + j, 5);
      }
      b.scratches(0, 0, 512, 512, 60, true);
    },
    (b, g, r) => {                                           // protiskluzový plech s ošoupaným okrajem
      b.plate(4, 4, 504, 504, '#858f92');
      b.plate(40, 40, 432, 432, '#767f84'); tread(g, r, 40, 40, 432, 432);
      b.rivets(22, 22, 490, 22, 7, 0); b.rivets(22, 490, 490, 490, 7, 0);
      b.scratches(0, 0, 512, 512, 36, true);
    },
    (b) => {                                                 // hladká stará deska s rzí a kaluží
      b.plate(4, 4, 504, 504, '#7a8387');
      b.rust(130, 390, 70); b.rust(420, 90, 42);
      b.spot(310, 300, 130, '12,30,36', 0.5, 0.7); b.spot(330, 280, 60, '170,205,212', 0.16, 0.5);
      b.rivets(24, 24, 488, 24, 6, 0); b.rivets(24, 488, 488, 488, 6, 0);
      b.scratches(0, 0, 512, 512, 60, true);
    },
  ];

  let wearTex = null;
  H9.textures = {
    // Jeden velký obrázek pro stěny (horní polovina, 4 × 2 m × 4 m), stropy a podlahy (po 2 × 2 m).
    // Díky tomu se celá stavba kreslí najednou. Která dlaždice se použije, vybírá world.js.
    station(T) {
      const c = document.createElement('canvas');
      c.width = c.height = 2048;
      const g = c.getContext('2d'), r = random(4711), b = brushes(g, r);
      const tile = (x, y, w, h, draw, after) => {
        g.save();
        g.beginPath(); g.rect(x, y, w, h); g.clip();
        g.translate(x, y);
        g.fillStyle = '#39444a'; g.fillRect(0, 0, w, h);
        draw(b, g, r);
        if (after) after();
        b.grain(0, 0, w, h, (w * h) / 190);
        g.restore();
      };
      WALLS.forEach((f, i) => tile(i * 512, 0, 512, 1024, f, () => b.damp(0, 760, 512, 264)));
      CEILINGS.forEach((f, i) => tile(i * 512, 1024, 512, 512, f));
      FLOORS.forEach((f, i) => tile(i * 512, 1536, 512, 512, f));
      const t = new T.CanvasTexture(c);
      t.colorSpace = T.SRGBColorSpace;
      t.anisotropy = 4;                                      // víc už je na Intel HD znát
      return t;
    },
    // Opotřebení pro všechny ostatní díly: R = světlejší a tmavší místa, G = rez, B = škrábance.
    // Navazuje na sebe ve všech směrech.
    wear(T) {
      if (wearTex) return wearTex;                           // jeden pro stanici i roboty
      const N = 256, r = random(99), data = new Uint8Array(N * N * 4);
      const layer = (cells) => {                             // hladký šum s danou velikostí skvrn
        const v = Float32Array.from({ length: cells * cells }, r), from = new Uint16Array(N), to = new Uint16Array(N), part = new Float32Array(N);
        for (let x = 0; x < N; x++) {                        // stejné pro řádky i sloupce, stačí spočítat jednou
          const f = x / N * cells, u = f - Math.floor(f);
          from[x] = Math.floor(f); to[x] = (from[x] + 1) % cells; part[x] = u * u * (3 - 2 * u);
        }
        return (x, y) => {
          const a = from[y] * cells, b = to[y] * cells, u = part[x], w = part[y], i = from[x], j = to[x];
          return (v[a + i] * (1 - u) + v[a + j] * u) * (1 - w) + (v[b + i] * (1 - u) + v[b + j] * u) * w;
        };
      };
      const A = [4, 9, 21, 64].map(layer), R = [5, 13, 34, 80].map(layer), S = [layer(128), layer(6)];
      const mix = (l, x, y) => l[0](x, y) * 0.42 + l[1](x, y) * 0.28 + l[2](x, y) * 0.18 + l[3](x, y) * 0.12;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const k = (y * N + x) * 4, rust = Math.min(1, Math.max(0, (mix(R, x, y) - 0.56) * 7));
        data[k] = 255 * Math.min(1, Math.max(0, (mix(A, x, y) - 0.5) * 2.2 + 0.5));
        data[k + 1] = 255 * rust;
        data[k + 2] = S[0](x, y) > 0.8 && S[1](x, y) > 0.5 ? 255 : 0;
        data[k + 3] = 255;
      }
      const t = new T.DataTexture(data, N, N);
      t.wrapS = t.wrapT = T.RepeatWrapping;
      t.magFilter = T.LinearFilter;
      t.minFilter = T.LinearMipmapLinearFilter;
      wearTex = t;
      t.generateMipmaps = true;
      t.needsUpdate = true;
      return t;
    },
  };
})();
