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
    // Celé zvíře je jeden tvar s uloženými barvami (critterMaterial), tedy jedno kreslení. Dívá se k +z, ryby plavou k +x.
    const Z = H9.shapes, PI = Math.PI, mixTo = (x, lo, hi) => { const k = Math.min(1, Math.max(0, (x - lo) / (hi - lo))); return k * k * (3 - 2 * k); };
    const tube = (pts, radius, seg = 8, radial = 8) => Z.tube(T, pts, radius, seg, radial);
    const ball = (r, w = 14, h = 10) => new T.SphereGeometry(r, w, h);
    const rgb = (c, k = 1) => { const q = new T.Color(c); return [q.r * k, q.g * k, q.b * k]; };
    const blend = (p, q, k) => p.map((v, i) => v + (q[i] - v) * k);
    // Sbírá díly: put(tvar, barva nebo (x, y, z) → barva, kam, otočení, zvětšení). Barva se počítá před posunutím.
    function creature(g, mat) {
      const list = [], o = new T.Object3D();
      const put = (geo, color, at = [0, 0, 0], rot = [0, 0, 0], size = [1, 1, 1]) => {
        Z.paint(T, geo, typeof color === 'function' ? color : () => color);
        geo.deleteAttribute('uv');
        o.position.set(...at); o.rotation.set(...rot); o.scale.set(...size);
        o.updateMatrix();
        list.push(geo.applyMatrix4(o.matrix));
      };
      // Oko: bělmo, zornička a odlesk. dir = kam se dívá
      put.eye = (x, y, z, r, dir, white = [1.1, 1.1, 1.05]) => {
        const v = new T.Vector3(...dir).normalize(), at = (k, up = 0) => [x + v.x * r * k, y + v.y * r * k + up, z + v.z * r * k];
        put(ball(r, 12, 9), white, [x, y, z]);
        put(ball(r * 0.66, 10, 8), [0.01, 0.02, 0.04], at(0.48));
        put(ball(r * 0.2, 6, 5), [2.6, 2.6, 2.6], at(1.04, r * 0.3));
      };
      put.done = () => {
        const geo = H9.merge(list);
        list.forEach((q) => q.dispose());
        g.add(new T.Mesh(geo, mat));
      };
      return put;
    }
    const SHAPES = {
      jelly(g, c) {
        const arms = Array.from({ length: 4 }, (_, k) => {      // čtyři zvlněná ramena uprostřed
          const a = k * PI / 2 + 0.4, len = 0.85 + (k % 2) * 0.25;
          return Z.sheet(T, (u, v) => {
            const w = (u - 0.5) * 0.17 * (1 - v * 0.75), f = Math.sin(v * 17 + k * 2) * 0.045 * (0.3 + v), d = 0.08 + Math.sin(v * 4 + k) * 0.05;
            return [Math.cos(a) * d - Math.sin(a) * w + Math.cos(a) * f * (u * 2 - 1), 0.12 - v * len, Math.sin(a) * d + Math.cos(a) * w + Math.sin(a) * f * (u * 2 - 1)];
          }, 4, 22);
        });
        g.add(new T.Mesh(H9.merge([Z.jelly(T, 0.5, 11, 11), ...arms]), Z.jellyMaterial(T, c, 0.7)));
        const rings = Array.from({ length: 4 }, (_, k) => new T.TorusGeometry(0.085, 0.024, 6, 14, PI * 1.5).rotateZ(-PI / 4).rotateX(-0.75)
          .rotateY(k * PI / 2 + 0.5).translate(Math.sin(k * PI / 2 + 0.5) * 0.13, 0.2, Math.cos(k * PI / 2 + 0.5) * 0.13));   // svítící podkovy ve zvonci
        g.add(new T.Mesh(H9.merge(rings), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(1.8) })));
      },
      crab(g, c) {
        const put = creature(g, Z.critterMaterial(T, 0.3)), top = rgb(c, 0.95), dark = rgb(0x9c2f1c), pale = rgb(0xffd9b0);
        // Krunýř: široký, vpředu zubatý, nahoře hrbolatý, břicho světlé
        const shell = ball(1, 36, 18), p = shell.attributes.position;
        for (let i = 0; i < p.count; i++) {
          const x = p.getX(i), y = p.getY(i), z = p.getZ(i), edge = 1 - Math.abs(y);
          const bump = y > 0 ? 1 + Math.sin(x * 9) * Math.sin(z * 8) * 0.09 : 1;
          p.setXYZ(i, x * 0.47 * (1 + edge * 0.06 * Math.sin(Math.atan2(z, x) * 18)), y * (y > 0 ? 0.21 : 0.13) * bump, z * 0.33 * (z > 0 ? 0.92 : 1) - x * x * 0.05);
        }
        shell.computeVertexNormals();
        put(shell, (x, y) => (y < -0.02 ? pale : blend(top, dark, mixTo(y, 0.02, 0.2) * 0.45)));
        for (const s of [-1, 1]) {
          for (let i = 0; i < 4; i++) {                       // čtyři páry nohou se dvěma klouby
            const a = -0.95 + i * 0.5, X = (r) => s * Math.cos(a) * r, Q = (r) => Math.sin(a) * r;
            put(tube([[X(0.36), -0.03, Q(0.24)], [X(0.52), 0.08, Q(0.44)], [X(0.66), 0.13, Q(0.58)]], (t) => 0.042 - Math.abs(t - 0.5) * 0.012, 8, 7), top);
            put(ball(0.036, 8, 6), dark, [X(0.66), 0.13, Q(0.58)]);
            put(tube([[X(0.66), 0.13, Q(0.58)], [X(0.76), -0.02, Q(0.68)], [X(0.81), -0.25, Q(0.7)]], (t) => 0.034 * (1 - t * 0.9), 8, 7), (x, y) => blend(top, dark, mixTo(-y, -0.05, 0.2)));
          }
          put(tube([[s * 0.34, 0, 0.18], [s * 0.54, 0.05, 0.32], [s * 0.52, 0.09, 0.47]], (t) => 0.062 - Math.abs(t - 0.4) * 0.03, 8, 8), top);
          put(Z.claw(T, -s), (x, y) => blend(top, y > 0.7 ? dark : pale, y > 0.7 ? 0.8 : 0.12), [s * 0.53, 0.14, 0.46], [0.45, s * -0.35, s * 0.3], [0.37, 0.37, 0.42]);
          put(tube([[s * 0.1, 0.1, 0.25], [s * 0.12, 0.2, 0.31], [s * 0.125, 0.25, 0.32]], () => 0.02, 5, 6), dark);
          put.eye(s * 0.125, 0.28, 0.325, 0.048, [s * 0.15, 0.1, 1]);
        }
        put(tube([[-0.09, -0.02, 0.29], [0, -0.045, 0.31], [0.09, -0.02, 0.29]], () => 0.014, 6, 5), dark);
        put.done();
      },
      star(g, c) {
        const put = creature(g, Z.critterMaterial(T, 0.3)), main = rgb(c), dark = rgb(0xd0602a), pale = rgb(0xfff0c0);
        const R = (a) => 0.15 + Math.pow(0.5 + 0.5 * Math.cos(a * 5), 1.25) * [0.42, 0.36, 0.44, 0.39, 0.34][((Math.round(a / (PI * 0.4)) % 5) + 5) % 5];
        const body = ball(1, 100, 14).rotateX(PI / 2), p = body.attributes.position;       // nafouklá, uprostřed ramen nejvyšší
        for (let i = 0; i < p.count; i++) {
          const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(y, x), k = Math.hypot(x, y), r = R(a) * k;
          p.setXYZ(i, Math.cos(a) * r, Math.sin(a) * r, z * (z > 0 ? 0.14 : 0.05) + Math.pow(r, 2) * 0.18);
        }
        body.computeVertexNormals();
        put(body, (x, y, z) => blend(main, dark, mixTo(Math.hypot(x, y), 0.2, 0.6) * 0.75 * (z > 0.02 ? 1 : 1.3)));
        for (let k = 0; k < 5; k++) for (let i = 0; i < 6; i++) for (const s of i ? [-1, 0, 1] : [0]) {   // řady bradavek
          const a = k * PI * 0.4, r = 0.05 + i * 0.075, x = Math.cos(a) * r - Math.sin(a) * s * (0.052 - i * 0.006), y = Math.sin(a) * r + Math.cos(a) * s * (0.052 - i * 0.006);
          const top = 0.14 * Math.sqrt(Math.max(0, 1 - Math.pow(r / R(a), 2))) * (s ? 0.86 : 1) + r * r * 0.18;
          put(ball((s ? 0.013 : 0.02) - i * 0.0014, 7, 5), pale, [x, y, top]);
        }
        put.done();
      },
      octo(g, c) {
        const put = creature(g, Z.critterMaterial(T, 0.3, 1.5, 0, 0.2)), main = rgb(c), dark = rgb(0x5b2fa8), pale = rgb(0xffd8f0);
        const head = ball(1, 32, 24), p = head.attributes.position;                        // vak vzadu nahoře, dole užší krk
        for (let i = 0; i < p.count; i++) {
          const x = p.getX(i), y = p.getY(i), z = p.getZ(i), w = 0.27 + 0.1 * mixTo(y, -0.5, 0.45);
          p.setXYZ(i, x * w, 0.26 + y * 0.42, z * w - Math.pow(Math.max(0, y), 2) * 0.16);
        }
        head.computeVertexNormals();
        put(head, (x, y, z) => blend(main, dark, mixTo(y, 0.25, 0.65) * 0.55 * (0.7 + 0.3 * Math.sin(x * 22) * Math.sin(z * 19 + y * 14))));
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * PI * 2 + 0.2, w = k % 3, dir = k % 2 ? 1 : -1, at = (r, y, turn) => [Math.cos(a + turn * dir) * r, y, Math.sin(a + turn * dir) * r];
          const pts = [at(0.17, -0.02, 0), at(0.29, -0.22, 0.1), at(0.4 + w * 0.05, -0.48, -0.05), at(0.56 + w * 0.05, -0.58 + w * 0.05, 0.12), at(0.7, -0.5, 0.32), at(0.68, -0.38, 0.5), at(0.58, -0.4, 0.52)];
          put(tube(pts, (t) => 0.092 * Math.pow(1 - t, 0.8) + 0.008, 22, 9), (x, y) => blend(main, dark, mixTo(-y, 0.1, 0.6) * 0.5));
          const curve = new T.CatmullRomCurve3(pts.map((q) => new T.Vector3(...q)));
          for (let i = 0; i < 7; i++) {                       // přísavky na vnitřní straně
            const t = 0.24 + i * 0.09, q = curve.getPointAt(t), r = 0.092 * Math.pow(1 - t, 0.8);
            put(ball(r * 0.42, 7, 5), pale, [q.x - Math.cos(a) * r * 0.55, q.y - r * 0.72, q.z - Math.sin(a) * r * 0.55], [0, 0, 0], [1, 0.6, 1]);
          }
        }
        for (const s of [-1, 1]) {
          put(ball(0.1, 14, 10), main, [s * 0.17, 0.12, 0.2]);                              // oční hrbol
          put.eye(s * 0.185, 0.135, 0.262, 0.066, [s * 0.25, 0.05, 1], [1.15, 1.0, 0.45]);
        }
        put.done();
      },
      urchin(g, c) {
        const put = creature(g, Z.critterMaterial(T, 0.4)), tip = rgb(c, 1.25), low = rgb(0x17324a);
        put(ball(0.25, 22, 16), (x, y, z) => blend(low, rgb(0x2f6f86), 0.5 + 0.5 * Math.sin(Math.atan2(z, x) * 10)), [0, 0, 0], [0, 0, 0], [1, 0.86, 1]);
        const up = new T.Vector3(0, 1, 0), q = new T.Quaternion(), e = new T.Euler();
        const N = 96;
        for (let i = 0; i < N; i++) {                          // bodliny rostou z těla, ke špičce svítí
          const y = 1 - ((i + 0.5) / N) * 2, r = Math.sqrt(1 - y * y), a = i * 2.39996, len = 0.2 + ((i * 7) % 11) * 0.02;
          const v = new T.Vector3(Math.cos(a) * r, y, Math.sin(a) * r);
          e.setFromQuaternion(q.setFromUnitVectors(up, v));
          put(new T.ConeGeometry(0.017, len, 6, 1, true).translate(0, len / 2, 0), (x, h) => (h > len / 2 ? tip : blend(low, tip, 0.25)), [v.x * 0.235, v.y * 0.2, v.z * 0.235], [e.x, e.y, e.z]);
        }
        put.done();
      },
      horse(g, c) {
        const put = creature(g, Z.critterMaterial(T, 0.3, 1.1, 0, 0.05)), main = rgb(c), dark = rgb(0xc06a1e), pale = rgb(0xfff4cf);
        // Prohnuté tělo s kroužky a zatočeným ocasem, hlava kouká k −x
        const pts = [[0.02, 0.5], [0.1, 0.4], [0.1, 0.26], [0.02, 0.1], [0.0, -0.06], [0.06, -0.22], [0.1, -0.38], [0.06, -0.54], [-0.05, -0.62], [-0.15, -0.56], [-0.15, -0.46], [-0.07, -0.44], [-0.05, -0.5]];
        const w = [0.07, 0.075, 0.1, 0.155, 0.15, 0.1, 0.07, 0.052, 0.042, 0.034, 0.027, 0.02, 0.01];
        const size = (t) => { const k = Math.min(11.999, t * 12), i = Math.floor(k), f = mixTo(k - i, 0, 1); return (w[i] + (w[i + 1] - w[i]) * f) * (1 + 0.075 * Math.sin(t * 150)); };
        put(tube(pts.map(([x, y]) => [x, y, 0]), size, 110, 10), (x, y, z) => blend(x < 0.0 && y > -0.2 ? pale : main, dark, mixTo(Math.abs(z), 0.02, 0.14) * 0.15 + mixTo(-y, 0.1, 0.6) * 0.5), [0, 0, 0], [0, 0, 0], [1, 1, 0.8]);
        put(ball(0.11, 18, 14), main, [-0.03, 0.53, 0], [0, 0, 0.35], [1.15, 0.95, 0.82]);
        put(tube([[-0.09, 0.51, 0], [-0.2, 0.46, 0], [-0.31, 0.42, 0]], (t) => 0.05 - t * 0.02 + mixTo(t, 0.8, 1) * 0.018, 10, 9), (x) => blend(main, dark, mixTo(-x, 0.22, 0.32) * 0.8));
        for (let i = 0; i < 5; i++) put(new T.ConeGeometry(0.02, 0.09, 7), dark, [-0.05 + i * 0.03, 0.65 - Math.abs(i - 1.5) * 0.012, 0], [0, 0, 0.35 - i * 0.28]);   // korunka
        const ribs = (u) => blend(pale, dark, 0.35 + 0.35 * Math.sin(u * 60));
        put(Z.sheet(T, (u, v) => { const a = -0.75 + u * 1.5; return [0.1 + v * 0.2 * Math.cos(a) + 0.04 * Math.cos(a), 0.03 + (0.13 + v * 0.1) * Math.sin(a), Math.sin(u * 16) * 0.012 * v]; }, 24, 3), (x, y) => ribs(Math.atan2(y - 0.03, x)));
        for (const s of [-1, 1]) {
          put(Z.sheet(T, (u, v) => { const a = -0.9 + u * 1.8; return [0.05 + v * 0.1 * Math.cos(a), 0.45 + v * 0.1 * Math.sin(a), s * (0.075 + v * 0.05)]; }, 10, 2), (x, y) => ribs(Math.atan2(y - 0.45, x)));
          put.eye(-0.065, 0.555, s * 0.082, 0.03, [-0.3, 0, s]);
        }
        put.done();
      },
      lantern(g, c) {
        const put = creature(g, Z.critterMaterial(T, 0.5, 4, 0.12)), main = rgb(c, 2.6), dark = rgb(0x1c3040), pale = rgb(0x9fb4c8), GLOW = [1.1, 4.2, 4.6];
        // Tělo z koule: vpředu velká hlava s otevřenou tlamou, dozadu se zužuje
        const shape = (x, y, z) => {
          const thin = x < 0 ? 1 - 0.8 * Math.pow(-x, 1.6) : 1 - 0.14 * x * x;
          const mouth = mixTo(x, 0.25, 0.75) * Math.exp(-Math.pow((y + 0.16) / 0.2, 2)), jaw = mixTo(x, 0.2, 0.7) * mixTo(-y, 0.28, 0.5);
          return [x * 0.62 - mouth * 0.42 + jaw * 0.14, y * 0.46 * thin - (x > 0 ? jaw * 0.05 : 0), z * 0.4 * thin, mouth];
        };
        const body = ball(1, 48, 32), p = body.attributes.position, inside = [];
        for (let i = 0; i < p.count; i++) { const q = shape(p.getX(i), p.getY(i), p.getZ(i)); inside.push(q[3]); p.setXYZ(i, q[0], q[1], q[2]); }
        body.computeVertexNormals();
        let n = 0;
        put(body, (x, y, z) => { const m = inside[n++]; return m > 0.35 ? blend(rgb(0x5a1a24), dark, mixTo(m, 0.5, 1)) : blend(main, y < -0.15 ? pale : dark, y < -0.15 ? 0.35 : 0.3 + 0.3 * Math.sin(x * 14) * Math.sin(y * 17 + z * 9)); });
        for (const up of [1, -1]) for (let i = 0; i < 9; i++) {                             // zuby nahoře a dole, každý jinak dlouhý
          const a = (i - 4) * 0.24, y = up > 0 ? 0.1 : -0.44, r = Math.sqrt(1 - y * y), q = shape(Math.cos(a) * r, y, Math.sin(a) * r), len = 0.1 + ((i * 5 + (up > 0 ? 0 : 2)) % 4) * 0.022;
          put(new T.ConeGeometry(0.016, len, 6), [1.15, 1.1, 0.95], [q[0] - 0.02, q[1] - up * len * 0.35, q[2] * 0.97], [0, 0, up > 0 ? PI + 0.15 : 0.12]);
        }
        const fin = (at, nu = 14) => put(Z.sheet(T, at, nu, 3), (x, y) => blend(main, pale, 0.3 + 0.3 * Math.sin((x + y) * 55)));
        fin((u, v) => { const a = (u - 0.5) * 1.9; return [-0.56 - v * 0.34 * Math.cos(a) * (0.86 + 0.14 * Math.abs(Math.sin(u * 16))), v * 0.36 * Math.sin(a), 0]; });   // ocas
        fin((u, v) => [0.0 - u * 0.4 - v * 0.12, 0.4 - u * u * 0.22 + v * (0.17 - u * 0.05) * (0.8 + 0.2 * Math.abs(Math.sin(u * 14))), 0]);                                  // hřbet
        fin((u, v) => [-0.12 - u * 0.28 - v * 0.1, -0.41 + u * u * 0.2 - v * 0.12, 0]);
        for (const s of [-1, 1]) {
          fin((u, v) => { const a = (u - 0.5) * 1.6 - 0.3; return [0.0 - v * 0.26 * Math.cos(a), -0.08 + v * 0.26 * Math.sin(a), s * (0.36 + v * 0.12)]; }, 10);
          put(ball(0.085, 12, 9), main, [0.36, 0.2, s * 0.235]);
          put.eye(0.385, 0.21, s * 0.27, 0.055, [0.8, 0.1, s], [0.75, 1.35, 1.2]);
          for (let i = 0; i < 6; i++) put(ball(0.016, 6, 5), GLOW, [0.12 - i * 0.1, -0.03 + Math.sin(i) * 0.02, s * (0.4 - i * i * 0.0095)]);   // svítící tečky na boku
        }
        put(tube([[0.2, 0.38, 0], [0.24, 0.62, 0], [0.48, 0.8, 0], [0.72, 0.72, 0], [0.8, 0.58, 0]], (t) => 0.028 - t * 0.016, 20, 7), blend(main, pale, 0.3));     // prut s lampičkou
        put(ball(0.085, 16, 12), GLOW, [0.81, 0.5, 0], [0, 0, 0], [0.9, 1.15, 0.9]);
        for (let i = 0; i < 4; i++) put(tube([[0.81, 0.42, 0], [0.81 + Math.cos(i * 1.6) * 0.05, 0.33, Math.sin(i * 1.6) * 0.05], [0.81 + Math.cos(i * 1.6 + 0.5) * 0.09, 0.24, Math.sin(i * 1.6 + 0.5) * 0.09]], (t) => 0.009 * (1 - t * 0.8), 5, 5), [0.6, 2, 2.2]);
        put.done();
      },
      ribbon(g, c) {
        const put = creature(g, Z.critterMaterial(T, 0.4, 4, 0.16)), main = rgb(c), blue = rgb(0x4f8fd0), red = rgb(0xff4a62, 1.3), LEN = 2.9;
        const high = (t) => 0.165 * Math.sqrt(Math.min(1, t * 16 + 0.03)) * (1 - Math.pow(t, 1.5) * 0.9);
        put(tube([[0.14, 0, 0], [-LEN / 2, 0, 0], [0.14 - LEN, 0, 0]], high, 70, 10), (x, y, z) => {                                       // stříbrné tělo s modrými pruhy
          const t = (0.14 - x) / LEN, bar = mixTo(Math.sin(t * 95 + y * 9), 0.55, 0.9) * mixTo(t, 0.05, 0.12);
          return blend(blend(main, blue, y > 0.06 ? 0.45 : 0), blue, t < 0.055 ? 0.55 : bar * 0.6);
        }, [0, 0, 0], [0, 0, 0], [1, 1, 0.36]);
        put(Z.sheet(T, (u, v) => { const x = 0.04 - u * (LEN - 0.14), t = (0.14 - x) / LEN; return [x - v * 0.05, high(t) * 0.94 + v * (0.1 - u * 0.05) * (0.82 + 0.18 * Math.abs(Math.sin(u * 90))), 0]; }, 110, 2),
          (x) => blend(red, rgb(0xffb0a8), 0.35 + 0.35 * Math.sin(x * 62)));                                                              // hřbetní ploutev po celé délce
        for (let i = 0; i < 6; i++) {                                                                                                      // korunka z dlouhých paprsků
          const h = 0.5 - i * 0.05, x = 0.07 - i * 0.035;
          put(tube([[x, 0.12, 0], [x + 0.02 - i * 0.03, 0.12 + h * 0.6, 0], [x - 0.06 - i * 0.07, 0.12 + h, (i % 2 - 0.5) * 0.05]], (t) => 0.011 * (1 - t * 0.5), 9, 5), red);
          put(ball(0.02, 7, 6), rgb(0xffc0b0), [x - 0.06 - i * 0.07, 0.12 + h, (i % 2 - 0.5) * 0.05], [0, 0, 0], [1, 1.6, 1]);
        }
        for (const s of [-1, 1]) {
          put(tube([[-0.12, -0.13, s * 0.03], [-0.24, -0.4, s * 0.09], [-0.5, -0.66, s * 0.12]], (t) => 0.01 * (1 - t * 0.4), 9, 5), red);   // „vesla“ pod břichem
          put(ball(0.035, 8, 6), red, [-0.51, -0.67, s * 0.12], [0, 0, 0.7], [1.5, 0.7, 0.4]);
          put(Z.sheet(T, (u, v) => { const a = (u - 0.5) * 1.3; return [-0.12 - v * 0.13 * Math.cos(a), -0.04 + v * 0.13 * Math.sin(a), s * (0.055 + v * 0.05)]; }, 8, 2), red);
          put.eye(0.065, 0.035, s * 0.037, 0.034, [0.15, 0, s]);
        }
        put(ball(0.05, 10, 8), blend(main, blue, 0.5), [0.1, -0.065, 0], [0, 0, 0.5], [1.3, 0.55, 0.7]);                                    // brada
        put.done();
      },
    };

    // ---------- zvířata v kole ----------
    let visitors = [], rareAt = Infinity, rareDone = false, rnd = Math.random, spawnT = 0;
    const pick = (list) => list[Math.floor(rnd() * list.length)];
    // Každé zvíře se postaví jen jednou (při načítání) a u oken jsou jeho kopie se společným tvarem a materiálem.
    // Proto se neuvolňují a výroba nezasekne začátek kola.
    const models = {};
    const model = (def) => {
      if (!models[def.id]) SHAPES[def.shape](models[def.id] = new T.Group(), def.color);
      return models[def.id].clone();
    };
    function spawn(def) {
      const busy = new Set(visitors.map((v) => v.w));
      const free = windows.filter((w) => !busy.has(w));
      if (!free.length) return;
      const w = pick(free), g = model(def);
      const dist = def.rare ? 3.2 + rnd() * 1.5 : 2.6 + rnd() * 3;
      const v = {
        def, w, g, t: 0, leave: 0, phase: rnd() * 7,
        home: new T.Vector3(w.x + w.nx * dist, w.lo + 0.4 + rnd() * (w.hi - w.lo - 0.6), w.z + w.nz * dist),
        pos: new T.Vector3(),
      };
      v.size = def.rare ? 1.1 : 0.9 + rnd() * 0.3;
      g.scale.setScalar(v.size);
      v.face = Math.atan2(-w.nx, -w.nz);                       // natočení čelem k oknu
      // Vzácná ryba: natočení, když míří hlavou k oknu, a na kterou stranu se od něj otáčí. Ocas se při otočce houpne ven do moře
      v.mid = Math.atan2(w.nz, -w.nx);
      v.side = Math.sin((w.vertical ? -Math.PI / 2 : 0) - v.mid) > 0 ? 1 : -1;
      v.swim = g.children[0].material.userData.swim;
      group.add(g);
      visitors.push(v);
    }
    function clear() {
      visitors.forEach((v) => v.g.removeFromParent());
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
            v.g.rotation.y = v.mid + v.side * (Math.PI / 2) * (mixTo(Math.cos(s * 0.55), -0.35, 0.35) * 2 - 1);   // plave hlavou napřed
            if (v.t > cat.RARE.stay) v.leave = v.leave || 0.01;
          } else {
            v.pos.x += Math.sin(s * 0.4) * 0.4;
            v.pos.z += Math.cos(s * 0.35) * 0.4;
            v.g.rotation.y = v.face + Math.sin(s * 0.3) * 0.9;   // kouká na nás, jen se pomalu natáčí
            if (v.def.shape === 'jelly') { const k = Math.sin(s * 1.8) * 0.07; v.g.scale.set(v.size * (1 - k), v.size * (1 + k), v.size * (1 - k)); }   // stahuje zvonec
          }
          if (v.leave) {                       // odplouvá pryč
            v.leave += dt;
            v.pos.x += v.w.nx * v.leave * v.leave * 4;
            v.pos.z += v.w.nz * v.leave * v.leave * 4;
            v.pos.y += v.leave * 2;
            if (v.leave > 2.5) {
              v.g.removeFromParent(); visitors.splice(i, 1);
              if (v.def.rare && !v.shot) { rareDone = false; rareAt = roundTime + cat.RARE.again; }   // nevyfocená přijde znovu
              continue;
            }
          }
          v.g.position.copy(v.pos);
          if (v.swim) v.swim.x = s;                            // vlnění ocasu a chapadel počítá grafická karta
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
      // Všechna zvířata pro přípravu programů grafiky (warmUp v game.js)
      sample() { const g = new T.Group(); cat.CREATURES.forEach((c) => g.add(model(c))); return g; },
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
