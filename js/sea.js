// HLUBINA 9 – zvířata u oken stanice, která jde skenovat a fotit.
// Jen vzhled a míření. Kolik skenů a fotek hráč dostane, hlídá databáze (catalog.js RULES).
// Nové zvíře: řádek v catalog.js CREATURES + funkce se stejným jménem v SHAPES níže.
(function () {
  'use strict';
  const H9 = window.H9;

  H9.buildSea = function (T, scene) {
    const d = H9.data, cat = H9.catalog;
    const group = new T.Group();
    scene.add(group);

    // Okna ve vnější stěně, kterými jde ven vidět (bez ramp)
    // (počítá se znovu při změně mapy – sea.loadMap)
    const findWindows = () => d.edges.filter((e) => e.kind === 'window' && (e.L === 0 || e.L === 1)
      && !(e.a && e.b) && !d.isRamp(e.a) && !d.isRamp(e.b)).map((e) => {
      const out = e.a ? 1 : -1;                // na straně bez místnosti je moře
      const h = e.L === 0 ? 4 : 3.8, base = d.baseY(e.L);
      return {
        e, L: e.L, vertical: e.vertical, out,
        x: (e.x0 + e.x1) / 2, z: (e.z0 + e.z1) / 2,
        nx: e.vertical ? out : 0, nz: e.vertical ? 0 : out,
        lo: base + 0.95, hi: base + h - 0.65,
      };
    });
    let windows = findWindows(), windowsKey = d.mapKey;

    // ---------- tvary zvířat ----------
    const lam = (c, glow = 0.45) => new T.MeshLambertMaterial({ color: c, emissive: c, emissiveIntensity: glow });
    const shine = (c, k = 1.8) => new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(k) });
    function mesh(g, geo, mat, x = 0, y = 0, z = 0) {
      const m = new T.Mesh(geo, mat);
      m.position.set(x, y, z);
      g.add(m);
      return m;
    }
    const tube = (pts, radius, seg = 8) => H9.shapes.tube(T, pts, radius, seg, 8);
    const SHAPES = {
      jelly(g, c) {
        mesh(g, H9.shapes.jelly(T, 0.5, 7, 11), H9.shapes.jellyMaterial(T, c, 0.7));
        mesh(g, new T.SphereGeometry(0.16, 16, 12), shine(c), 0, 0.15, 0).scale.y = 0.7;
      },
      crab(g, c) {
        const m = lam(c);
        mesh(g, new T.SphereGeometry(0.35, 24, 16), m).scale.set(1.3, 0.5, 1);
        for (const s of [-1, 1]) {
          for (let i = 0; i < 3; i++) mesh(g, tube([[s * 0.3, 0, -0.2 + i * 0.2], [s * 0.6, 0.12, -0.28 + i * 0.26], [s * 0.76, -0.24, -0.34 + i * 0.32]], (t) => 0.04 - t * 0.028), m);
          mesh(g, new T.SphereGeometry(0.13, 10, 8), m, s * 0.35, 0.05, 0.45).scale.set(1, 0.7, 1.4);
          mesh(g, new T.SphereGeometry(0.05, 8, 6), shine(0xffffff, 1.2), s * 0.12, 0.2, 0.3);
        }
      },
      star(g, c) {
        const s = new T.Shape();
        for (let i = 0; i <= 80; i++) {                      // oblá ramena, každé trochu jinak dlouhé
          const a = (i / 80) * Math.PI * 2, arm = Math.round(a / (Math.PI * 0.4)) % 5;
          const r = 0.17 + Math.pow(0.5 + 0.5 * Math.cos(a * 5), 1.7) * [0.36, 0.3, 0.38, 0.33, 0.28][arm];
          s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
        }
        const m = lam(c);
        mesh(g, new T.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.06, bevelSegments: 4 }), m);
        for (let i = 0; i < 15; i++) {                       // bradavky
          const a = i * Math.PI * 0.4, r = 0.08 + Math.floor(i / 5) * 0.11;
          mesh(g, new T.SphereGeometry(0.026 - r * 0.03, 8, 6).toNonIndexed(), m, Math.cos(a) * r, Math.sin(a) * r, 0.09);
        }
      },
      octo(g, c) {
        const m = lam(c, 0.5);
        mesh(g, new T.SphereGeometry(0.36, 28, 20), m, 0, 0.25, 0).scale.set(1, 1.25, 1);
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * Math.PI * 2;
          const at = (r, y, turn) => [Math.cos(a + turn) * r, y, Math.sin(a + turn) * r], w = k % 3;
          mesh(g, tube([at(0.2, 0, 0), at(0.3, -0.28, 0.15), at(0.42 + w * 0.05, -0.52, -0.15), at(0.6 + w * 0.06, -0.6 + w * 0.07, 0.1), at(0.66, -0.46, 0.3)], (t) => 0.08 * (1 - t * 0.85), 12), m);
        }
        for (const s of [-1, 1]) mesh(g, new T.SphereGeometry(0.06, 8, 6), shine(0xfff6c9, 1.3), s * 0.15, 0.3, 0.3);
      },
      urchin(g, c) {
        const m = lam(c, 0.6);
        mesh(g, new T.SphereGeometry(0.25, 14, 10), lam(0x1d3550, 0.2));
        for (let i = 0; i < 26; i++) {
          const y = 1 - (i / 25) * 2, r = Math.sqrt(1 - y * y), a = i * 2.4;
          const v = new T.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
          const sp = mesh(g, new T.ConeGeometry(0.022, 0.3 + (i * 7 % 5) * 0.06, 6), m, v.x * 0.38, v.y * 0.38, v.z * 0.38);
          sp.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), v);
        }
      },
      horse(g, c) {
        const m = lam(c, 0.5);
        const pts = [[0, 0.45, 0, 0.14], [0.08, 0.25, 0, 0.16], [0.1, 0.02, 0, 0.17], [0.04, -0.2, 0, 0.14], [-0.06, -0.38, 0, 0.1], [-0.02, -0.52, 0, 0.07]];
        const size = (t) => { const k = Math.min(4.999, t * 5), i = Math.floor(k); return pts[i][3] + (pts[i + 1][3] - pts[i][3]) * (k - i) + Math.sin(t * 60) * 0.006; };
        mesh(g, tube([...pts.map((p) => p.slice(0, 3)), [0.08, -0.58, 0], [0.1, -0.47, 0]], (t) => Math.max(0.02, t < 0.8 ? size(t / 0.8) : 0.07 * (1 - (t - 0.8) * 4)), 30), m);
        mesh(g, new T.SphereGeometry(0.15, 16, 12), m, 0, 0.47, 0);
        mesh(g, new T.CylinderGeometry(0.03, 0.05, 0.28, 6), m, -0.15, 0.48, 0).rotation.z = Math.PI / 2;
        mesh(g, new T.SphereGeometry(0.035, 6, 6), shine(0x10202c, 1), -0.04, 0.52, 0.1);
      },
      lantern(g, c) {
        const m = lam(c, 0.25);
        mesh(g, new T.SphereGeometry(0.5, 28, 20), m).scale.set(1.3, 0.9, 0.9);
        mesh(g, new T.ConeGeometry(0.35, 0.5, 4), m, -0.7, 0, 0).rotation.z = Math.PI / 2;
        const rod = mesh(g, new T.TorusGeometry(0.4, 0.02, 6, 16, Math.PI * 0.7), m, 0.25, 0.45, 0);
        rod.rotation.z = 0.3;
        mesh(g, new T.SphereGeometry(0.12, 12, 10), shine(0x9ffcff, 2.4), 0.72, 0.62, 0);
        for (let i = 0; i < 6; i++) mesh(g, new T.ConeGeometry(0.025, 0.12, 4), shine(0xffffff, 1), 0.6, -0.05 + (i % 2) * 0.1, -0.15 + i * 0.06).rotation.z = i % 2 ? 0 : Math.PI;
      },
      ribbon(g, c) {
        const m = lam(c, 0.6);
        for (let i = 0; i < 14; i++) mesh(g, new T.BoxGeometry(0.22, 0.3 - i * 0.012, 0.04), m, -i * 0.21, 0, 0).userData.wave = i;
        mesh(g, new T.BoxGeometry(0.03, 0.55, 0.02), shine(0xff5c7a, 1.4), 0, 0.3, 0);
        mesh(g, new T.SphereGeometry(0.04, 6, 6), shine(0x10202c, 1), 0.08, 0.05, 0.04);
      },
    };

    // ---------- zvířata v kole ----------
    let visitors = [], rareAt = Infinity, rareDone = false, rnd = Math.random, spawnT = 0;
    const pick = (list) => list[Math.floor(rnd() * list.length)];
    function dispose(v) {
      v.g.removeFromParent();
      v.g.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); });
    }
    function spawn(def) {
      const busy = new Set(visitors.map((v) => v.w));
      const free = windows.filter((w) => !busy.has(w));
      if (!free.length) return;
      const w = pick(free), g = new T.Group();
      SHAPES[def.shape](g, def.color);
      H9.mergeByMat(T, g);
      const dist = def.rare ? 3.2 + rnd() * 1.5 : 2.6 + rnd() * 3;
      const v = {
        def, w, g, t: 0, leave: 0, phase: rnd() * 7,
        home: new T.Vector3(w.x + w.nx * dist, w.lo + 0.4 + rnd() * (w.hi - w.lo - 0.6), w.z + w.nz * dist),
        pos: new T.Vector3(),
      };
      v.g.scale.setScalar(def.rare ? 1.1 : 0.9 + rnd() * 0.3);
      group.add(g);
      visitors.push(v);
    }
    function clear() {
      visitors.forEach(dispose);
      visitors = [];
      rareAt = Infinity;
    }

    const fwd = new T.Vector3(), to = new T.Vector3();
    return {
      // Jiná mapa = jiná okna; zvířata u starých oken zmizí
      loadMap() {
        if (windowsKey === d.mapKey) return;
        clear();
        windows = findWindows();
        windowsKey = d.mapKey;
      },
      // Nové kolo: pár zvířat u náhodných oken, vzácná ryba možná později
      reset(random) {
        clear();
        rnd = random || Math.random;
        const common = cat.CREATURES.filter((c) => !c.rare);
        for (let i = 0; i < 5; i++) spawn(pick(common));
        rareDone = false;
        rareAt = rnd() < cat.RARE.chance ? cat.RARE.after[0] + rnd() * (cat.RARE.after[1] - cat.RARE.after[0]) : Infinity;
        spawnT = 0;
      },
      clear,
      update(dt, roundTime) {
        if (roundTime >= rareAt && !rareDone) {
          rareDone = true;
          spawn(pick(cat.CREATURES.filter((c) => c.rare)));
        }
        spawnT -= dt;
        if (spawnT <= 0 && visitors.filter((v) => !v.def.rare).length < 5) { spawnT = 20; spawn(pick(cat.CREATURES.filter((c) => !c.rare))); }
        for (let i = visitors.length - 1; i >= 0; i--) {
          const v = visitors[i];
          v.t += dt;
          const s = v.t + v.phase;
          v.pos.copy(v.home);
          v.pos.y += Math.sin(s * 0.9) * 0.25;
          if (v.def.rare) {
            // Vzácná ryba pluje podél stěny sem a tam, takže se fotí hůř
            const along = Math.sin(s * 0.55) * 3.2;
            v.pos.x += (v.w.vertical ? 0 : along);
            v.pos.z += (v.w.vertical ? along : 0);
            v.g.rotation.y = Math.atan2(v.w.vertical ? 0 : Math.cos(s * 0.55), v.w.vertical ? Math.cos(s * 0.55) : 0) + Math.PI / 2;
            if (v.t > cat.RARE.stay) v.leave = v.leave || 0.01;
          } else {
            v.pos.x += Math.sin(s * 0.4) * 0.4;
            v.pos.z += Math.cos(s * 0.35) * 0.4;
            v.g.rotation.y = s * 0.3;
          }
          if (v.leave) {                       // odplouvá pryč
            v.leave += dt;
            v.pos.x += v.w.nx * v.leave * v.leave * 4;
            v.pos.z += v.w.nz * v.leave * v.leave * 4;
            v.pos.y += v.leave * 2;
            if (v.leave > 2.5) {
              dispose(v); visitors.splice(i, 1);
              if (v.def.rare && !v.shot) { rareDone = false; rareAt = roundTime + cat.RARE.again; }   // nevyfocená přijde znovu
              continue;
            }
          }
          v.g.position.copy(v.pos);
          for (const c of v.g.children) if (c.userData.wave !== undefined) c.position.z = Math.sin(s * 4 - c.userData.wave * 0.6) * 0.12;
        }
      },
      // Co má hráč v hledáčku: zvíře musí být vidět oknem a zblízka.
      // free = hráč je v modulu venku, okno nepotřebuje
      target(cam, me, free) {
        cam.getWorldDirection(fwd);
        let best = null, bestAng = Infinity;
        for (const v of visitors) {
          if (v.leave) continue;
          to.copy(v.pos).sub(cam.position);
          const dist = to.length();
          if (dist > 14) continue;
          const ang = fwd.angleTo(to) * 180 / Math.PI;
          if (ang > v.def.aim || ang >= bestAng) continue;
          if (!free && !throughWindow(cam.position, v.pos, me, v.w)) continue;
          best = v; bestAng = ang;
        }
        return best;
      },
      // Zvíře je naskenované: odpluje a za chvíli přijde jiné
      done(v) { v.leave = 0.01; v.shot = true; },
      // Vzácná ryba, která je teď u okna: { def, L, area } nebo null
      rare() {
        const v = visitors.find((q) => q.def.rare && !q.leave);
        return v ? { v, def: v.def, L: v.w.L, area: v.w.e.a || v.w.e.b, x: v.w.x, z: v.w.z } : null;
      },
      count: () => visitors.length,
      list: () => visitors,
    };

    // Projde paprsek od kamery ke zvířeti oknem ve stejné stěně?
    function throughWindow(a, b, me, w) {
      if (me.level !== w.L) return false;
      const p0 = w.vertical ? a.x : a.z, p1 = w.vertical ? b.x : b.z, at = w.vertical ? w.e.x0 : w.e.z0;
      if ((p0 - at) * w.out > 0 || (p1 - at) * w.out < 0) return false;     // kamera musí být uvnitř
      const k = (at - p0) / (p1 - p0);
      const q = w.vertical ? a.z + (b.z - a.z) * k : a.x + (b.x - a.x) * k, y = a.y + (b.y - a.y) * k;
      const pane = windows.some((o) => o.L === w.L && o.vertical === w.vertical && Math.abs((o.vertical ? o.e.x0 : o.e.z0) - at) < 0.01
        && q > (o.vertical ? Math.min(o.e.z0, o.e.z1) : Math.min(o.e.x0, o.e.x1)) + 0.1
        && q < (o.vertical ? Math.max(o.e.z0, o.e.z1) : Math.max(o.e.x0, o.e.x1)) - 0.1
        && y > o.lo && y < o.hi);
      if (!pane) return false;
      const inside = { level: me.level, x: w.vertical ? at - w.out * 0.3 : q, z: w.vertical ? q : at - w.out * 0.3 };
      return d.sees(me, inside, 30);
    }
  };
})();
