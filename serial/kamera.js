// Studio seriálu Hlubina 9: vykreslí jeden snímek dílu v čase t.
// Svět, moře a roboti jsou přímo ze hry (world.js, sea.js, robots.js).
// Časovou osu (timeline.json) připraví nastroje/hlasy.py ze scénáře.
(function () {
  const H9 = window.H9;

  H9.makeStudio = function (T, X, glCanvas, outCanvas) {
    const d = H9.data;
    H9.merge = X.mergeGeometries;
    const out = outCanvas.getContext('2d');

    // ---------- 3D jako ve hře (game.js → H9.start) ----------
    const renderer = new T.WebGLRenderer({ canvas: glCanvas, antialias: true, preserveDrawingBuffer: true });
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    const scene = new T.Scene();
    scene.background = new T.Color(0x04293f);
    scene.fog = new T.FogExp2(0x04293f, 0.0165);
    const camera = new T.PerspectiveCamera(50, 16 / 9, 0.08, 190);
    scene.add(camera);
    const pm = new T.PMREMGenerator(renderer);
    scene.environment = pm.fromScene(new X.RoomEnvironment(), 0.04).texture;
    pm.dispose();
    const world = H9.buildWorld(T, scene);
    const sea = H9.buildSea(T, scene);
    if (d.buildNav) d.buildNav();
    sea.loadMap();
    // Baterka u kamery: při výpadku proudu je aspoň něco vidět
    const torch = new T.SpotLight(0xd8f7ff, 0, 24, 0.6, 0.7, 1.4);
    torch.position.set(0, 0, 0);
    torch.target.position.set(0, -0.2, -5);
    camera.add(torch, torch.target);

    // Jiskra při zhasnutí: koule, která blikne a zmizí
    const sparkMat = new T.MeshBasicMaterial({ color: new T.Color(0xffe27a).multiplyScalar(3), transparent: true });
    const spark = new T.Mesh(new T.SphereGeometry(0.35, 16, 12), sparkMat);
    spark.visible = false;
    scene.add(spark);

    let W = 1280, Hh = 720;
    const target = new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples: 2 });
    const composer = new X.EffectComposer(renderer, target);
    composer.addPass(new X.RenderPass(scene, camera));
    const bloom = new X.UnrealBloomPass(new T.Vector2(256, 256), 0.5, 0.55, 0.86);
    composer.addPass(bloom);
    composer.addPass(new X.OutputPass());

    function setSize(w, h) {
      W = w; Hh = h;
      renderer.setPixelRatio(1);
      renderer.setSize(w, h, false);
      composer.setSize(w, h);
      bloom.resolution.set(w / 2, h / 2);
      outCanvas.width = w; outCanvas.height = h;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }

    // ---------- pomocné výpočty ----------
    const ease = (k) => k * k * (3 - 2 * k);
    const lerp = (a, b, k) => a + (b - a) * k;
    const angLerp = (a, b, k) => { let df = ((b - a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI; return a + df * k; };
    // poslední záznam s časem <= t
    function at(list, t) {
      let r = null;
      for (const it of list) { if (it[0] <= t) r = it; else break; }
      return r;
    }

    let expo = 1.12;
    let tl = null, robots = {}, lastT = -1, offDone = {}, ghostDone = {};
    // kamera si pamatuje, kde byla (plynulé otáčení a sledování místo střihů)
    const cam = { pos: new T.Vector3(), look: new T.Vector3(), fov: 50, dir: -1, ready: false };

    function buildRobots() {
      for (const r of Object.values(robots)) r.model.dispose();
      robots = {}; offDone = {}; ghostDone = {};
      for (const [id, c] of Object.entries(tl.cast)) {
        if (!tl.robots[id]) continue;
        const model = H9.makeRobot(T, c.look);
        scene.add(model.group);
        // Svítící jádro lucerny: při mluvení pulzuje
        let core = null;
        model.group.traverse((o) => { if (!core && o.isMesh && o.material && o.material.type === 'MeshBasicMaterial' && Math.abs(o.position.y - 1.5) < 0.01) core = o; });
        const data = tl.robots[id];
        // délka ušlé cesty u každého klíče (pro kameru, která jde za robotem)
        let s = 0;
        data.keys.forEach((k, i) => {
          if (i) { const p = data.keys[i - 1]; s += Math.hypot(k.x - p.x, k.y - p.y, k.z - p.z); }
          k.s = s;
        });
        robots[id] = { model, core, data, yaw: null };
        model.tag.visible = c.tag !== false;
      }
    }

    // poloha robota v čase t (i výška na rampě) a rychlost chůze
    function robotPos(r, t) {
      const k = r.data.keys;
      if (t <= k[0].t) return { ...k[0], v: 0, dx: 0, dz: 0 };
      for (let i = 0; i < k.length - 1; i++) {
        const a = k[i], b = k[i + 1];
        if (t >= a.t && t < b.t) {
          const f = (t - a.t) / (b.t - a.t), len = Math.hypot(b.x - a.x, b.z - a.z);
          return { x: lerp(a.x, b.x, f), y: lerp(a.y, b.y, f), z: lerp(a.z, b.z, f), L: b.L, s: lerp(a.s, b.s, f),
            v: len / (b.t - a.t), dx: b.x - a.x, dz: b.z - a.z };
        }
      }
      return { ...k[k.length - 1], v: 0, dx: 0, dz: 0 };
    }
    // bod na cestě robota zpátky o kus (kamera jde po jeho stopách, takže je vždy v chodbě)
    function pathBack(r, s) {
      const k = r.data.keys;
      if (s <= 0) return k[0];
      for (let i = 1; i < k.length; i++) {
        if (k[i].s >= s) {
          const a = k[i - 1], b = k[i], f = b.s > a.s ? (s - a.s) / (b.s - a.s) : 1;
          return { x: lerp(a.x, b.x, f), y: lerp(a.y, b.y, f), z: lerp(a.z, b.z, f) };
        }
      }
      return k[k.length - 1];
    }
    function standYaw(r, t) {
      const y = r.data.yaw;
      let v = y.length ? y[0].yaw : 0;
      for (const k of y) if (k.t <= t) v = k.yaw; else break;
      return v;
    }
    const shown = (r, t) => r.data.show.some(([a, b]) => t >= a && t < b);

    function headOf(id, t) {
      const r = robots[id];
      if (!r) return null;
      const p = robotPos(r, t);
      return new T.Vector3(p.x, p.y + 1.15 + (r.data.ghost != null && t >= r.data.ghost ? 0.6 : 0), p.z);
    }
    function centroid(ids, t) {
      const v = new T.Vector3();
      let n = 0;
      for (const id of ids) { const h = headOf(id, t); if (h) { v.add(h); n++; } }
      return n ? v.divideScalar(n) : null;
    }

    // Kam se má kamera dívat a kde má být (cíl); skutečná kamera k němu plynule dojíždí
    function camTarget(t) {
      const c = tl.cam;
      let i = 0;
      for (let j = 0; j < c.length; j++) if (c[j].t <= t) i = j;
      const d0 = c[i];
      let pos, look;
      if (d0.follow) {
        const r = robots[d0.follow];
        const p = robotPos(r, t);
        const b = pathBack(r, p.s - (d0.dist || 5));
        pos = new T.Vector3(b.x, b.y + (d0.up || 2.5), b.z);
        look = centroid([d0.follow, ...(d0.look || []).filter((x) => x !== d0.follow)], t) || new T.Vector3(p.x, p.y + 1.1, p.z);
      } else {
        pos = new T.Vector3(...d0.pos);
        look = typeof d0.look[0] === 'string' ? centroid(d0.look, t) : new T.Vector3(...d0.look);
        // kdo mluví, k tomu se kamera trochu natočí a přiblíží
        const f = (tl.focus || []).find((x) => t >= x.t0 - 0.2 && t < x.t1 + 0.3);
        let dolly = d0.dolly || 0;
        if (f && robots[f.who] && shown(robots[f.who], t) && typeof d0.look[0] === 'string') {
          const h = headOf(f.who, t);
          if (h.distanceTo(pos) < 16) { look = look.clone().lerp(h, 0.55); dolly += 0.14; }
        }
        if (dolly) pos.lerp(look, Math.min(0.8, dolly));
      }
      return { i, t0: d0.t, pos, look, fov: d0.fov || cam.fov || 50, cut: !!d0.cut, follow: !!d0.follow, slow: d0.slow || 1 };
    }

    function updateCamera(t, dt) {
      const g = camTarget(t);
      const fresh = g.i !== cam.dir;
      if (!cam.ready || (fresh && g.cut)) {
        cam.pos.copy(g.pos); cam.look.copy(g.look); cam.fov = g.fov; cam.ready = true;
      } else {
        // za robotem: nejdřív plynulý nájezd, pak těsně po jeho stopách (aby kamera neřízla roh do zdi)
        const rate = g.follow ? lerp(2.2, 10, Math.min(1, (t - g.t0) / 2)) : 1.7;
        const kp = 1 - Math.exp(-rate * g.slow * dt);
        const kl = 1 - Math.exp(-3.6 * Math.max(0.5, g.slow) * dt);
        cam.pos.lerp(g.pos, kp);
        cam.look.lerp(g.look, kl);
        cam.fov += (g.fov - cam.fov) * kp;
      }
      cam.dir = g.i;
      camera.position.copy(cam.pos);
      camera.fov = cam.fov;
      camera.updateProjectionMatrix();
      camera.lookAt(cam.look);
    }

    // ---------- 2D vrstva: titulky, karty, logo ----------
    function wrap(text, maxW) {
      const words = text.split(' '), lines = [];
      let line = '';
      for (const w of words) {
        const test = line ? line + ' ' + w : w;
        if (out.measureText(test).width > maxW && line) { lines.push(line); line = w; } else line = test;
      }
      if (line) lines.push(line);
      return lines;
    }
    function roundRect(x, y, w, h, r) {
      out.beginPath();
      out.moveTo(x + r, y); out.arcTo(x + w, y, x + w, y + h, r); out.arcTo(x + w, y + h, x, y + h, r);
      out.arcTo(x, y + h, x, y, r); out.arcTo(x, y, x + w, y, r); out.closePath();
    }
    function overlay(t) {
      const s = Hh / 720;
      // jemná vinětace
      const g = out.createRadialGradient(W / 2, Hh / 2, Hh * 0.45, W / 2, Hh / 2, W * 0.62);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,8,16,0.5)');
      out.fillStyle = g; out.fillRect(0, 0, W, Hh);
      // zatmívačka (pod titulky a kartami, aby byly vidět i na černé)
      const fade = (tl.fades || []).find(([a, b]) => t >= a && t < b);
      if (fade) {
        const [a, b, mode] = fade, k = (t - a) / (b - a);
        out.fillStyle = `rgba(0,0,0,${mode === 'in' ? 1 - k : mode === 'out' ? k : 1})`;
        out.fillRect(0, 0, W, Hh);
      }
      // logo
      out.font = `800 ${22 * s}px system-ui, sans-serif`;
      out.fillStyle = 'rgba(160,240,255,0.75)';
      out.textAlign = 'left'; out.textBaseline = 'top';
      out.fillText('HLUBINA 9', 30 * s, 26 * s);
      // místo děje
      const place = at(tl.places || [], t);
      if (place && place[1] && t - place[0] < 3.4) {
        const a = Math.max(0, Math.min(1, (t - place[0]) * 3, (place[0] + 3.4 - t) * 2));
        out.globalAlpha = a;
        out.font = `600 ${22 * s}px system-ui, sans-serif`;
        out.fillStyle = '#ffe9a8';
        out.fillText(place[1], 30 * s, 56 * s);
        out.globalAlpha = 1;
      }
      // titulky dole uprostřed
      const sub = tl.subs.find((x) => t >= x.t0 && t < x.t1);
      if (sub) {
        const c = tl.cast[sub.who] || { name: '', color: '#ffffff' };
        const bw = W * 0.7;
        out.font = `700 ${30 * s}px system-ui, sans-serif`;
        const lines = wrap(sub.text, bw - 56 * s);
        const lh = 38 * s, boxH = lines.length * lh + 54 * s, x0 = (W - bw) / 2, y0 = Hh - 30 * s - boxH;
        out.fillStyle = 'rgba(2,14,24,0.74)';
        roundRect(x0, y0, bw, boxH, 16 * s); out.fill();
        out.strokeStyle = c.color; out.lineWidth = 2.5 * s; out.stroke();
        out.textAlign = 'left'; out.textBaseline = 'top';
        out.font = `800 ${19 * s}px system-ui, sans-serif`;
        out.fillStyle = c.color;
        out.fillText(c.name.toUpperCase() + (sub.radio ? '  ·  VYSÍLAČKA' : ''), x0 + 28 * s, y0 + 12 * s);
        out.font = `700 ${30 * s}px system-ui, sans-serif`;
        out.fillStyle = '#ffffff';
        lines.forEach((l, i) => out.fillText(l, x0 + 28 * s, y0 + 40 * s + i * lh));
      }
      // velké karty (název dílu, výsledek hlasování…)
      const card = tl.cards.find((x) => t >= x.t0 && t < x.t1);
      if (card) {
        const a = Math.min(1, (t - card.t0) * 2.5, (card.t1 - t) * 2.5);
        const size = (card.size || 84) * 0.95;
        out.globalAlpha = a;
        if (card.dim) { out.fillStyle = 'rgba(0,6,12,0.6)'; out.fillRect(0, 0, W, Hh); }
        out.textAlign = 'center'; out.textBaseline = 'middle';
        out.shadowColor = '#3fe0ff'; out.shadowBlur = 30 * s;
        out.font = `900 ${size * s}px system-ui, sans-serif`;
        out.fillStyle = '#eafcff';
        out.fillText(card.big, W / 2, Hh * 0.43);
        out.shadowBlur = 0;
        if (card.small) {
          out.font = `700 ${30 * s}px system-ui, sans-serif`;
          out.fillStyle = '#ffd27a';
          out.fillText(card.small, W / 2, Hh * 0.43 + (size * 0.6 + 34) * s);
        }
        out.globalAlpha = 1;
      }
    }

    // ---------- jeden snímek ----------
    function frame(t, draw = true) {
      const dt = lastT < 0 || t < lastT ? 1 / (tl.fps || 24) : Math.min(0.2, t - lastT);
      if (t < lastT) reset();
      lastT = t;
      const zone = at(tl.zones, t);
      world.setZone(zone ? zone[1] : 'station');
      const bo = at(tl.blackout, t);
      world.blackout = !!(bo && bo[1]);
      torch.intensity = world.blackout ? 30 : 0;
      // ve tmě svítí hlavně lucerny robotů (ztlumí se i odrazy okolí)
      expo += ((world.blackout ? 0.3 : 1.12) - expo) * Math.min(1, dt * 4);
      renderer.toneMappingExposure = expo;

      for (const [id, r] of Object.entries(robots)) {
        const vis = shown(r, t);
        r.model.group.visible = vis;
        if (!vis) continue;
        const p = robotPos(r, t);
        r.model.group.position.set(p.x, p.y, p.z);
        // natočení: při chůzi směr cesty, jinak kam se robot podle scénáře dívá; otáčí se plynule
        const want = p.v > 0.2 ? Math.atan2(p.dx, p.dz) : standYaw(r, t);
        if (r.yaw == null) r.yaw = want;
        else r.yaw = angLerp(r.yaw, want, 1 - Math.exp(-9 * dt));
        r.model.group.rotation.y = r.yaw;
        const lit = r.data.on != null && t >= r.data.on;
        if (r.data.off != null && t >= r.data.off && !offDone[id] && !lit) { r.model.shutDown(); offDone[id] = true; }
        if (lit && offDone[id]) {
          // opravená lucerna: robot se postaví a znovu svítí (nový model, starý se uvolní)
          const keep = r.model.group.position.clone();
          r.model.dispose();
          r.model = H9.makeRobot(T, tl.cast[id].look);
          scene.add(r.model.group);
          r.model.group.position.copy(keep);
          r.model.group.rotation.y = r.yaw;
          r.core = null;
          r.model.group.traverse((o) => { if (!r.core && o.isMesh && o.material && o.material.type === 'MeshBasicMaterial' && Math.abs(o.position.y - 1.5) < 0.01) r.core = o; });
          offDone[id] = false;
        }
        if (r.data.ghost != null && t >= r.data.ghost && !ghostDone[id]) { r.model.setGhost(true); ghostDone[id] = true; }
        const em = (r.data.emotes || []).find(([a, b]) => t >= a && t < b);
        r.model.animate(dt, p.v || 0, em ? em[2] : 0);
        if (r.data.ghost != null && t >= r.data.ghost) r.model.group.position.y += 0.6 + Math.sin(t * 2) * 0.15;
        // mluvení: jádro lucerny pulzuje podle hlasitosti
        if (r.core && !offDone[id]) {
          let amp = 0;
          for (const s of tl.talk) {
            if (s.who !== id) continue;
            const i = Math.floor((t - s.t0) * tl.fps);
            if (i >= 0 && i < s.env.length) amp = s.env[i];
          }
          if (amp > 0) r.core.scale.setScalar(1 + amp * 0.55);
        }
      }

      const sp = (tl.sparks || []).find((s) => t >= s[0] && t < s[0] + 0.5);
      spark.visible = !!sp;
      if (sp) {
        const k = (t - sp[0]) / 0.5;
        spark.position.set(sp[1], sp[2], sp[3]);
        spark.scale.setScalar(0.4 + k * 2.4);
        sparkMat.opacity = 1 - k;
      }
      for (const b of tl.bubbles || []) if (t >= b[0] && t - dt < b[0]) world.bubble(b[1], b[2], b[3], b[4] || 2);

      updateCamera(t, dt);
      world.update(dt, camera.position);
      sea.update(dt, t);
      if (!draw) return;
      composer.render(dt);
      out.drawImage(glCanvas, 0, 0, W, Hh);
      overlay(t);
    }

    function reset() {
      lastT = -1;
      cam.ready = false; cam.dir = -1; expo = 1.12;
      buildRobots();
      sea.reset(() => 0.42);
    }

    return {
      async load(timeline) {
        tl = timeline;
        setSize(tl.w, tl.h);
        reset();
      },
      reset,
      frame,
      // jen posunout čas bez kreslení (rychlejší náhledy)
      step(t) { frame(t, false); },
      // Snímek jako JPEG (pro nástroj natoc.js)
      grab(t, q = 0.9) { frame(t); return outCanvas.toDataURL('image/jpeg', q); },
    };
  };
})();
