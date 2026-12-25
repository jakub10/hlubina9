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
    const Z = H9.shapes, V = (pts) => pts.map(([r, y]) => new T.Vector2(r, y));
    const hoop = (ry) => put(new T.TorusGeometry(0.325, 0.019, 6, 32), 0, 1.5, 0, 0, ry);
    // Tělo: šestihran s oblými rohy a hranami, uprostřed trochu vypouklý
    const R = (y) => { const k = (y - 0.65) / 0.5; return 0.385 - 0.112 * k + 0.018 * Math.sin(Math.PI * k); };
    const body = Z.hexLathe(T, [[0.33, 0.65], [R(0.66) - 0.02, 0.652], [R(0.67) - 0.006, 0.663], ...[0.68, 0.76, 0.84, 0.92, 1, 1.08, 1.12].map((y) => [R(y), y]), [R(1.14) - 0.006, 1.137], [R(1.15) - 0.022, 1.15], [0.12, 1.152]]);
    { const p = body.attributes.position, uv = body.attributes.uv; for (let i = 0; i < p.count; i++) uv.setY(i, Math.min(1, Math.max(0, (p.getY(i) - 0.65) / 0.5))); }
    // Nálepka leží na plechu, i když je plech zahnutý
    const sticker = (back) => {
      const geo = new T.RingGeometry(0.0005, 0.13, 28, 4), p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i) + 0.93;
        let a = 0;
        for (let k = 0; k < 4; k++) a = Math.asin(x / (R(y) * Z.hex(a)));
        p.setXYZ(i, x, y, Math.cos(a) * R(y) * Z.hex(a) + 0.006);
      }
      geo.computeVertexNormals();
      return back ? geo.rotateY(Math.PI) : geo;
    };
    // Noha: kloub v kyčli, stehno, koleno s čepem, holeň s pístem, kotník a gumová pata.
    // Barva dílů je uložená ve tvaru (paint), takže noha je pořád jen jedno kreslení.
    const DARK = [0.2, 0.22, 0.25], LIGHT = [1.25, 1.22, 1.15], WARM = [1.35, 0.95, 0.5];
    const part = (geo, tone, x = 0, y = 0, z = 0, rx = 0, rz = 0) => Z.paint(T, geo.rotateZ(rz).rotateX(rx).translate(x, y, z), () => tone);
    const KNEE = [0, 0.1, 0.36], ANKLE = [0, -0.52, 0.4], side = Math.PI / 2;
    const leg = H9.merge([
      part(new T.SphereGeometry(0.072, 12, 8), DARK, 0, -0.02, 0.02),
      part(Z.tube(T, [[0, -0.02, 0.03], [0, 0.05, 0.2], KNEE], (t) => 0.05 - Math.abs(t - 0.45) * 0.022, 6, 10), [1, 1, 1]),
      part(new T.CylinderGeometry(0.056, 0.056, 0.034, 16), LIGHT, 0, 0.045, 0.19, 1.15),              // objímka na stehně
      part(new T.CylinderGeometry(0.066, 0.066, 0.1, 18), DARK, ...KNEE, 0, side),
      part(new T.CylinderGeometry(0.034, 0.034, 0.128, 12), WARM, ...KNEE, 0, side),                    // čep kolena
      part(Z.tube(T, [KNEE, [0, -0.2, 0.39], ANKLE], (t) => (t < 0.5 ? 0.047 : 0.034), 8, 10), [1, 1, 1]),
      part(new T.CylinderGeometry(0.054, 0.054, 0.03, 16), LIGHT, 0, -0.205, 0.39),
      part(Z.tube(T, [[0, 0.0, 0.315], [0, -0.2, 0.335], [0, -0.42, 0.37]], () => 0.014, 3, 6), WARM),   // píst
      part(new T.SphereGeometry(0.052, 10, 7), DARK, ...ANKLE),
      part(new T.LatheGeometry(V([[0.02, -0.62], [0.108, -0.62], [0.124, -0.605], [0.122, -0.585], [0.1, -0.575]]), 24), DARK, 0, -0.03, 0.4),
      part(new T.LatheGeometry(V([[0.104, -0.605], [0.1, -0.575], [0.07, -0.545], [0.045, -0.52], [0.01, -0.515]]), 24), [1, 1, 1], 0, -0.03, 0.4),
    ]);
    const bolts = [];
    for (let i = 0; i < 12; i++) {                             // šrouby po obvodu spodní desky
      const a = (i + 0.5) / 12 * Math.PI * 2, r = 0.402 * Z.hex(a);
      bolts.push(put(new T.SphereGeometry(0.0165, 6, 4), Math.sin(a) * r, 0.69, Math.cos(a) * r));
    }
    shared = {
      body,
      globe: new T.SphereGeometry(0.31, 28, 16),
      core: new T.LatheGeometry(V([[0.001, -0.16], [0.05, -0.155], [0.085, -0.12], [0.1, -0.08], [0.128, -0.02], [0.14, 0.04], [0.128, 0.1], [0.09, 0.145], [0.045, 0.165], [0.001, 0.17]]), 16),   // žárovka
      // nálepka vpředu i vzadu v jedné geometrii
      sticker: H9.merge([sticker(false), sticker(true)]),
      cache: new Map(),
      trim: H9.merge([
        Z.hexLathe(T, [[0.3, 0.643], [0.385, 0.645], [0.4, 0.656], [0.404, 0.69], [0.4, 0.722], [0.385, 0.734], [0.3, 0.736]]),
        Z.hexLathe(T, [[0.2, 1.128], [0.288, 1.13], [0.296, 1.146], [0.288, 1.163], [0.18, 1.168]]),
        new T.LatheGeometry(V([[0.215, 1.16], [0.222, 1.18], [0.2, 1.194], [0.212, 1.208], [0.212, 1.222], [0.188, 1.238], [0.192, 1.256], [0.17, 1.268], [0.02, 1.27]]), 30),
        hoop(0), hoop(Math.PI / 3), hoop((2 * Math.PI) / 3),
        Z.hexLathe(T, [[0.1, 1.775], [0.245, 1.778], [0.258, 1.79], [0.25, 1.803], [0.175, 1.85], [0.105, 1.9], [0.07, 1.935], [0.045, 1.95], [0.001, 1.952]]),
        put(new T.TorusGeometry(0.1, 0.02, 10, 28), 0, 2.0, 0),
        ...bolts,
      ]),
      leg,
      wear: wearTex(T),
      shade: new T.CircleGeometry(0.85, 20).rotateX(-Math.PI / 2),
    };
    shared.shadeMat = new T.MeshBasicMaterial({ map: shadeTex(T), color: 0x000000, transparent: true, opacity: 0.95, depthWrite: false });
    shared.scuff = H9.textures.wear(T);
    shared.steel = scuffed(new T.MeshStandardMaterial({ color: 0x8299aa, roughness: 0.5, metalness: 0.65, roughnessMap: shared.wear, envMapIntensity: 0.7, vertexColors: true }), shared.scuff, false);
    return shared;
  }
  // Odřený povrch: skvrny a škrábance ze společného vzoru. paint = lakované tělo, kterému se
  // u hran a rohů odřel lak až na kov a dole na něm drží špína.
  function scuffed(mat, tex, paint) {
    mat.onBeforeCompile = (s) => {
      s.uniforms.uScuff = { value: tex };
      s.uniforms.uPaint = { value: paint ? 1 : 0 };
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uScuff; uniform float uPaint;')
        .replace('#include <color_fragment>', `#include <color_fragment>
          vec2 su = vRoughnessMapUv;
          vec3 sc = texture2D(uScuff, su * vec2(1.9, .62)).rgb, fine = texture2D(uScuff, su * vec2(5., 1.7) + .37).rgb;
          float edge = max(smoothstep(.1, 0., min(su.y, 1. - su.y)), smoothstep(.1, 0., abs(fract(su.x * 6. + .5) - .5)) * .8);
          float bare = uPaint * smoothstep(.5, .72, edge * .75 + (fine.r - .5) * .55 + (sc.r - .5) * .3);
          bare = max(bare, uPaint * fine.b * .55);
          diffuseColor.rgb *= mix(.66 + sc.r * .5, .74 + sc.r * .36, uPaint);
          diffuseColor.rgb *= 1. - uPaint * (1. - smoothstep(0., .4, su.y)) * .3;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.3, .31, .32) * (.6 + fine.r * .7), bare);`)
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, .8, bare); roughnessFactor = clamp(roughnessFactor + (.5 - sc.r) * .4 - bare * .1, .1, 1.);');
    };
    return mat;
  }
  // Materiál, který mají roboti se stejným vzhledem společný (nesmí se měnit ani uvolňovat).
  // Klíče jsou jen čísla ze vzhledu, takže jich je omezený počet.
  function sharedMat(S, key, make) {
    if (!S.cache.has(key)) S.cache.set(key, make());
    return S.cache.get(key);
  }
  // Žárovka svítí nejvíc uprostřed, k okraji slábne, takže nevypadá jako plochý kruh
  function bulb(mat) {
    mat.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vFace;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvFace = abs(dot(normalize(normalMatrix * normal), normalize(mvPosition.xyz)));');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vFace;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = diffuseColor.rgb * mix(.5, 1.12, vFace * vFace) + vec3(.35) * pow(vFace, 5.);');
    };
    return mat;
  }
  // Sklo: zepředu skoro průhledné, na okraji hustší
  function glass(mat) {
    mat.onBeforeCompile = (s) => {
      s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `float rim = 1. - abs(dot(normal, normalize(vViewPosition)));
        diffuseColor.a = min(.9, diffuseColor.a * (.5 + rim * rim * rim * 2.6));
        #include <opaque_fragment>`);
    };
    return mat;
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
  // Barva jména na tmavém pozadí: tmavé barvy (Půlnoční) zesvětlí k bílé, ať jdou přečíst
  H9.textHex = (c) => {
    const r = c >> 16, g = (c >> 8) & 255, b = c & 255, l = 0.3 * r + 0.59 * g + 0.11 * b;
    const k = l < 140 ? (140 - l) / (255 - l) : 0, up = (v) => Math.round(v + (255 - v) * k);
    return '#' + ((up(r) << 16) | (up(g) << 8) | up(b)).toString(16).padStart(6, '0');
  };
  function textSprite(T, text, color) {
    const c = document.createElement('canvas');
    c.width = 256; c.height = 64;
    const g = c.getContext('2d');
    g.font = '600 34px "Segoe UI", sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle';
    // Tmavý podklad: ve skupině robotů bližší jméno zakryje vzdálenější a nesplývá se světlým pozadím
    const w = Math.min(250, g.measureText(text).width + 34);
    g.fillStyle = 'rgba(2,16,28,.78)';
    g.beginPath();
    if (g.roundRect) g.roundRect(128 - w / 2, 9, w, 46, 23); else g.rect(128 - w / 2, 9, w, 46);
    g.fill();
    g.lineWidth = 7; g.strokeStyle = 'rgba(2,16,28,.85)';
    g.strokeText(text, 128, 32);
    g.fillStyle = color;
    g.fillText(text, 128, 32);
    const t = new T.CanvasTexture(c);
    t.colorSpace = T.SRGBColorSpace;
    const s = new T.Sprite(new T.SpriteMaterial({ map: t, transparent: true, depthWrite: false, fog: false }));   // v mlze nebledne
    s.renderOrder = 5.5;                                     // až po sklech (5), ať je nepřekryjí, ale před inkoustem (6), který jméno schová
    s.scale.set(1.5, 0.375, 1);
    s.position.y = 2.12;
    return s;
  }

  function patternTex(T, n, hex) {
    if (!n) return null;
    const c = document.createElement('canvas');
    // Plech kolem těla je asi čtyřikrát delší než vyšší, plátno taky. Jinak by z puntíků byly šmouhy.
    const W = 512, H = 128, STEP = W / 20;                    // 20 opakování dokola, ať vzor navazuje i ve švu
    c.width = W; c.height = H;
    const g = c.getContext('2d'), col = new T.Color(hex), hsl = { h: 0, s: 0, l: 0 };
    col.getHSL(hsl);
    g.fillStyle = '#' + col.getHexString();
    g.fillRect(0, 0, W, H);
    g.fillStyle = g.strokeStyle = hsl.l > 0.6 ? 'rgba(12,40,62,.75)' : 'rgba(255,255,255,.85)';
    if (n === 1) for (let i = 0; i < 4; i++) g.fillRect(0, 10 + i * 32, W, 12);
    if (n === 2) for (let y = 0; y < 4; y++) for (let x = 0; x <= 20; x++) { g.beginPath(); g.arc((x + (y % 2) / 2) * STEP, 16 + y * 32, 7, 0, 7); g.fill(); }
    if (n === 3) {
      g.lineWidth = 8;
      for (let i = 0; i < 3; i++) { g.beginPath(); for (let x = 0; x <= W; x += 4) g.lineTo(x, 22 + i * 42 + Math.sin((x / W) * Math.PI * 20) * 9); g.stroke(); }
    }
    if (n === 4) g.fillRect(0, 0, W / 2, H);
    if (n === 5) {                                    // šupiny
      g.lineWidth = 3;
      for (let y = 0; y < 9; y++) for (let x = -1; x <= 20; x++) { g.beginPath(); g.arc((x + (y % 2) / 2 + 0.5) * STEP, y * 15 - 4, STEP / 2, 0, Math.PI); g.stroke(); }
    }
    if (n === 6) {                                    // mramor (pevný „náhodný“ vzor)
      let s = 7;
      const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
      for (let i = 0; i < 18; i++) {
        g.lineWidth = 1 + r() * 3;
        g.beginPath();
        let x = 20 + r() * (W - 40), y = 0;
        g.moveTo(x, y);
        while (y < H) { x += (r() - 0.4) * 34; y += 8 + r() * 10; g.lineTo(x, y); }
        g.stroke();
      }
    }
    if (n === 7) {                                    // hvězdná noc
      g.fillStyle = '#16245a'; g.fillRect(0, 0, W, H);
      const band = g.createLinearGradient(0, 30, 0, 98);
      band.addColorStop(0, 'rgba(120,150,255,0)'); band.addColorStop(0.5, 'rgba(120,180,255,.4)'); band.addColorStop(1, 'rgba(120,150,255,0)');
      g.fillStyle = band; g.fillRect(0, 30, W, 68);
      g.fillStyle = '#fff6c9';
      for (let i = 0; i < 130; i++) { g.beginPath(); g.arc((i * 197) % W, (i * 53) % H, 0.8 + (i * 7 % 5) * 0.45, 0, 7); g.fill(); }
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
    // Ozdoby jsou zvenku i zblízka celé: vepředu robota je +z, očko lucerny končí ve výšce 0,06
    const Z = H9.shapes, PI = Math.PI, turn = (pts) => pts.map(([a, b]) => new T.Vector2(a, b));
    const rod = (pts, r, seg = 10) => Z.tube(T, pts, typeof r === 'function' ? r : () => r, seg, 8);
    let spin = null;
    if (n === 1) {                                    // anténa s cívkou a dvěma příčkami
      put(new T.LatheGeometry(turn([[0.001, 0.12], [0.03, 0.115], [0.045, 0.08], [0.05, 0.03], [0.03, 0.01]].reverse()), 16), mats.trim, 0, 0.02, 0);
      put(rod([[0, 0.1, 0], [0, 0.3, 0], [0, 0.5, 0]], (t) => 0.014 - t * 0.005, 3), mats.trim, 0, 0, 0);
      for (let i = 0; i < 4; i++) put(new T.TorusGeometry(0.026, 0.007, 6, 16), mats.trim, 0, 0.16 + i * 0.022, 0).rotation.x = PI / 2;
      for (const [y, w] of [[0.32, 0.13], [0.39, 0.08]]) {
        put(new T.CylinderGeometry(0.007, 0.007, w * 2, 6), mats.trim, 0, y, 0).rotation.z = PI / 2;
        for (const s of [-1, 1]) put(new T.SphereGeometry(0.015, 8, 6), mats.trim, s * w, y, 0);
      }
      put(new T.SphereGeometry(0.06, 18, 14), mats.core, 0, 0.53, 0);
    } else if (n === 2) {                             // větvený korál
      const c = put(Z.coral(T, 0), mats.coral, 0, 0.02, 0);
      c.scale.set(0.85, 0.5, 0.85);
    } else if (n === 3) {                             // vrtulka se třemi zkroucenými listy
      put(new T.CylinderGeometry(0.018, 0.03, 0.2, 12), mats.trim, 0, 0.12, 0);
      spin = new T.Group();
      for (let i = 0; i < 3; i++) {
        const blade = new T.SphereGeometry(0.17, 18, 8), p = blade.attributes.position;
        for (let k = 0; k < p.count; k++) {
          const x = p.getX(k), a = 0.75 - (x + 0.17) * 1.4, w = 0.26 + (x + 0.17) * 0.55, y = p.getY(k) * 0.07, z = p.getZ(k) * w;   // ke špičce širší a plošší
          p.setXYZ(k, x + 0.19, y * Math.cos(a) + z * Math.sin(a), z * Math.cos(a) - y * Math.sin(a));
        }
        blade.computeVertexNormals();
        spin.add(put(blade.rotateY((i / 3) * PI * 2), mats.paint, 0, 0.23, 0));
      }
      spin.add(put(new T.LatheGeometry(turn([[0.001, -0.035], [0.05, -0.03], [0.055, 0], [0.04, 0.04], [0.001, 0.07]]), 18), mats.white, 0, 0.23, 0));
      g.add(spin);
    } else if (n === 4) {                             // hřbetní ploutev, špička míří dozadu
      const f = new T.Shape();
      f.moveTo(0.25, 0); f.bezierCurveTo(0.17, 0.2, 0.02, 0.4, -0.22, 0.47); f.bezierCurveTo(-0.12, 0.32, -0.13, 0.14, -0.2, 0); f.lineTo(0.25, 0);
      const fin = new T.ExtrudeGeometry(f, { depth: 0.02, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.028, bevelSegments: 3, curveSegments: 14 }).translate(0, 0, -0.01).rotateY(-PI / 2);
      put(fin, mats.paint, 0, 0.05, 0);
      const saddle = put(new T.SphereGeometry(0.2, 20, 10, 0, PI * 2, 0, PI / 2), mats.trim, 0, 0.02, 0);   // sedlo, na kterém ploutev drží
      saddle.scale.set(0.42, 0.42, 1.25);
    } else if (n === 5) {                             // koruna z vějířových mušlí
      put(new T.TorusGeometry(0.18, 0.026, 8, 32), mats.trim, 0, 0.0, 0).rotation.x = PI / 2;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * PI * 2, big = i % 2 ? 0.19 : 0.25;
        const shell = put(Z.sheet(T, (u, v) => {
          const f = (u - 0.5) * 2.3, e = v * big * (0.94 + 0.06 * Math.abs(Math.cos(u * PI * 7))) * (1 - f * f * 0.1);
          return [Math.sin(f) * e, Math.cos(f) * e, Math.sin(v * PI * 0.8) * 0.055 + Math.abs(Math.sin(u * PI * 7)) * 0.016 * v];
        }, 28, 5), mats.shells, Math.sin(a) * 0.18, 0.015, Math.cos(a) * 0.18);
        shell.rotation.set(0.3, a, 0, 'YXZ');
        put(new T.SphereGeometry(0.03, 12, 8), mats.white, Math.sin(a) * 0.205, 0.02, Math.cos(a) * 0.205);
      }
    } else if (n === 6) {
      spin = new T.Group();
      for (let i = 0; i < 7; i++) {
        const m = put(new T.SphereGeometry([0.085, 0.05, 0.07, 0.035, 0.06, 0.028, 0.045][i], 16, 12), mats.globe, Math.cos(i * 2.1) * (0.06 + i * 0.018), 0.11 + i * 0.062, Math.sin(i * 2.1) * (0.06 + i * 0.018));
        spin.add(m);
      }
      g.add(spin);
    } else if (n === 7) {                             // krabí klepeta na ramenech s kloubem
      for (const s of [-1, 1]) {
        put(rod([[s * 0.03, 0.0, 0], [s * 0.16, 0.04, 0], [s * 0.22, 0.15, 0]], (t) => 0.034 - Math.abs(t - 0.5) * 0.014), mats.crab, 0, 0, 0);
        put(new T.SphereGeometry(0.036, 10, 8), mats.trim, s * 0.22, 0.155, 0);
        const claw = put(Z.claw(T, -s), mats.crab, s * 0.235, 0.23, 0);
        claw.scale.setScalar(0.3);
        claw.rotation.z = -s * 0.12;
      }
    } else if (n === 8) {                             // kapitánská čepice: páska, nafouklý vršek, kšilt a odznak
      put(new T.LatheGeometry(turn([[0.19, 0], [0.205, 0.0], [0.212, 0.04], [0.21, 0.085], [0.19, 0.09]]), 36), mats.navy, 0, -0.02, 0);
      const crown = put(new T.LatheGeometry(turn([[0.2, 0.0], [0.235, 0.03], [0.285, 0.075], [0.292, 0.095], [0.275, 0.115], [0.16, 0.135], [0.001, 0.14]]), 36), mats.white, 0, 0.055, -0.01);
      crown.rotation.x = -0.1;                               // vršek je vpředu zdvižený
      const peak = put(new T.SphereGeometry(0.2, 26, 10), mats.navy, 0, -0.015, 0.15);
      peak.scale.set(0.98, 0.09, 0.78); peak.rotation.x = 0.32;
      put(new T.TorusGeometry(0.213, 0.011, 6, 26, PI * 0.8), mats.trim, 0, 0.005, 0).rotation.set(PI / 2, 0, PI * 0.1);   // zlatá šňůra
      put(new T.TorusGeometry(0.03, 0.009, 6, 18), mats.trim, 0, 0.075, 0.232);
      put(new T.SphereGeometry(0.02, 10, 8), mats.trim, 0, 0.075, 0.232);
      for (const s of [-1, 1]) put(new T.SphereGeometry(0.02, 8, 6), mats.trim, s * 0.055, 0.07, 0.225).scale.set(1.7, 0.55, 0.5);
    } else if (n === 9) {                             // chapadla s přísavkami, konce zatočené
      spin = new T.Group();
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * PI * 2, k = i % 2, at = (d, y, t = 0) => [Math.cos(a + t) * d, y, Math.sin(a + t) * d];
        const pts = [at(0.03, 0.0), at(0.1, 0.12 + k * 0.03), at(0.2, 0.2 + k * 0.08, 0.15), at(0.3, 0.27 + k * 0.1, 0.35), at(0.3, 0.38 + k * 0.1, 0.5), at(0.22, 0.4 + k * 0.1, 0.5), at(0.21, 0.34 + k * 0.1, 0.42)];
        spin.add(put(rod(pts, (t) => 0.046 * Math.pow(1 - t, 0.75) + 0.006, 18), mats.octo, 0, 0, 0));
        const curve = new T.CatmullRomCurve3(pts.map((q) => new T.Vector3(...q)));
        for (let j = 0; j < 4; j++) {
          const t = 0.22 + j * 0.13, q = curve.getPointAt(t), w = 0.046 * Math.pow(1 - t, 0.75);
          spin.add(put(new T.SphereGeometry(w * 0.45, 7, 5), mats.white, q.x + Math.cos(a) * w * 0.65, q.y - w * 0.75, q.z + Math.sin(a) * w * 0.65));
        }
      }
      g.add(spin);
    } else if (n === 10) {                            // světélko lampovníka na ohnutém prutu
      put(new T.SphereGeometry(0.05, 14, 10), mats.trim, 0, 0.06, 0).scale.y = 0.8;
      put(rod([[0, 0.06, 0], [0, 0.28, -0.05], [0, 0.44, 0.05], [0, 0.45, 0.2], [0, 0.36, 0.29]], (t) => 0.024 - t * 0.012, 18), mats.trim, 0, 0, 0);
      put(new T.CylinderGeometry(0.02, 0.034, 0.035, 12), mats.trim, 0, 0.345, 0.297);
      put(new T.SphereGeometry(0.07, 18, 14), mats.lure, 0, 0.27, 0.3).scale.y = 1.15;
    } else if (n === 11) {                            // perlová koruna: obruč s lemem, hroty a perly
      put(new T.LatheGeometry(turn([[0.185, 0], [0.205, 0], [0.205, 0.07], [0.185, 0.07], [0.185, 0]]), 40), mats.trim, 0, -0.01, 0);
      for (const y of [0, 0.055]) put(new T.TorusGeometry(0.205, 0.012, 6, 40), mats.trim, 0, y, 0).rotation.x = PI / 2;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * PI * 2, h = i % 2 ? 0.1 : 0.17, X = Math.sin(a) * 0.197, Q = Math.cos(a) * 0.197;
        const spike = put(new T.ConeGeometry(0.062, h, 4, 1).rotateY(PI / 4), mats.trim, X, 0.055 + h / 2, Q);
        spike.scale.z = 0.3; spike.rotation.y = a;
        put(new T.SphereGeometry(i % 2 ? 0.02 : 0.03, 12, 9), mats.white, X, 0.07 + h, Q);
        put(new T.SphereGeometry(0.015, 9, 7), mats.white, Math.sin(a) * 0.21, 0.028, Math.cos(a) * 0.21);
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
      return scuffed(new T.MeshStandardMaterial({
        ...(pattern ? { map: pattern } : { color: col }),
        roughness: 0.62, metalness: 0.22, roughnessMap: S.wear, bumpMap: S.wear, bumpScale: 0.8, envMapIntensity: 0.6,
      }), S.scuff, true);
    });
    const trim = sharedMat(S, 'kov ' + look.trim, () => scuffed(new T.MeshStandardMaterial({ color: L.trim[look.trim][1], roughness: 0.35, metalness: 0.8, roughnessMap: S.wear, envMapIntensity: 0.8 }), S.scuff, false));
    const coreMat = bulb(new T.MeshBasicMaterial({ color: light.clone().multiplyScalar(1.45) }));
    // Sklo lucerny: hladké, s odlesky okolí
    const glassMat = glass(new T.MeshStandardMaterial({
      color: light, transparent: true, opacity: 0.3, emissive: light, emissiveIntensity: 0.2, depthWrite: false,
      roughness: 0.06, metalness: 0.1, envMapIntensity: 1.3,
    }));
    const trimMesh = mesh(S.trim, trim, 0);
    const solid = [mesh(S.body, shell, 0), trimMesh];
    const core = mesh(S.core, coreMat, 1.5);
    mesh(S.globe, glassMat, 1.5);
    // Materiály ozdob se vytvoří, jen když je ozdoba potřebuje, a pak jsou společné
    const hatMats = {
      trim, core: coreMat, shell, globe: glassMat,
      get coral() { return sharedMat(S, 'koral', () => { const m = H9.shapes.coralMaterial(T); m.color.set(0xff8296).multiplyScalar(1.7); return m; }); },
      get shells() { return sharedMat(S, 'musle', () => new T.MeshLambertMaterial({ color: 0xffab9c, emissive: 0x7a2036, emissiveIntensity: 0.35, side: T.DoubleSide })); },
      // Hladký lak v barvě těla (bez vzoru a nýtů, ty na malé ozdobě vypadaly jako cihly)
      get paint() { return sharedMat(S, 'lak ' + look.color, () => new T.MeshStandardMaterial({ color: col, roughness: 0.35, metalness: 0.15, envMapIntensity: 0.8 })); },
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
    hat.group.updateWorldMatrix(true, true);
    const hatTop = new T.Box3().setFromObject(hat.group).max.y;   // bez ozdoby -Infinity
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
    // Vlastní obal společného tvaru nohy (H9.shareGeo ve world.js): jinak by se kreslení nohou všech robotů přepínalo
    const legGeo = H9.shareGeo(T, S.leg);
    const legMesh = new T.InstancedMesh(legGeo, S.steel, 3);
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
    const tag = textSprite(T, look.name, H9.textHex(bodyHex));
    tag.position.y = Math.max(2.5, hatTop) + 0.24;           // nad ozdobou, ať je vysoká jakkoli
    g.add(tag);

    let walk = 0, off = false, t = 0, stepping = false;
    const lit = new T.Color();
    // Robot leží na podlaze celou délkou, noha pod ním je složená k tělu a stín je pod ním. k = 0 stojí, 1 leží
    const lay = (k) => {
      lean.rotation.z = 1.665 * k;
      lean.position.y = 0.475 * k;
      legs.forEach((l, i) => { l.hip.rotation.x = [0.3, 0.75, 1.4][i] * k; });
      shade.position.x = -0.95 * k;
      shade.scale.set(1 + 0.45 * k, 1, 1 - 0.25 * k);
      placeLegs();
    };
    return {
      group: g, tag, light,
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
      // Pro scénu po zhasnutí: jas lucerny (0 = zhaslá, 1 = běžná) a pád na bok (0 = stojí, 1 = leží).
      // Volá se až po animate().
      lantern(k) {
        coreMat.color.setHex(0x16222c).lerp(lit.copy(light).multiplyScalar(1.45), k);
        glassMat.color.setHex(0x41525e).lerp(light, Math.min(1, k));
        glassMat.emissiveIntensity = 0.2 * k;
      },
      topple(k) {
        if (!k) return;
        lay(k);
      },
      // Zhaslý robot: lucerna bez světla, tělo leží na boku
      shutDown() {
        off = true;
        coreMat.color.setHex(0x16222c);
        glassMat.emissiveIntensity = 0;
        glassMat.color.setHex(0x41525e);
        lay(1);
        tag.visible = false;
      },
      dispose() {
        g.removeFromParent();
        own.forEach((geo) => geo.dispose());
        legMesh.dispose();
        H9.unshareGeo(legGeo);                               // jen obal, tvar S.leg je společný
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
    draw() { [392, 440, 392].forEach((f, i) => tone(f, 0.4, { type: 'triangle', vol: 0.12, delay: i * 0.18 })); },
    get muted() { return muted; },
    lose() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.55, { type: 'triangle', vol: 0.12, delay: i * 0.2 })); },
  };
})();
