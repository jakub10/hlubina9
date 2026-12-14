// HLUBINA 9 – krátká 3D scéna po zhasnutí: dva roboti v kousku tmavé chodby.
// Vidí ji jen ten, kdo zhasl. Nekreslí se při ní stanice, takže neprozradí, kdo je okolo,
// a je rychlejší než samotná hra. Kdy začne a skončí, řídí game.js (showZapped, frame).
(function () {
  'use strict';
  const H9 = window.H9;

  // Kdy se co stane (vteřiny od začátku)
  const TURN = 1.3, STRIKE = 1.75, LOW = 2.55, FALL = 2.75, DOWN = 3.2, AWAY = 3.35, END = 5;
  const HEAD = 1.5;                                          // výška lucerny robota
  const clamp = (v) => Math.max(0, Math.min(1, v));
  const part = (t, from, to) => clamp((t - from) / (to - from));
  const smooth = (k) => k * k * (3 - 2 * k);

  H9.buildCutscene = function (T, world, snd) {
    const scene = new T.Scene(), camera = new T.PerspectiveCamera(50, 1, 0.08, 60), dark = 0x021019;
    scene.background = new T.Color(dark);
    scene.fog = new T.FogExp2(dark, 0.075);

    // ---------- chodba ze stejných dílů a povrchů jako stanice ----------
    const set = new T.Group(), H = 4, LAMP = { x: 0, y: H - 0.12, z: -1 };
    scene.add(set);
    world.stage(set, (add) => {
      for (let z = -13; z <= 5; z += 2) {
        for (const x of [-2, 0, 2]) {
          const ao = [x < 0 ? 1 : 0, x > 0 ? 1 : 0, z === -13 ? 1 : 0, z === 5 ? 1 : 0];
          add('box', 'floor', x, -0.15, z, 2, 0.3, 2, 0x9db0bb, 0, 0, 0, 1, ao);
          add('box', 'panel', x, H + 0.08, z, 2, 0.16, 2, 0x71858f, 0, 0, 0, 1, ao);
        }
        for (const s of [-1, 1]) {
          const X = s * 3, ry = Math.PI / 2, win = s < 0 && (z === -3 || z === 1);
          const wall = (mat, y, sy, sz, c, boost = 1) => add('box', mat, X, y, z, 2, sy, sz, c, 0, ry, 0, boost, [y - sy / 2, H - y - sy / 2, -1, sy]);
          if (win) {                                         // okno do moře
            wall('panel', 0.45, 0.9, 0.2, 0xa9bac4);
            wall('panel', 3.7, 0.6, 0.2, 0xa9bac4);
            wall('glass', 2.15, 2.5, 0.06, 0x9fe8ff);
            wall('metal', 0.92, 0.12, 0.34, 0x536875);
            wall('metal', 3.38, 0.12, 0.34, 0x536875);
            for (const k of [-1, 1]) add('box', 'metal', X, 2.15, z + k, 0.3, 2.5, 0.16, 0x536875);
            add('box', 'alive', X - 0.7, 2.1, z, 0.05, 3, 3, 0x07374a);
          } else wall('panel', H / 2, H, 0.2, 0xa9bac4);
          wall('metal', 0.12, 0.24, 0.28, 0x3c4d58);
          wall('metal', H - 0.12, 0.24, 0.3, 0x3c4d58);
        }
      }
      for (const [z, x] of [[-14, -2], [-14, 0], [-14, 2], [6, -2], [6, 0], [6, 2]]) add('box', 'panel', x, H / 2, z, 2, H, 0.2, 0xa9bac4, 0, 0, 0, 1, [0, 0, -1, H]);
      for (const [x, y, r, c] of [[2.66, 3.3, 0.22, 0x8a5a44], [2.7, 2.95, 0.12, 0x4d7f8c], [-2.7, 3.62, 0.16, 0x6d8794]]) {
        add('cyl', 'metal', x, y, -4, r, 20, r, c, Math.PI / 2);
        for (let z = -11; z < 6; z += 4) add('cyl', 'metal', x, y, z, r * 1.5, 0.12, r * 1.5, 0x3c4d58, Math.PI / 2);
      }
      add('box', 'paint', 2.25, 0.45, -5.2, 0.9, 0.9, 0.9, 0x7d5b33, 0, 0.3);
      add('box', 'paint', 2.35, 0.3, 1.9, 0.6, 0.6, 0.6, 0x3d5c6b, 0, -0.25);
      add('cyl', 'metal', LAMP.x, H - 0.02, LAMP.z, 1, 0.14, 1, 0x4a5f6c);
      add('cyl', 'glow', LAMP.x, H - 0.1, LAMP.z, 0.78, 0.06, 0.78, 0xffd9ae, 0, 0, 0, 1.35);
    });

    // ---------- světla ----------
    // Schválně stejný počet a druh jako ve hře (world.js a baterka). Grafika pak použije už hotové
    // programy a scéna začne bez záseku. Když ve hře světlo přibude, musí přibýt i tady.
    const hemi = new T.HemisphereLight(0x9fd4ea, 0x24414d, 0.2), sea = new T.DirectionalLight(0x6fd0f0, 0.35);
    sea.position.set(-12, 7, 4);
    const lampL = new T.PointLight(0xffd2a0, 0, 17, 1.6), foeL = new T.PointLight(0xffffff, 0, 17, 1.6),
      preyL = new T.PointLight(0xffffff, 0, 17, 1.6), arcL = new T.PointLight(0xbfe9ff, 0, 17, 1.6);
    const rim = new T.SpotLight(0x8fe6ff, 0, 24, 0.5, 0.65, 1.4);
    lampL.position.set(LAMP.x, LAMP.y - 0.6, LAMP.z);
    rim.position.set(-2.6, 3.4, -3.4);
    rim.target.position.set(0.5, 0.9, 0);
    scene.add(hemi, sea, lampL, foeL, preyL, arcL, rim, rim.target);

    // ---------- výboj, jiskry a bubliny ----------
    const tmp = new T.Object3D(), rnd = (k) => (Math.random() - 0.5) * k;
    const arcMat = new T.MeshBasicMaterial(), BOLT = 12, SPARKS = 26, BUBBLES = 34;
    const many = (geo, mat, n) => { const m = new T.InstancedMesh(geo, mat, n); m.frustumCulled = false; m.count = 0; scene.add(m); return m; };
    const bolt = many(world.G.box, arcMat, BOLT * 2), sparkMesh = many(world.G.box, arcMat, SPARKS);
    const bubbleMesh = many(world.G.ball, world.bubbleMat, BUBBLES);
    const from = new T.Vector3(), to = new T.Vector3(), a = new T.Vector3(), b = new T.Vector3();
    let sparks = [], bubbles = [], boltT = 0;
    function drawBolt() {                                    // klikatý blesk ze dvou pramenů
      for (let s = 0, n = 0; s < 2; s++) {
        a.copy(from);
        for (let i = 1; i <= BOLT; i++, n++) {
          b.lerpVectors(from, to, i / BOLT);
          if (i < BOLT) { const w = s ? 0.5 : 0.32; b.x += rnd(w); b.y += rnd(w); b.z += rnd(w); }
          tmp.position.addVectors(a, b).multiplyScalar(0.5);
          tmp.lookAt(b);
          tmp.scale.set(s ? 0.012 : 0.03, s ? 0.012 : 0.03, a.distanceTo(b) + 0.02);
          tmp.updateMatrix();
          bolt.setMatrixAt(n, tmp.matrix);
          a.copy(b);
        }
      }
      bolt.count = BOLT * 2;
      bolt.instanceMatrix.needsUpdate = true;
    }
    function drawSparks(dt) {
      sparks = sparks.filter((p) => (p.life -= dt) > 0);
      sparks.forEach((p, i) => {
        p.v.y -= dt * 5;
        p.at.addScaledVector(p.v, dt);
        if (p.at.y < 0.03) { p.at.y = 0.03; p.v.y *= -0.35; }
        tmp.position.copy(p.at);
        tmp.lookAt(a.copy(p.at).add(p.v));
        tmp.scale.set(0.016, 0.016, 0.05 + p.v.length() * 0.025).multiplyScalar(clamp(p.life * 3));
        tmp.updateMatrix();
        sparkMesh.setMatrixAt(i, tmp.matrix);
      });
      sparkMesh.count = sparks.length;
      sparkMesh.instanceMatrix.needsUpdate = true;
    }
    function drawBubbles(dt) {
      bubbles = bubbles.filter((p) => (p.life -= dt) > 0);
      bubbles.forEach((p, i) => {
        p.y += dt * p.v;
        tmp.position.set(p.x + Math.sin(cut.t * 5 + i) * 0.05, p.y, p.z);
        tmp.rotation.set(0, 0, 0);
        tmp.scale.setScalar(p.s * clamp(p.life * 2));
        tmp.updateMatrix();
        bubbleMesh.setMatrixAt(i, tmp.matrix);
      });
      bubbleMesh.count = bubbles.length;
      bubbleMesh.instanceMatrix.needsUpdate = true;
    }

    // ---------- průběh ----------
    let foe = null, prey = null, speed = 1, calm = false, stepT = 0, struck = false, fell = false, power = 1;
    const BASE = { x: 0.5, z: 0 };
    const cut = {
      scene, camera, on: false, t: 0, END,
      // by = vzhled toho, kdo zhasnul (null = nikdo, jiskra přeskočí z lampy), mine = tvůj robot,
      // quiet = hráč nechce pohyb na obrazovce (nastavení počítače): bez třesení a záblesku
      start(by, mine, quiet) {
        cut.stop();
        prey = H9.makeRobot(T, mine);
        prey.tag.visible = false;
        scene.add(prey.group);
        if (by) {
          foe = H9.makeRobot(T, by);
          foe.tag.visible = false;
          scene.add(foe.group);
          foeL.color.copy(foe.light);
        }
        preyL.color.copy(prey.light);
        calm = !!quiet;
        cut.on = true; cut.t = 0; speed = 1; stepT = 0; struck = fell = false;
        bolt.count = 0;
      },
      // Začala porada nebo skončilo kolo: rovnou k výboji a zbytek rychleji
      hurry() { if (cut.on && speed === 1) { cut.t = Math.max(cut.t, STRIKE - 0.15); speed = 1.7; } },
      stop() {
        cut.on = false;
        if (foe) foe.dispose();
        if (prey) prey.dispose();
        foe = prey = null;
        sparks = []; bubbles = [];
      },
      update(real, aspect) {
        const dt = real * speed, t = cut.t += dt;
        // lampa poblikává, po výboji skoro zhasne
        const want = t < STRIKE ? (Math.sin(t * 23) + Math.sin(t * 9.1) > 1.25 ? 0.3 : 1) : t < STRIKE + 0.5 ? 0.12 : 0.45;
        power += (want - power) * Math.min(1, dt * 22);
        world.M.glow.color.setScalar(power);                 // ve hře ji hned další snímek zase nastaví world.update
        lampL.intensity = 26 * power;
        rim.intensity = 26;

        // sabotér: vyjde ze tmy, po výboji se otočí a odejde
        const near = { x: -0.75, z: -2.7 }, come = part(t, 0, STRIKE - 0.1), go = part(t, AWAY, END + 0.4);
        if (foe) {
          const k = 1 - (1 - come) ** 1.7, walking = come < 0.92 || go > 0.12, lit = smooth(part(t, 0.25, 0.8));
          const z = near.z - 7.5 * (1 - k) - smooth(go) * 5.5, turn = smooth(part(t, AWAY, AWAY + 0.45));
          foe.group.position.set(near.x, 0, z);
          foe.group.rotation.y = Math.PI - 0.32 * come + turn * (Math.PI + 0.32);
          foe.animate(dt, walking ? 3.4 : 0, 0);
          foe.lantern(lit * (t > STRIKE && t < STRIKE + 0.45 ? 1.5 : 1));
          foeL.position.set(near.x, HEAD + 0.1, z + 0.45);
          foeL.intensity = 7 * lit;
          stepT -= dt;
          if (walking && stepT <= 0) { stepT = 0.34; snd.step(0.5 + come * 1.3 - go); }
        } else foeL.intensity = 0;

        // ty: stojíš zády, otočíš se pozdě, lucerna doblikne a robot se převrátí
        const fall = part(t, FALL, DOWN), drop = fall * fall, hit = part(t, STRIKE, STRIKE + 0.5);
        let lit = 1;
        if (t > STRIKE) lit = t > FALL + 0.1 ? 0 : t < STRIKE + 0.5 ? 1.5 : 0.1 + 0.6 * clamp(Math.sin((t - STRIKE) * 19)) * (1 - part(t, STRIKE + 0.5, FALL + 0.1));
        prey.group.position.set(BASE.x + (t > STRIKE && t < STRIKE + 0.5 && !calm ? rnd(0.05) : 0), 0, BASE.z + hit * 0.25);
        prey.group.rotation.y = Math.PI * (1 - 0.93 * smooth(part(t, TURN, STRIKE + 0.1)));
        if (t < FALL) prey.animate(dt, 0, 0);
        prey.lantern(lit);
        prey.topple(drop);
        preyL.position.set(prey.group.position.x, HEAD - drop, BASE.z + 0.5);
        preyL.intensity = 5 * lit;
        if (!fell && t > DOWN - 0.06) {
          fell = true;
          snd.clang(1.2);
          for (let i = 0; i < BUBBLES; i++) bubbles.push({ x: BASE.x + rnd(1.5), y: 0.2 + Math.random() * 0.5, z: BASE.z + 0.2 + rnd(1), s: 0.03 + Math.random() * 0.1, v: 0.5 + Math.random() * 0.9, life: 0.9 + Math.random() * 1.4 });
        }

        // výboj
        if (!struck && t >= STRIKE) {
          struck = true; boltT = 0;
          snd.zap();
          arcMat.color.copy(foe ? foe.light : arcL.color).lerp(new T.Color(0xffffff), 0.45).multiplyScalar(3.2);
          arcL.color.copy(foe ? foe.light : lampL.color).lerp(new T.Color(0xffffff), 0.4);
          for (let i = 0; i < SPARKS; i++) sparks.push({ at: new T.Vector3(BASE.x, HEAD, BASE.z), v: new T.Vector3(rnd(5), 0.5 + Math.random() * 3, rnd(5)), life: 0.4 + Math.random() * 0.8 });
        }
        const arcing = t >= STRIKE && t < STRIKE + 0.42;
        if (arcing) {
          if (foe) from.set(foe.group.position.x, HEAD, foe.group.position.z + 0.1); else from.set(LAMP.x, LAMP.y, LAMP.z);
          to.set(prey.group.position.x, HEAD, prey.group.position.z);
          boltT -= dt;
          if (boltT <= 0) { boltT = 0.045; drawBolt(); }
          arcL.position.lerpVectors(from, to, 0.8);
          arcL.position.y += 0.3;
          arcL.intensity = 34 * (1 - part(t, STRIKE + 0.2, STRIKE + 0.42) * 0.7);
        } else { bolt.count = 0; arcL.intensity *= Math.exp(-dt * 14); }
        drawSparks(dt);
        drawBubbles(dt);

        // kamera: před tebou se sabotérem v zádech → z boku na oba, ať je vidět výboj → nízko u podlahy
        const tall = aspect < 1;
        camera.aspect = aspect;
        camera.fov = tall ? 74 : 50;
        camera.updateProjectionMatrix();
        if (t < STRIKE - 0.02) {
          const k = smooth(part(t, 0, STRIKE));
          camera.position.set((tall ? -0.3 : -0.75) + k * 0.15, 1.35, 3.7 - k * 0.55);
          camera.lookAt(tall ? 0.05 : -0.15, 1.2, -3);
        } else if (t < LOW) {
          const k = part(t, STRIKE, LOW);
          if (foe) { camera.position.set(tall ? 2.5 : 2, 1.75, (tall ? -6 : -4.5) + k * 0.2); camera.lookAt(tall ? -0.15 : -0.2, 1.15, -1.3); }
          else { camera.position.set(-1.9, 1.5, 3.1 - k * 0.2); camera.lookAt(0.2, 1.9, -0.6); }
        } else {
          const k = smooth(part(t, LOW, END));
          camera.position.set((tall ? 0.6 : 1.75) - k * 0.1, 0.5 + k * 0.12, (tall ? 4 : 3.2) - k * 0.3);
          camera.lookAt(tall ? -0.45 : -0.05, 0.85, -1.2);
        }
        const shake = calm ? 0 : arcing ? 0.05 : fell ? 0.05 * (1 - part(t, DOWN - 0.06, DOWN + 0.25)) : 0;
        if (shake) { camera.position.x += rnd(shake); camera.position.y += rnd(shake); camera.rotateZ(rnd(shake * 0.5)); }
        return t < END;
      },
      get flash() { return calm ? 0 : 0.5 * (1 - part(cut.t, STRIKE, STRIKE + 0.16)) * (cut.t >= STRIKE ? 1 : 0); },
      get black() { return Math.max(1 - part(cut.t, 0, 0.25), part(cut.t, END - 0.45, END)); },
      get told() { return cut.t > DOWN - 0.1; },             // od téhle chvíle je vidět nápis
    };
    return cut;
  };
})();
