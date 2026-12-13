// HLUBINA 9 – roboti: lucerna místo hlavy, šestihranné tělo a tři nohy. + zvuky
(function () {
  'use strict';
  const H9 = window.H9;

  let shared = null;
  function sharedParts(T) {
    if (shared) return shared;
    // Pevné díly se spojí do jedné geometrie = mnohem méně kreslení
    const o = new T.Object3D();
    const put = (geo, x, y, z, rx = 0, ry = 0, s = [1, 1, 1]) => {
      o.position.set(x, y, z); o.rotation.set(rx, ry, 0); o.scale.set(...s);
      o.updateMatrix();
      return geo.applyMatrix4(o.matrix);
    };
    const hoop = (ry) => put(new T.TorusGeometry(0.325, 0.018, 6, 24), 0, 1.5, 0, 0, ry);
    shared = {
      body: new T.CylinderGeometry(0.27, 0.38, 0.5, 6),
      globe: new T.SphereGeometry(0.31, 18, 14),
      core: new T.SphereGeometry(0.15, 12, 8),
      // nálepka vpředu i vzadu v jedné geometrii
      sticker: H9.merge([
        put(new T.CircleGeometry(0.135, 16), 0, 0.93, -0.335, 0, Math.PI),
        put(new T.CircleGeometry(0.135, 16), 0, 0.93, 0.335),
      ]),
      cache: new Map(),
      trim: H9.merge([
        put(new T.CylinderGeometry(0.4, 0.4, 0.09, 6), 0, 0.69, 0),
        put(new T.CylinderGeometry(0.17, 0.21, 0.12, 12), 0, 1.2, 0),
        hoop(0), hoop(Math.PI / 3), hoop((2 * Math.PI) / 3),
        put(new T.ConeGeometry(0.24, 0.16, 6), 0, 1.86, 0),
        put(new T.TorusGeometry(0.1, 0.02, 6, 14), 0, 1.99, 0),
      ]),
      leg: H9.merge([
        put(new T.CylinderGeometry(0.045, 0.035, 0.42, 6), 0, 0.02, 0.18, 1.25),
        put(new T.CylinderGeometry(0.035, 0.05, 0.4, 6), 0, -0.25, 0.37, 0, 0, [1, 1.6, 1]),
        put(new T.SphereGeometry(0.1, 8, 6), 0, -0.6, 0.37, 0, 0, [1, 0.6, 1.2]),
      ]),
      wear: wearTex(T),
      shade: new T.CircleGeometry(0.85, 20).rotateX(-Math.PI / 2),
    };
    shared.shadeMat = new T.MeshBasicMaterial({ map: shadeTex(T), color: 0x000000, transparent: true, opacity: 0.95, depthWrite: false });
    shared.steel = new T.MeshStandardMaterial({ color: 0x8299aa, roughness: 0.55, metalness: 0.6, roughnessMap: shared.wear, bumpMap: shared.wear, bumpScale: 0.6, envMapIntensity: 0.6 });
    shared.brass = new T.MeshStandardMaterial({ color: 0xd2a860, roughness: 0.3, metalness: 0.85, envMapIntensity: 0.7 });
    return shared;
  }
  // Materiál, který mají roboti se stejným vzhledem společný (nesmí se měnit ani uvolňovat).
  // Klíče jsou jen čísla ze vzhledu, takže jich je omezený počet.
  function sharedMat(S, key, make) {
    if (!S.cache.has(key)) S.cache.set(key, make());
    return S.cache.get(key);
  }
  // Opotřebení plechu: spáry panelů, nýty, škrábance a skvrny. Jedna textura pro všechny
  // roboty (drsnost + jemný reliéf), aby nevypadali jako z hladkého plastu.
  function wearTex(T) {
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d');
    let s = 11;
    const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
    g.fillStyle = '#9a9a9a';
    g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 900; i++) {                   // jemné skvrny
      const v = 120 + Math.floor(r() * 90);
      g.fillStyle = 'rgba(' + v + ',' + v + ',' + v + ',.35)';
      g.fillRect(r() * 256, r() * 256, 1 + r() * 3, 1 + r() * 3);
    }
    for (let i = 0; i < 18; i++) {                    // větší ošoupaná místa
      const x = r() * 256, y = r() * 256, rad = 8 + r() * 22;
      const gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, 'rgba(200,200,200,.35)');
      gr.addColorStop(1, 'rgba(200,200,200,0)');
      g.fillStyle = gr;
      g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
    }
    g.strokeStyle = 'rgba(40,40,40,.8)';              // spáry panelů
    g.lineWidth = 2;
    for (const y of [64, 192]) { g.beginPath(); g.moveTo(0, y); g.lineTo(256, y); g.stroke(); }
    for (const x of [0, 128]) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 256); g.stroke(); }
    g.fillStyle = 'rgba(235,235,235,.9)';            // nýty podél spár
    for (const y of [56, 72, 184, 200]) for (let x = 8; x < 256; x += 21) { g.beginPath(); g.arc(x, y, 1.8, 0, 7); g.fill(); }
    g.strokeStyle = 'rgba(225,225,225,.5)';           // škrábance
    g.lineWidth = 1;
    for (let i = 0; i < 26; i++) {
      const x = r() * 256, y = r() * 256, a = r() * Math.PI, l = 6 + r() * 26;
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
    }
    const t = new T.CanvasTexture(c);
    t.wrapS = t.wrapT = T.RepeatWrapping;
    t.anisotropy = 4;
    return t;
  }
  // Měkký stín na podlaze: tmavý uprostřed a pod třemi nohami, do stran mizí
  function shadeTex(T) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    const spot = (x, y, r, a) => {
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, 'rgba(255,255,255,' + a + ')');
      gr.addColorStop(0.5, 'rgba(255,255,255,' + a * 0.5 + ')');
      gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.fillRect(0, 0, 128, 128);
    };
    spot(64, 64, 63, 0.95);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + Math.PI / 6;
      spot(64 + Math.sin(a) * 47, 64 + Math.cos(a) * 47, 17, 1);
    }
    return new T.CanvasTexture(c);
  }
  function textSprite(T, text, color) {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 64;
    const g = c.getContext('2d');
    g.font = '600 34px "Segoe UI", sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.lineWidth = 7; g.strokeStyle = 'rgba(2,16,28,.85)';
    g.strokeText(text, 128, 32);
    g.fillStyle = color;
    g.fillText(text, 128, 32);
    const t = new T.CanvasTexture(c);
    t.colorSpace = T.SRGBColorSpace;
    const s = new T.Sprite(new T.SpriteMaterial({ map: t, transparent: true, depthWrite: false }));
    s.scale.set(1.5, 0.375, 1);
    s.position.y = 2.12;
    return s;
  }

  function patternTex(T, n, hex) {
    if (!n) return null;
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d'), col = new T.Color(hex), hsl = { h: 0, s: 0, l: 0 };
    col.getHSL(hsl);
    g.fillStyle = '#' + col.getHexString();
    g.fillRect(0, 0, 128, 128);
    g.fillStyle = g.strokeStyle = hsl.l > 0.6 ? 'rgba(12,40,62,.75)' : 'rgba(255,255,255,.85)';
    if (n === 1) for (let i = 0; i < 4; i++) g.fillRect(0, 10 + i * 32, 128, 12);
    if (n === 2) for (let y = 0; y < 4; y++) for (let x = 0; x < 6; x++) { g.beginPath(); g.arc(x * 24 + (y % 2) * 12, 16 + y * 32, 6, 0, 7); g.fill(); }
    if (n === 3) {
      g.lineWidth = 8;
      for (let i = 0; i < 3; i++) { g.beginPath(); for (let x = 0; x <= 128; x += 4) g.lineTo(x, 22 + i * 42 + Math.sin((x / 128) * Math.PI * 8) * 8); g.stroke(); }
    }
    if (n === 4) g.fillRect(0, 0, 64, 128);
    if (n === 5) {                                    // šupiny
      g.lineWidth = 4;
      for (let y = 0; y < 7; y++) for (let x = -1; x < 6; x++) { g.beginPath(); g.arc(x * 24 + (y % 2) * 12 + 12, y * 20, 12, 0, Math.PI); g.stroke(); }
    }
    if (n === 6) {                                    // mramor (pevný „náhodný“ vzor)
      g.lineWidth = 3;
      let s = 7;
      const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
      for (let i = 0; i < 7; i++) {
        g.beginPath();
        let x = r() * 128, y = 0;
        g.moveTo(x, y);
        while (y < 128) { x += (r() - 0.5) * 30; y += 12 + r() * 10; g.lineTo(x, y); }
        g.stroke();
      }
    }
    if (n === 7) {                                    // hvězdná noc
      g.fillStyle = '#16245a'; g.fillRect(0, 0, 128, 128);
      g.fillStyle = '#fff6c9';
      for (let i = 0; i < 40; i++) { g.beginPath(); g.arc((i * 37) % 128, (i * 53) % 128, 1 + (i % 3), 0, 7); g.fill(); }
      g.fillStyle = 'rgba(120,180,255,.35)'; g.fillRect(0, 56, 128, 10);
    }
    const tex = new T.CanvasTexture(c);
    tex.colorSpace = T.SRGBColorSpace;
    return tex;
  }
  // Ozdoby na lucernu. Vrací skupinu, spin = část, která se točí.
  function makeHat(T, n, mats, own) {
    const g = new T.Group();
    g.position.y = 2.06;
    const put = (geo, mat, x, y, z) => {
      own.push(geo);
      const m = new T.Mesh(geo, mat);
      m.position.set(x, y, z);
      g.add(m);
      return m;
    };
    let spin = null;
    if (n === 1) {
      put(new T.CylinderGeometry(0.015, 0.015, 0.4, 6), mats.trim, 0, 0.18, 0);
      put(new T.SphereGeometry(0.07, 10, 8), mats.core, 0, 0.42, 0);
    } else if (n === 2) {
      for (let i = 0; i < 5; i++) {
        const m = put(new T.ConeGeometry(0.05, 0.26 + (i % 3) * 0.09, 5), mats.coral, Math.cos(i * 1.26) * 0.1, 0.12, Math.sin(i * 1.26) * 0.1);
        m.rotation.set(Math.sin(i * 1.26) * 0.45, 0, -Math.cos(i * 1.26) * 0.45);
      }
    } else if (n === 3) {
      put(new T.CylinderGeometry(0.02, 0.02, 0.2, 6), mats.trim, 0, 0.08, 0);
      spin = put(new T.BoxGeometry(0.62, 0.025, 0.1), mats.shell, 0, 0.2, 0);
    } else if (n === 4) {
      const m = put(new T.ConeGeometry(0.2, 0.45, 4), mats.shell, 0, 0.12, 0.08);
      m.scale.x = 0.22;
      m.rotation.x = 0.45;
    } else if (n === 5) {
      put(new T.TorusGeometry(0.17, 0.03, 6, 18), mats.trim, 0, 0, 0).rotation.x = Math.PI / 2;
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        put(new T.SphereGeometry(0.07, 8, 6), mats.coral, Math.cos(a) * 0.17, 0.1, Math.sin(a) * 0.17).scale.set(1, 1.5, 0.5);
      }
    } else if (n === 6) {
      spin = new T.Group();
      for (let i = 0; i < 4; i++) {
        const m = put(new T.SphereGeometry(0.05 + (i % 3) * 0.02, 10, 8), mats.globe, Math.cos(i * 1.57) * 0.17, 0.1 + i * 0.08, Math.sin(i * 1.57) * 0.17);
        spin.add(m);
      }
      g.add(spin);
    } else if (n === 7) {                             // krabí klepeta
      for (const s of [-1, 1]) {
        put(new T.CylinderGeometry(0.02, 0.025, 0.22, 6), mats.trim, s * 0.12, 0.08, 0).rotation.z = -s * 0.5;
        const claw = put(new T.SphereGeometry(0.08, 10, 8), mats.crab, s * 0.22, 0.22, 0);
        claw.scale.set(1, 1.4, 0.6);
        put(new T.ConeGeometry(0.035, 0.12, 6), mats.crab, s * 0.27, 0.32, 0).rotation.z = -s * 0.4;
      }
    } else if (n === 8) {                             // kapitánská čepice
      put(new T.CylinderGeometry(0.2, 0.22, 0.12, 20), mats.navy, 0, 0.05, 0);
      put(new T.CylinderGeometry(0.24, 0.24, 0.03, 20), mats.white, 0, 0.12, 0);
      const peak = put(new T.CylinderGeometry(0.15, 0.15, 0.02, 16, 1, false, 0, Math.PI), mats.navy, 0, 0.0, 0.08);
      peak.rotation.y = Math.PI / 2;
      put(new T.SphereGeometry(0.04, 8, 6), mats.trim, 0, 0.08, 0.2);
    } else if (n === 9) {                             // chapadla
      spin = new T.Group();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const m = put(new T.ConeGeometry(0.045, 0.36, 6), mats.octo, Math.cos(a) * 0.12, 0.16, Math.sin(a) * 0.12);
        m.rotation.set(Math.sin(a) * 0.7, 0, -Math.cos(a) * 0.7);
        spin.add(m);
      }
      g.add(spin);
    } else if (n === 10) {                            // světélko lampovníka
      const rod = put(new T.TorusGeometry(0.22, 0.018, 6, 16, Math.PI * 0.8), mats.trim, 0, 0.12, 0.05);
      rod.rotation.y = Math.PI / 2;
      put(new T.SphereGeometry(0.08, 12, 10), mats.lure, 0, 0.16, 0.3);
    } else if (n === 11) {                            // perlová koruna
      put(new T.TorusGeometry(0.18, 0.025, 6, 20), mats.trim, 0, 0.02, 0).rotation.x = Math.PI / 2;
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        put(new T.ConeGeometry(0.03, 0.14, 5), mats.trim, Math.cos(a) * 0.18, 0.09, Math.sin(a) * 0.18);
        put(new T.SphereGeometry(0.035, 10, 8), mats.white, Math.cos(a) * 0.18, 0.18, Math.sin(a) * 0.18);
      }
    }
    if (spin && spin.isGroup) own.push(...H9.mergeByMat(T, spin));
    if (!spin || spin.isGroup) own.push(...H9.mergeByMat(T, g));
    return { group: g, spin };
  }

  // rawLook = vzhled podle config.js (znovu se kontroluje, může být ze sítě)
  H9.makeRobot = function (T, rawLook) {
    const look = H9.cfg.cleanLook(rawLook), L = H9.cfg.LOOK;
    const S = sharedParts(T), g = new T.Group(), lean = new T.Group(), own = [];
    const bodyHex = L.color[look.color][1], glowHex = L.glow[look.glow][1];
    const col = new T.Color(bodyHex), light = new T.Color(glowHex < 0 ? bodyHex : glowHex);
    g.add(lean);
    const mesh = (geo, mat, y) => {
      const m = new T.Mesh(geo, mat);
      m.position.y = y;
      lean.add(m);
      return m;
    };
    // Lakovaný plech: trochu kovový, drsnost a reliéf ze společné textury opotřebení
    const shell = sharedMat(S, 'plech ' + look.pattern + ' ' + look.color, () => {
      const pattern = patternTex(T, look.pattern, bodyHex);
      return new T.MeshStandardMaterial({
        ...(pattern ? { map: pattern } : { color: col }),
        roughness: 0.62, metalness: 0.22, roughnessMap: S.wear, bumpMap: S.wear, bumpScale: 0.8, envMapIntensity: 0.55, flatShading: true,
      });
    });
    const trim = sharedMat(S, 'kov ' + look.trim, () => new T.MeshStandardMaterial({ color: L.trim[look.trim][1], roughness: 0.35, metalness: 0.8, roughnessMap: S.wear, envMapIntensity: 0.7 }));
    const coreMat = new T.MeshBasicMaterial({ color: light.clone().multiplyScalar(1.45) });
    // Sklo lucerny: hladké, s odlesky okolí
    const glassMat = new T.MeshStandardMaterial({
      color: light, transparent: true, opacity: 0.3, emissive: light, emissiveIntensity: 0.2, depthWrite: false,
      roughness: 0.06, metalness: 0.1, envMapIntensity: 1.3,
    });
    const trimMesh = mesh(S.trim, trim, 0);
    const solid = [mesh(S.body, shell, 0.9), trimMesh];
    const core = mesh(S.core, coreMat, 1.5);
    mesh(S.globe, glassMat, 1.5);
    // Materiály ozdob se vytvoří, jen když je ozdoba potřebuje, a pak jsou společné
    const hatMats = {
      trim, core: coreMat, shell, globe: glassMat,
      get coral() { return sharedMat(S, 'koral', () => new T.MeshLambertMaterial({ color: 0xff7f8f, emissive: 0x7a2036, emissiveIntensity: 0.5 })); },
      get crab() { return sharedMat(S, 'krab', () => new T.MeshLambertMaterial({ color: 0xff7a4d })); },
      get navy() { return sharedMat(S, 'modra', () => new T.MeshLambertMaterial({ color: 0x1d2f5a })); },
      get white() { return sharedMat(S, 'bila', () => new T.MeshStandardMaterial({ color: 0xf4f8ff, roughness: 0.25, metalness: 0.1 })); },
      get octo() { return sharedMat(S, 'chapadla', () => new T.MeshLambertMaterial({ color: 0xb58cff, emissive: 0x3a1f66, emissiveIntensity: 0.5 })); },
      get lure() { return sharedMat(S, 'lampa', () => new T.MeshBasicMaterial({ color: new T.Color(0x9ffcff).multiplyScalar(2) })); },
    };
    const hat = makeHat(T, look.hat, hatMats, own);
    const rainbow = glowHex === -2;
    lean.add(hat.group);
    solid.push(hat.group);
    // Kovová část ozdoby se přidá ke kovu na těle
    for (const m of hat.group.children.slice()) {
      if (m.material !== trim) continue;
      m.updateMatrix();
      const geo = H9.merge([S.trim, m.geometry.clone().applyMatrix4(m.matrix).translate(0, hat.group.position.y, 0)]);
      own.push(geo);
      trimMesh.geometry = geo;
      hat.group.remove(m);
    }

    // nálepka vpředu i vzadu
    solid.push(mesh(S.sticker, sharedMat(S, 'nalepka ' + look.mark, () => {
      const c = document.createElement('canvas');
      c.width = c.height = 96;
      const x = c.getContext('2d');
      x.fillStyle = '#f7fbff'; x.beginPath(); x.arc(48, 48, 44, 0, 7); x.fill();
      H9.drawIcon(x, L.mark[look.mark][1], 48, 48, 60, '#12324a');
      const tex = new T.CanvasTexture(c);
      tex.colorSpace = T.SRGBColorSpace;
      return new T.MeshLambertMaterial({ map: tex, transparent: true });
    }), 0));
    // Tři nohy se kreslí najednou (InstancedMesh). spin a hip jen počítají, kde která noha je.
    const legMesh = new T.InstancedMesh(S.leg, S.steel, 3);
    legMesh.boundingSphere = new T.Sphere(new T.Vector3(0, 0.4, 0), 1.2);   // i s rozkročenýma nohama
    lean.add(legMesh);
    solid.push(legMesh);
    const legs = [];
    for (let i = 0; i < 3; i++) {
      const spin = new T.Object3D(), hip = new T.Object3D();
      spin.rotation.y = (i / 3) * Math.PI * 2 + Math.PI / 6;
      spin.updateMatrix();
      hip.position.set(0, 0.68, 0.26);
      legs.push({ spin, hip, phase: (i / 3) * Math.PI * 2 });
    }
    // Stín je součást robota: když robot není vidět, není vidět ani stín, takže nikoho neprozradí.
    const shade = new T.Mesh(S.shade, S.shadeMat);
    shade.position.y = 0.03;
    g.add(shade);
    solid.push(shade);
    const placeLegs = () => {
      legs.forEach((l, i) => { l.hip.updateMatrix(); legMesh.setMatrixAt(i, l.hip.matrix.premultiply(l.spin.matrix)); });
      legMesh.instanceMatrix.needsUpdate = true;
    };
    placeLegs();
    const tag = textSprite(T, look.name, '#' + col.getHexString());
    tag.position.y = 2.75;
    g.add(tag);

    let walk = 0, off = false, t = 0, stepping = false;
    return {
      group: g, tag,
      // emote: 1 zamávání (naklánění), 2 otočka, 3 blikání lucernou
      animate(dt, speed, emote) {
        if (off) return;
        t += dt;
        walk += dt * (2 + speed * 2.6);
        const k = Math.min(1, speed / 2.5);
        for (const l of legs) {
          l.hip.position.y = 0.68 + Math.max(0, Math.sin(walk + l.phase)) * 0.13 * k;
          l.hip.rotation.x = Math.cos(walk + l.phase) * 0.22 * k;
        }
        if (k > 0 || stepping) placeLegs();                  // stojícímu robotovi se nohy nepočítají
        stepping = k > 0;
        lean.position.y = Math.abs(Math.sin(walk)) * 0.04 * k + (emote === 2 ? Math.abs(Math.sin(t * 6)) * 0.3 : 0);
        lean.rotation.z = Math.sin(walk) * 0.04 * k + (emote === 1 ? Math.sin(t * 9) * 0.3 : 0);
        lean.rotation.y = emote === 2 ? lean.rotation.y + dt * 8 : 0;
        core.scale.setScalar(1 + Math.sin(walk * 0.8) * 0.07 + (emote === 3 ? Math.sin(t * 16) * 0.6 : 0));
        if (hat.spin) hat.spin.rotation.y += dt * (2 + speed * 3);
        if (rainbow) {
          const c = new T.Color().setHSL((t * 0.12) % 1, 0.9, 0.6);
          coreMat.color.copy(c).multiplyScalar(1.45);
          glassMat.color.copy(c);
          glassMat.emissive.copy(c);
        }
      },
      // Signál: zhaslý hráč, ze kterého zbylo jen světlo
      setGhost(on) {
        for (const m of solid) m.visible = !on;
        tag.material.opacity = on ? 0.5 : 1;
      },
      // Zhaslý robot: lucerna bez světla, tělo leží na boku
      shutDown() {
        off = true;
        coreMat.color.setHex(0x16222c);
        glassMat.emissiveIntensity = 0;
        glassMat.color.setHex(0x41525e);
        lean.rotation.z = 1.35;
        lean.position.y = 0.36;
        legs.forEach((l, i) => { l.hip.rotation.x = 0.5 + i * 0.15; });
        placeLegs();
        tag.visible = false;
      },
      dispose() {
        g.removeFromParent();
        own.forEach((geo) => geo.dispose());
        legMesh.dispose();
        [coreMat, glassMat, tag.material].forEach((m) => { if (m.map) m.map.dispose(); m.dispose(); });   // ostatní materiály jsou společné
      },
    };
  };

  // ---------- zvuky (WebAudio, žádné soubory) ----------
  let ac = null, master = null, muted = false;
  function tone(f, dur, { type = 'sine', vol = 0.15, to = 0, delay = 0 } = {}) {
    if (!ac || muted) return;
    const t = ac.currentTime + delay, o = ac.createOscillator(), g = ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(master);
    o.start(t); o.stop(t + dur + 0.05);
  }
  H9.sound = {
    unlock() {
      if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      ac = new AC();
      master = ac.createGain();
      master.gain.value = 0.8;
      master.connect(ac.destination);
      // tiché hučení hlubiny
      for (const [f, v] of [[48, 0.05], [72.4, 0.025], [96.8, 0.012]]) {
        const o = ac.createOscillator(), g = ac.createGain(), lfo = ac.createOscillator(), lg = ac.createGain();
        o.frequency.value = f; g.gain.value = v;
        lfo.frequency.value = 0.07 + Math.random() * 0.1; lg.gain.value = v * 0.5;
        lfo.connect(lg).connect(g.gain);
        o.connect(g).connect(master);
        o.start(); lfo.start();
      }
    },
    toggle() { muted = !muted; if (master) master.gain.value = muted ? 0 : 0.8; return muted; },
    // Pro hudbu (music.js): zvukový kontext a hlavní hlasitost, až po prvním kliknutí
    ctx() { return ac && ac.state === 'running' ? { ac, master } : null; },
    step(vol = 1) { tone(150 + Math.random() * 50, 0.06, { type: 'triangle', vol: 0.06 * vol, to: 80 }); },
    click() { tone(620, 0.06, { type: 'triangle', vol: 0.08, to: 820 }); },
    good() { [523, 784, 1047].forEach((f, i) => tone(f, 0.22, { vol: 0.1, delay: i * 0.08 })); },
    bad() { tone(190, 0.22, { type: 'sawtooth', vol: 0.06, to: 110 }); },
    zap() { tone(900, 0.5, { type: 'sawtooth', vol: 0.12, to: 45 }); tone(70, 0.7, { vol: 0.2, to: 35, delay: 0.1 }); },
    clang(vol = 1) { [310, 467, 733].forEach((f) => tone(f, 0.5, { type: 'triangle', vol: 0.09 * vol, to: f * 0.96 })); },
    bell() { for (let i = 0; i < 3; i++) [660, 990, 1485].forEach((f) => tone(f, 0.9, { vol: 0.08, delay: i * 0.4 })); },
    ability() { [330, 495, 660].forEach((f, i) => tone(f, 0.3, { type: 'triangle', vol: 0.09, to: f * 1.5, delay: i * 0.07 })); },
    alarm() { tone(440, 0.35, { type: 'square', vol: 0.045, to: 620 }); tone(620, 0.35, { type: 'square', vol: 0.045, to: 440, delay: 0.4 }); },
    win() { [392, 523, 659, 784, 1047].forEach((f, i) => tone(f, 0.5, { vol: 0.12, delay: i * 0.13 })); },
    lose() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.55, { type: 'triangle', vol: 0.12, delay: i * 0.2 })); },
  };
})();
