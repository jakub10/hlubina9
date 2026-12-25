// HLUBINA 9 – 3D svět: stanice, moře, zvířata a světla. Vše z vlastních tvarů
// a textur kreslených kódem (žádné stažené modely).
(function () {
  'use strict';
  const H9 = window.H9;

  // Spojí díly skupiny se stejným materiálem do jednoho = méně kreslení (i pro robots.js a sea.js).
  // Díly, které se hýbou samy (userData.wave), nechá být. Vrátí nové geometrie kvůli dispose().
  H9.mergeByMat = function (T, group) {
    const byMat = new Map(), made = [];
    for (const m of group.children.slice()) {
      if (!m.isMesh || m.userData.wave !== undefined) continue;
      m.updateMatrix();
      if (!byMat.has(m.material)) byMat.set(m.material, []);
      byMat.get(m.material).push(m);
    }
    for (const [mat, list] of byMat) {
      if (list.length < 2) continue;
      const geo = H9.merge(list.map((m) => m.geometry.clone().applyMatrix4(m.matrix)));
      made.push(geo);
      list.forEach((m) => group.remove(m));
      group.add(new T.Mesh(geo, mat));
    }
    return made;
  };

  // Vlastní obal společného tvaru pro jeden InstancedMesh: data v paměti zůstanou stejná (sdílená),
  // ale three.js si nastavení atributů (VAO) pamatuje podle tvaru. Když dva InstancedMeshe sdílí
  // tvar i program, přenastavuje ho při každém kreslení, a to na Intel HD stojí čas každý snímek.
  H9.shareGeo = function (T, geo) {
    const own = new T.BufferGeometry();
    own.setIndex(geo.index);
    for (const k in geo.attributes) own.setAttribute(k, geo.attributes[k]);
    return own;
  };
  // Uvolní jen obal. Společná data tvaru musí zůstat, používají je další díly.
  H9.unshareGeo = function (own) {
    own.index = null;
    own.attributes = {};
    own.dispose();
  };

  H9.buildWorld = function (T, scene) {
    const d = H9.data, { wx, wz } = d;
    const time = { value: 0 };
    const rnd = (() => { let s = 90210; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; })();

    // Povrchy z textures.js: wall = obrázek pro stěny a podlahy, wear = odřeniny a rez pro ostatní díly
    const wallTex = H9.textures.station(T), wearTex = H9.textures.wear(T);

    const M = {
      panel: new T.MeshLambertMaterial({ map: wallTex }),
      floor: new T.MeshLambertMaterial({ map: wallTex }),
      metal: new T.MeshStandardMaterial({ roughness: 0.32, metalness: 0.8, envMapIntensity: 0.6 }),
      matte: new T.MeshLambertMaterial(),
      glow: new T.MeshBasicMaterial(),    // při výpadku proudu zhasne
      alive: new T.MeshBasicMaterial(),   // svítí pořád (nouzová světla, život)
      glass: new T.MeshBasicMaterial({ transparent: true, opacity: 0.12, depthWrite: false }),
      pane: new T.MeshBasicMaterial({ transparent: true, opacity: 0.12, depthWrite: false }),   // rovná skla (okna, zábradlí)
      paint: new T.MeshStandardMaterial({ roughness: 0.42, metalness: 0.25, envMapIntensity: 0.7 }),   // lakovaný plech
      mirror: new T.MeshStandardMaterial({ roughness: 0.05, metalness: 1, envMapIntensity: 1.5 }),     // zrcadlo v šatníku
      screen: new T.MeshBasicMaterial(),  // obrazovky na stěnách: obraz kreslí program podle druhu (viz SCREENS)
      plant: H9.shapes.leafMaterial(T, time),
      coral: H9.shapes.coralMaterial(T),
    };
    // Objem svítících a skleněných věcí. Koule, válce a prstence jsou uprostřed jasné a ke kraji tmavnou (sklo naopak
    // na kraji houstne a dostane odlesk). Rovné plochy se poznají podle toho, že se jejich směr nemění, a zůstanou, jak byly.
    const volume = (mat, body) => {
      mat.onBeforeCompile = (s) => {
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGn; varying vec3 vGp;')
          .replace('#include <project_vertex>', `#include <project_vertex>
            vec3 gn = normal;
            #ifdef USE_INSTANCING
              mat3 im = mat3(instanceMatrix);
              gn = im * (gn / vec3(dot(im[0], im[0]), dot(im[1], im[1]), dot(im[2], im[2])));
            #endif
            vGn = normalize(normalMatrix * gn); vGp = -mvPosition.xyz;`);
        s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vGn; varying vec3 vGp;')
          .replace('#include <opaque_fragment>', `
            float bend = fwidth(vGn.x) + fwidth(vGn.y) + fwidth(vGn.z);
            vec3 gN = normalize(vGn), gV = normalize(vGp);
            if (dot(gN, gV) < 0.) gN = -gN;
            float facing = dot(gN, gV);
            if (bend > 1e-4) { ${body} }
            #include <opaque_fragment>`);
      };
    };
    const LIT = `outgoingLight *= mix(.42, 1.08, smoothstep(0., .85, facing));
      float top = max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b));
      outgoingLight = mix(outgoingLight, vec3(top), pow(facing, 7.) * .4);`;
    volume(M.glow, LIT);
    volume(M.alive, LIT);
    volume(M.glass, `float rim = pow(1. - facing, 2.2);
      float spark = pow(max(0., dot(reflect(-gV, gN), normalize(vec3(-.45, .7, .55)))), 38.);
      diffuseColor.a *= mix(.6, 3.4, rim);
      outgoingLight = mix(outgoingLight, vec3(1.), spark);
      diffuseColor.a = max(diffuseColor.a, spark * .7);`);
    // Okna a zábradlí: zpříma čirá, zešikma se lesknou. Dřív ležel přes všechno za sklem světlý závoj.
    // Průhlednost se počítá jen v rozích skla, protože skla se na obrazovce hodně překrývají.
    M.pane.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vPane;')
        .replace('#include <project_vertex>', `#include <project_vertex>
          vec3 pn = normal;
          #ifdef USE_INSTANCING
            pn = mat3(instanceMatrix) * pn;
          #endif
          float side = 1. - abs(dot(normalize(normalMatrix * pn), normalize(mvPosition.xyz)));
          vPane = mix(.3, 1.5, side * side * side);`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vPane;')
        .replace('#include <opaque_fragment>', 'diffuseColor.a *= vPane;\n#include <opaque_fragment>');
    };
    // Obrazovky na stěnách. Druh je v aAo.x: 0 sloupce, 1 vlny, 2 sonar, 3 zápis, 4 profil dna. Obraz se hýbe a počítá se
    // přímo na ploše, takže jedna obrazovka = jeden díl. Nic na nich nesmí vypadat jako poloha hráče ani jako čitelný údaj.
    const SCREENS = { bars: 0, waves: 1, sonar: 2, log: 3, floor: 4 };
    M.screen.onBeforeCompile = (s) => {
      s.uniforms.uT = time;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aAo; varying vec4 vS; varying vec2 vU;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvS = aAo; vU = uv;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
          varying vec4 vS; varying vec2 vU; uniform float uT;
          float hash1(float n) { return fract(sin(n * 91.7) * 437.5); }`)
        .replace('#include <opaque_fragment>', `
          vec2 u = vU; float t = uT + vS.y * 7., lit = 0., soft = max(fwidth(u.y) * 1.5, .004), aspect = vS.z;
          if (vS.x < .5) {                                                     // sloupce, které se pomalu mění
            float n = 9., i = floor(u.x * n), f = fract(u.x * n);
            float top = .12 + .55 * (.5 + .5 * sin(t * (.25 + hash1(i) * .5) + i * 2.1 + vS.y)) * (.5 + hash1(i + 3.) * .5);
            lit = step(.16, f) * step(f, .84) * step(.1, u.y) * step(u.y, .1 + top) * (.45 + .55 * u.y / (.1 + top));
          } else if (vS.x < 1.5) {                                             // dvě vlny přes sebe
            float a = .47 + .2 * sin(u.x * 13. - t * 1.6) * (.6 + .4 * sin(u.x * 3. + t * .3)), b = .47 + .12 * sin(u.x * 23. - t * 2.3);
            lit = smoothstep(soft * 3., soft, abs(u.y - a)) + .45 * smoothstep(soft * 2.5, soft, abs(u.y - b));
          } else if (vS.x < 2.5) {                                             // kruhy a otáčející se paprsek
            vec2 p = (u - vec2(.5, .46)) * vec2(aspect, 1.); float r = length(p) * 2.3;
            float rings = smoothstep(soft * 6., soft * 2., abs(fract(r * 3.) - .5) / 3. * 2.) * .5;
            float turn = fract((atan(p.y, p.x) + t * 1.1) / 6.2832);
            lit = step(r, 1.) * (rings + pow(turn, 9.) * .75);
          } else if (vS.x < 3.5) {                                             // zápis: řádky z čárek jedou nahoru
            float row = u.y * 8. - floor(t * .5) , i = floor(row), f = fract(row);
            float len = .25 + hash1(i) * .6, word = step(.14, fract(u.x * 9. + hash1(i + 7.) * 4.));
            lit = step(.38, f) * step(f, .62) * step(.07, u.x) * step(u.x, len) * word * (.4 + .5 * hash1(i + 2.)) * step(.08, u.y);
          } else {                                                             // profil mořského dna, který se posouvá
            float x = u.x * 3. + t * .12, h = .3 + .1 * sin(x * 2.1) + .06 * sin(x * 5.3 + 1.) + .025 * sin(x * 13.);
            lit = smoothstep(soft * 2.5, soft, abs(u.y - h)) + step(u.y, h) * (.16 + .1 * step(.8, fract((u.x + u.y * .6) * 14.)));
          }
          lit *= step(u.y, .82);
          lit += step(.87, u.y) * step(u.y, .92) * step(.06, u.x) * step(u.x, .94) * .8;                        // proužek nahoře
          float edge = smoothstep(0., .1, u.x) * smoothstep(1., .9, u.x) * smoothstep(0., .12, u.y) * smoothstep(1., .88, u.y);
          vec3 tone = outgoingLight;
          outgoingLight = tone * (.1 + .12 * edge) + mix(tone, vec3(max(tone.r, max(tone.g, tone.b))), .55) * lit * (.9 + .1 * sin(u.y * 260.));
          #include <opaque_fragment>`);
    };
    // Tmavé kouty: podlaha, strop a stěny se u hran plynule ztmaví, jako by se tam světlo nedostalo.
    // Údaje má každý díl v aAo (viz add): podlaha = u kterých čtyř stran stojí zeď,
    // stěna = [výška nad podlahou, kolik chybí do stropu, -1, výška dílu].
    // aTile = [která ze čtyř dlaždic (+4 = zrcadlově), 0 stěna / 1 strop / 2 podlaha]. Na stěně výška
    // v obrázku odpovídá výšce v místnosti, takže parapet má spodek stěny a překlad nad dveřmi vršek.
    const AT_WORLD = `
      #ifdef USE_INSTANCING
        vW = (instanceMatrix * vec4(position, 1.)).xyz; vN = mat3(instanceMatrix) * normal;
      #else
        vW = position; vN = normal;
      #endif`;
    // Vzor se promítá podle toho, kam plocha míří, jinak by se na stěnách šikmo rozmazal
    const WEAR_UV = `vec3 an = abs(vN);
          vec2 wp = an.y > max(an.x, an.z) ? vW.xz : (an.x > an.z ? vW.zy : vW.xy);`;
    const surface = (s) => {
      s.uniforms.uWear = { value: wearTex };
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aAo; attribute vec2 aTile; varying vec4 vAo; varying vec3 vLp; varying vec3 vW; varying vec3 vN;')
        .replace('#include <uv_vertex>', `#include <uv_vertex>
          vec2 q = uv;
          if (aAo.z < -.5) q.y = (aAo.x + (position.y + .5) * aAo.w) / (aAo.x + aAo.y + aAo.w);
          if (aTile.x > 3.5) q.x = 1. - q.x;
          q = .004 + q * .992;
          vMapUv = vec2((mod(aTile.x, 4.) + q.x) * .25, aTile.y < .5 ? .5 + q.y * .5 : (aTile.y < 1.5 ? .25 : 0.) + q.y * .25);`)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAo = aAo; vLp = position;' + AT_WORLD);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vAo; varying vec3 vLp; varying vec3 vW; varying vec3 vN; uniform sampler2D uWear;')
        // Mokrý odlesk při pohledu podél plechu. Násobí světlo, takže ve tmě nesvítí.
        .replace('#include <opaque_fragment>', `float sheen = 1. - abs(dot(normal, normalize(vViewPosition)));
          outgoingLight *= 1. + sheen * sheen * sheen * 1.1 * (.35 + patina.r);
          #include <opaque_fragment>`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          ${WEAR_UV}
          vec3 patina = texture2D(uWear, wp * .085).rgb;               // velké skvrny přes víc dlaždic, ať se vzor neopakuje
          diffuseColor.rgb *= 1.05 + patina.r * .7;
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.15, .72, .5), patina.g * .6);
          vec4 ao;
          if (vAo.z < -.5) {
            ao = vec4(vAo.x + (vLp.y + .5) * vAo.w, vAo.y + (.5 - vLp.y) * vAo.w, 9., 9.);
            ao = clamp(1. - ao / vec4(1.1, 1.5, 1., 1.), 0., 1.);
          } else ao = vAo * clamp(1. - vec4(.5 + vLp.x, .5 - vLp.x, .5 + vLp.z, .5 - vLp.z) * 1.7, 0., 1.);
          ao = 1. - ao * ao * .62;
          diffuseColor.rgb *= ao.x * ao.y * ao.z * ao.w;`);
    };
    M.panel.onBeforeCompile = M.floor.onBeforeCompile = surface;
    // Trubky, rámy, pulty a skříně: skvrny, škrábance a rez. rust = jak moc rezaví.
    // Nejde o další obrázek na každý díl, jen o společný vzor podle místa ve světě.
    const worn = (mat, rust) => {
      mat.onBeforeCompile = (s) => {
        s.uniforms.uWear = { value: wearTex };
        s.uniforms.uRust = { value: rust };
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; varying vec3 vN;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>' + AT_WORLD);
        s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; varying vec3 vN; uniform sampler2D uWear; uniform float uRust;')
          .replace('#include <color_fragment>', `#include <color_fragment>
            ${WEAR_UV}
            vec3 worn = texture2D(uWear, wp * .42).rgb;
            float rust = worn.g * uRust;
            diffuseColor.rgb *= .68 + worn.r * .6;
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.19, .075, .03), rust);
            diffuseColor.rgb += worn.b * .07 * (1. - rust);`)
          .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + (.6 - worn.r) * .45 + rust * .5, .08, 1.);')
          .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= 1. - rust * .85;');
      };
    };
    worn(M.metal, 0.75);
    worn(M.paint, 0.4);
    worn(M.matte, 0.06);
    // Profil otáčený kolem osy (soustruh): body [poloměr, výška]
    const lathe = (pts, seg = 20) => new T.LatheGeometry(pts.map(([r, y]) => new T.Vector2(r, y)), seg);
    // Trup ponorky: tupá příď (+x), dlouhá zúžená záď (-x), délka 1, průměr 1
    const hullR = (t) => 0.5 * Math.pow(Math.max(0, Math.sin(Math.PI * Math.pow(t, 1.6))), 0.55);
    const hullGeo = lathe(Array.from({ length: 25 }, (_, i) => [Math.max(0.002, hullR(i / 24)), i / 24 - 0.5]), 28).rotateZ(-Math.PI / 2);
    const cushion = () => {
      const g = new T.SphereGeometry(0.5, 24, 16), p = g.attributes.position, sq = (v) => Math.sign(v) * Math.pow(Math.abs(v * 2), 0.42) / 2;
      for (let i = 0; i < p.count; i++) p.setXYZ(i, sq(p.getX(i)), sq(p.getY(i)), sq(p.getZ(i)));
      g.computeVertexNormals();
      return g;
    };
    const G = {
      box: new T.BoxGeometry(1, 1, 1),
      // cyl, ball, ring: malé kusy jednoduché (jsou jich stovky), od velikosti BIG hladké (…Big)
      cyl: new T.CylinderGeometry(0.5, 0.5, 1, 14),
      cylBig: new T.CylinderGeometry(0.5, 0.5, 1, 44),
      cone: new T.ConeGeometry(0.5, 1, 28),
      ball: new T.SphereGeometry(0.5, 12, 8),
      ballBig: new T.SphereGeometry(0.5, 28, 18),
      ring: new T.TorusGeometry(0.5, 0.06, 4, 14),
      ringBig: new T.TorusGeometry(0.5, 0.06, 6, 56),
      rock: H9.shapes.rock(T),
      pill: new T.CapsuleGeometry(0.5, 1, 6, 16).scale(1, 0.5, 1),                  // zaoblený válec, výška 1
      hull: hullGeo,
      leaf: H9.shapes.leaf(T),
      coral0: H9.shapes.coral(T, 0),
      coral1: H9.shapes.coral(T, 1),
      coral0far: H9.shapes.coral(T, 0, true),
      coral1far: H9.shapes.coral(T, 1, true),
      pot: lathe([[0.001, -0.5], [0.3, -0.5], [0.34, -0.44], [0.46, 0.34], [0.5, 0.38], [0.5, 0.5], [0.44, 0.5]]),
      dome: new T.SphereGeometry(0.5, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2),
      soft: cushion(),                                                            // polštář, matrace, rukáv: krabice s kulatými hranami
      // Tlaková láhev: patka, plášť, zaoblené rameno, hrdlo a kolečko ventilu
      bottle: lathe([[0.001, -0.5], [0.36, -0.5], [0.4, -0.47], [0.4, -0.45], [0.46, -0.43], [0.46, 0.2], [0.44, 0.27], [0.36, 0.33], [0.2, 0.37], [0.14, 0.38], [0.14, 0.42], [0.2, 0.425], [0.2, 0.44], [0.09, 0.445], [0.09, 0.465], [0.3, 0.468], [0.32, 0.483], [0.3, 0.498], [0.001, 0.5]], 22),
      // Potápěčský zvon: dole rozšířený okraj, nýtovaný pás, klenutý vršek s přírubou
      bell: lathe([[0.36, -0.44], [0.44, -0.5], [0.5, -0.5], [0.5, -0.45], [0.455, -0.42], [0.45, -0.2], [0.475, -0.19], [0.475, -0.13], [0.445, -0.12], [0.43, 0.06], [0.45, 0.07], [0.45, 0.12], [0.41, 0.13], [0.36, 0.26], [0.27, 0.36], [0.15, 0.41], [0.15, 0.44], [0.2, 0.445], [0.2, 0.475], [0.09, 0.48], [0.09, 0.5], [0.001, 0.5]], 36),
    };
    // Stanice a přípravna se nikdy nekreslí najednou, moře je vidět pořád.
    // Ve stanici je buď výchozí Hlubina 9 (base), nebo vlastní mapa z editoru (custom).
    const groups = { station: new T.Group(), lobby: new T.Group(), sea: new T.Group(), base: new T.Group(), custom: new T.Group() };
    scene.add(groups.station, groups.lobby, groups.sea);
    groups.station.add(groups.base, groups.custom);
    let zone = 'station';
    // Všechny díly se sbírají a nakonec vykreslí jako InstancedMesh.
    let parts = new Map();
    const tmp = new T.Object3D();
    const BIG = { cyl: 0.5, ball: 0.5, ring: 0.6 };
    function add(geo, mat, x, y, z, sx, sy, sz, color = 0xffffff, rx = 0, ry = 0, rz = 0, boost = 1, ao = null) {
      if (mat === 'glass' && geo === 'box') mat = 'pane';
      if (BIG[geo] && Math.max(sx, geo === 'ring' ? sy : sz) >= BIG[geo]) geo += 'Big';
      const k = zone + '|' + geo + '|' + mat;
      if (!parts.has(k)) parts.set(k, []);
      tmp.position.set(x, y, z); tmp.rotation.set(rx, ry, rz, 'YXZ'); tmp.scale.set(sx, sy, sz);   // nejdřív otočit, pak naklonit
      tmp.updateMatrix();
      parts.get(k).push({ m: tmp.matrix.clone(), c: new T.Color(color).multiplyScalar(boost), ao });
    }
    const tint = (hex, k) => new T.Color(0xb9c9d4).lerp(new T.Color(hex), k).getHex();
    // Korál: druh a otočení náhodně, size = výška
    const reef = (x, y, z, size, color) => add('coral' + (rnd() > 0.55 ? 1 : 0) + (zone === 'sea' ? 'far' : ''), 'coral', x, y, z, size * (0.8 + rnd() * 0.5), size, size * (0.8 + rnd() * 0.5), color, (rnd() - 0.5) * 0.3, rnd() * 6, (rnd() - 0.5) * 0.3);
    const lamps = [], WARM = new T.Color(0xffd2a0);          // teplá barva žárovek

    // Stavba z mapy (podlahy, stěny, světla, pulty, průlezy…) je ve funkcích, aby šla zopakovat
    // pro vlastní mapu. custom = true: díly jdou do zóny 'custom' a přípravna se nestaví znovu.
    const SZ = (custom) => (custom ? 'custom' : 'station');
    function buildShell(custom) {
    // Kde stojí zeď (kvůli tmavým koutům): patro a střed hrany
    const at = (L, x, z) => L + ',' + x.toFixed(1) + ',' + z.toFixed(1);
    const walls = new Set(d.edges.filter((e) => e.kind === 'wall' || e.kind === 'window').map((e) => at(e.L, (e.x0 + e.x1) / 2, (e.z0 + e.z1) / 2)));
    // ---------- podlahy a stropy ----------
    for (const a of d.AREAS) {
      if (a.type === 'hole' || (custom && a.level === 2)) continue;
      zone = a.level === 2 ? 'lobby' : SZ(custom);
      for (let z = a.z0; z < a.z1; z++) for (let x = a.x0; x < a.x1; x++) {
        // Nad šachtou podlaha není (díry leží uvnitř obdélníku Můstku)
        // Díry a vyříznuté rohy (data.js CUTS) nemají podlahu ani strop
        if (a.level >= 0 && d.cell(a.level, x, z) !== a.id) continue;
        if (a.level === -1 && d.cell(0, x, z) !== a.id) continue;
        const X = wx(x + 0.5), Z = wz(z + 0.5);
        if (a.type === 'ramp') {
          const r = d.ramp(a.id), ns = r.up === 'n' || r.up === 's';
          const slope = Math.atan2(d.LEVEL_H, (ns ? r.z1 - r.z0 : r.x1 - r.x0) * d.CELL);
          const rx = ns ? (r.up === 's' ? -slope : slope) : 0, rz = ns ? 0 : (r.up === 'e' ? slope : -slope);
          const y = d.heightAt(0, X, Z), long = 2 / Math.cos(slope) + 0.02;
          add('box', 'floor', X, y - 0.16, Z, ns ? 2 : long, 0.3, ns ? long : 2, 0xa9c3d1, rx, 0, rz);
          add('box', 'glow', X, y + 0.01, Z, ns ? 1.9 : 0.07, 0.03, ns ? 0.07 : 1.9, a.color, rx, 0, rz, 1.1);
          add('box', 'panel', X, 9.88, Z, 2, 0.16, 2, 0x6f8592);
          continue;
        }
        const base = d.baseY(a.level);
        const dark = [[-1, 0], [1, 0], [0, -1], [0, 1]].map(([i, j]) => (walls.has(at(a.level, X + i, Z + j)) ? 1 : 0));
        if (a.type !== 'lift') {
          const checker = (x + z) % 2 ? 0.10 : 0.2;
          add('box', 'floor', X, base - 0.15, Z, 2, 0.3, 2, tint(a.color, checker), 0, 0, 0, 1, dark);
        }
        if (a.type === 'lift' && a.level === 0) continue;
        const top = [4, 9.8, 7.4][a.level];
        const clear = !custom && (a.level === 2 || a.id === 'bridge' || a.id === 'green' || (a.level === 0 && d.inPool(x, z)));
        if (clear || (custom && a.level === 1 && a.type === 'room')) {   // prosklený strop (u vlastních map nad horními místnostmi)
          add('box', 'glass', X, top, Z, 2, 0.06, 2, 0x9fe8ff);
          add('box', 'metal', X, top, Z - 1, 2, 0.12, 0.08, 0x55707f);
          add('box', 'metal', X - 1, top, Z, 0.08, 0.12, 2, 0x55707f);
        } else add('box', 'panel', X, top + 0.08, Z, 2, 0.16, 2, 0x71858f, 0, 0, 0, 1, dark);
      }
    }
    zone = SZ(custom);
    if (!custom) for (let z = 11; z < 17; z++) for (let x = 12; x < 18; x++) {
      if (d.cell(1, x, z) !== 'hole') continue;
      add('box', 'glass', wx(x + 0.5), 9.8, wz(z + 0.5), 2, 0.06, 2, 0x9fe8ff);
      add('box', 'metal', wx(x + 0.5), 9.8, wz(z), 2, 0.12, 0.08, 0x55707f);
    }

    // ---------- stěny, okna, zábradlí, průchody ----------
    for (const e of d.edges) {
      if (custom && e.L === 2) continue;
      zone = e.L === 2 ? 'lobby' : SZ(custom);
      const X = (e.x0 + e.x1) / 2, Z = (e.z0 + e.z1) / 2, ry = e.vertical ? Math.PI / 2 : 0;
      const info = d.byId[e.id] || d.byId.bridge || { color: 0x8ab8ff };
      const color = info.color || 0x8ab8ff;
      const ramp = d.isRamp(e.a) || d.isRamp(e.b);
      const base = d.baseY(e.L), h = e.L === 0 ? (ramp ? 6 : 4) : e.L === 2 ? 4.4 : 3.8;
      const wall = tint(color, 0.2);
      const part = (mat, y, sy, sx = 2, sz = 0.2, c = wall, boost = 1) =>
        add('box', mat, X, base + y, Z, sx, sy, sz, c, 0, ry, 0, boost, [y - sy / 2, h - y - sy / 2, -1, sy]);
      if (e.kind === 'wall') {
        part('panel', h / 2, h);
        part('metal', 0.12, 0.24, 2, 0.28, 0x3c4d58);
        part('glow', 0.29, 0.05, 2, 0.25, color, 1.5);
        part('metal', h - 0.12, 0.24, 2, 0.3, 0x3c4d58);
      } else if (e.kind === 'window') {
        part('panel', 0.45, 0.9);
        part('panel', h - 0.3, 0.6);
        part('glass', (h + 0.3) / 2, h - 1.5, 2, 0.06, 0x9fe8ff);
        part('metal', 0.92, 0.12, 2, 0.34, 0x536875);
        part('metal', h - 0.62, 0.12, 2, 0.34, 0x536875);
        part('glow', 0.29, 0.05, 2, 0.25, color, 1.5);
        add('box', 'metal', e.x0, base + h / 2, e.z0, 0.16, h, 0.3, 0x536875, 0, ry);
      } else if (e.kind === 'glass') {
        part('glass', h / 2, h, 2, 0.06, 0x9fe8ff);
        part('metal', 0.08, 0.16, 2, 0.24, 0x3c5563);
        part('glow', 0.2, 0.04, 2, 0.14, color, 1.8);
        add('box', 'metal', e.x0, base + h / 2, e.z0, 0.1, h, 0.1, 0x5f7f90);
      } else if (e.kind === 'rail') {
        part('glass', 0.5, 0.9, 2, 0.05, 0x9fe8ff);
        // Šachta na výchozím Můstku: modrošedé madlo a u cesty se zvonem dvě objímky (znak Můstku, viz bridgeTrim)
        const shaft = !custom && e.L === 1 && [e.a, e.b].includes('bridge') && [e.a, e.b].includes('hole');
        part('metal', 1.02, 0.07, 2, 0.1, shaft ? 0x7186a2 : 0xa2b1ba);   // tmavší madlo, ať zblízka neoslňuje
        if (shaft && e.vertical && Math.abs(Z - wz(14)) < 4) {
          for (const k of [-0.08, 0.08]) add('box', 'metal', X, base + 1.02, Z + k, 0.08, 0.11, 0.15, 0x8ab8ff, 0, ry);
        }
        part('glow', 0.04, 0.05, 2, 0.1, 0x35e0ff, 2);
        add('box', 'metal', e.x0, base + 0.5, e.z0, 0.09, 1.05, 0.09, 0x9fb4c0);
      } else {
        const liftDoor = /^lift/.test(e.a || '') || /^lift/.test(e.b || '');
        const low = liftDoor ? 2.6 : 3.05;
        part('panel', (h + low) / 2, h - low, 2, 0.24);
        part('glow', low - 0.02, 0.05, 2, 0.28, color, 2);
      }
    }

    // ---------- světla místností ----------
    for (const a of d.AREAS) {
      if (a.type === 'hole' || a.type === 'lift' || (custom && a.level === 2)) continue;
      zone = a.level === 2 ? 'lobby' : SZ(custom);
      const step = a.type === 'room' ? 3 : 4;
      const nx = Math.max(1, Math.floor((a.x1 - a.x0) / step)), nz = Math.max(1, Math.floor((a.z1 - a.z0) / step));
      for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
        const X = wx(a.x0 + (a.x1 - a.x0) * (i + 0.5) / nx), Z = wz(a.z0 + (a.z1 - a.z0) * (j + 0.5) / nz);
        const y = [3.9, 9.7, 7.3][Math.max(0, a.level)] + (a.type === 'ramp' ? 5.8 : 0);
        if (custom && a.level >= 0 && d.areaAt(a.level, X, Z) !== a.id) continue;   // místnost nemusí být obdélník
        add('cyl', 'metal', X, y, Z, 1.0, 0.14, 1.0, 0x4a5f6c);
        add('cyl', 'glow', X, y - 0.08, Z, 0.78, 0.06, 0.78, new T.Color(tint(a.color, 0.4)).lerp(WARM, 0.6).getHex(), 0, 0, 0, 1.35);
        lamps.push({ zone, x: X, y: y - 0.6, z: Z, color: new T.Color(tint(a.color, 0.4)).lerp(WARM, 0.6) });
      }
      if (a.type !== 'ramp' && a.level !== 2 && (!custom || d.cell(a.level, a.x0, a.z0) === a.id)) {
        add('ball', 'alive', wx(a.x0 + 0.25), a.level * 6 + 2.9, wz(a.z0 + 0.25), 0.16, 0.16, 0.16, 0xff4a3d, 0, 0, 0, 1.2);
      }
    }
    }
    buildShell(false);

    // ---------- zařízení místností ----------
    zone = 'station';
    const P = (cx, cz) => [wx(cx), wz(cz)];
    // Pult u každého úkolu a opravy. Každý vypadá jinak podle toho, co se na něm dělá.
    // R(tvar, materiál, bok, výška, dopředu (k robotovi), velikost..., barva, náklon, otočení v rovině, jas)
    const PI = Math.PI;
    const GREENS = [0x2fbf71, 0x4fd98a, 0x1d8f5f, 0x7de8a8];
    // Rostlina z listů rozložených do růžice. glow = svítící plody.
    function plant(X, Y, Z, size, cols = GREENS, n = 9, glow = false) {
      for (let k = 0; k < n; k++) {
        const len = size * (0.6 + rnd() * 0.5);
        // každý list má trochu jinou zelenou, šířku a sklon
        const green = new T.Color(cols[k % cols.length]).offsetHSL((rnd() - 0.5) * 0.07, -0.2 - rnd() * 0.15, (rnd() - 0.6) * 0.14).getHex();
        add('leaf', 'plant', X, Y, Z, size * (0.24 + rnd() * 0.14), len, len, green, 0.1 + rnd() * 1.0, k * 2.4 + rnd() * 1.6, (rnd() - 0.5) * 0.3);
      }
      if (glow) for (let k = 0; k < 3; k++) {
        add('ball', 'alive', X + (rnd() - 0.5) * size * 0.7, Y + size * (0.35 + rnd() * 0.35), Z + (rnd() - 0.5) * size * 0.7, 0.07, 0.07, 0.07, 0x9dffc4, 0, 0, 0, 1.6);
      }
    }
    // Rostlina v keramickém květináči (L = patro, cx/cz = buňky)
    function potted(L, cx, cz, size = 1, cols = GREENS) {
      const [X, Z] = P(cx, cz), y = d.baseY(L);
      add('pot', 'paint', X, y + 0.35 * size, Z, 0.7 * size, 0.7 * size, 0.7 * size, 0xe9e1d0);
      add('ring', 'metal', X, y + 0.55 * size, Z, 0.68 * size, 0.68 * size, 0.5, 0x2ee6d6, PI / 2);
      add('cyl', 'matte', X, y + 0.66 * size, Z, 0.62 * size, 0.04, 0.62 * size, 0x4a3320);
      plant(X, y + 0.66 * size, Z, 1.3 * size, cols, 12);
    }
    const CONSOLES = {
      algae(R, c) {                                          // stěna s hydroponickými žlaby a sazenicemi
        R('box', 'paint', 0, 1.3, -1.05, 2.5, 2.6, 0.06, 0x2b4a40);
        for (const s of [-1, 1]) R('box', 'metal', s * 1.2, 1.3, -0.75, 0.1, 2.6, 0.12, 0x9fb4c0);
        R('box', 'metal', 0, 2.62, -0.75, 2.5, 0.08, 0.14, 0x9fb4c0);
        R('cyl', 'metal', -1.32, 1.3, -0.95, 0.09, 2.6, 0.09, 0x3d74b8);
        for (let k = 0; k < 3; k++) {
          const up = 0.55 + k * 0.72;
          R('pill', 'glass', 0, up, -0.6, 0.38, 2.3, 0.38, 0xaaffcc, 0, PI / 2);
          R('pill', 'paint', 0, up - 0.07, -0.6, 0.3, 2.2, 0.22, 0x2f6e55, 0, PI / 2);
          R('box', 'metal', 0, up + 0.5, -0.65, 2.2, 0.05, 0.16, 0x2b3a44);
          R('box', 'glow', 0, up + 0.47, -0.65, 2.0, 0.02, 0.1, 0xff7ad9, 0, 0, 1.8);
          for (let i = 0; i < 5; i++) {
            const [X, Y, Z] = R.at(-0.85 + i * 0.42, up + 0.1, -0.6);
            plant(X, Y, Z, 0.28 + rnd() * 0.12, GREENS, 6, i === 2);
          }
        }
        R('box', 'paint', 0.75, 0.25, 0.15, 0.6, 0.5, 0.4, 0x5a3d22);   // bedýnka se semínky
        R('box', 'matte', 0.75, 0.51, 0.15, 0.5, 0.03, 0.3, 0x3a2615);
      },
      sonar(R, c) {                                          // kulatý radar s rameny a body
        R.base(2.4, 0x2b4656, c);
        R.panel(2.4);
        R('cyl', 'glow', 0, 1.62, -0.31, 1.0, 0.02, 1.0, 0x0b4f66, PI / 2, 0, 1);
        for (const r of [1.0, 0.65, 0.3]) R('ring', 'glow', 0, 1.62, -0.29, r * 0.5, r * 0.5, 0.25, c, 0, 0, 1.5);
        R('box', 'glow', 0.14, 1.75, -0.28, 0.42, 0.03, 0.02, 0xbff4ff, 0, 0.9, 1.8);
        for (let i = 0; i < 4; i++) R('ball', 'alive', (rnd() - 0.5) * 0.6, 1.62 + (rnd() - 0.5) * 0.6, -0.27, 0.05, 0.05, 0.03, 0x8dffb0, 0, 0, 1.5);
        for (const s of [-1, 1]) R('box', 'glow', s * 0.88, 1.62, -0.31, 0.42, 0.8, 0.02, c, 0, 0, 0.5);
        for (let i = 0; i < 5; i++) R('cyl', 'metal', -0.6 + i * 0.3, 1.0, 0.25, 0.1, 0.06, 0.1, [0xff4a3d, 0xffc94d, 0x8dffb0][i % 3]);
      },
      pairs(R) {                                             // skříň se šuplíky polepenými nálepkami
        R('box', 'paint', 0, 1.2, -0.75, 2.4, 2.4, 0.7, 0x6b4f72);
        R('box', 'metal', 0, 2.44, -0.75, 2.5, 0.08, 0.78, 0x3c4d58);
        R('box', 'metal', 0, 0.04, -0.72, 2.46, 0.08, 0.74, 0x3c4d58);
        const STICK = [0xff7ad9, 0x5dffa0, 0x39d0ff, 0xffc94d, 0xb58cff, 0xff7a4d];
        for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
          const lat = -0.87 + i * 0.58, up = 0.4 + j * 0.56;
          R('box', 'paint', lat, up, -0.39, 0.52, 0.5, 0.04, (i + j) % 2 ? 0x8d6a96 : 0x9c79a6);
          R('box', 'metal', lat, up + 0.15, -0.36, 0.22, 0.04, 0.04, 0xd9e5ec);
          R('box', 'glow', lat + (rnd() - 0.5) * 0.1, up - 0.07, -0.365, 0.2, 0.2, 0.01, STICK[(i * 3 + j) % 6], 0, (rnd() - 0.5) * 0.5, 0.95);
        }
        R('box', 'glow', 0, 2.33, -0.39, 2.2, 0.04, 0.03, 0xff9ecb, 0, 0, 1.4);
      },
      memory(R, c) {                                         // rozebraný robot na podstavci se svítící hrudí
        R('cyl', 'metal', 0, 0.15, -0.35, 1.3, 0.3, 1.3, 0x3c4d58);
        R('ring', 'glow', 0, 0.31, -0.35, 1.25, 1.25, 0.4, c, PI / 2, 0, 1.4);
        R('cyl', 'metal', 0, 0.75, -0.35, 0.3, 0.9, 0.3, 0x9fb4c0);
        R('pill', 'paint', 0, 1.6, -0.35, 1.1, 1.05, 0.75, 0xffd84d);
        R('box', 'metal', 0, 1.58, 0.02, 0.76, 0.62, 0.04, 0x1e2830);
        for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
          R('cyl', 'glow', -0.22 + i * 0.22, 1.4 + j * 0.18, 0.05, 0.13, 0.04, 0.13, [0xff4a3d, 0x5dffa0, 0x39d0ff, 0xffc94d][(i + j * 3) % 4], PI / 2, 0, 1.2);
        }
        R('cyl', 'metal', 0, 2.17, -0.35, 0.22, 0.12, 0.22, 0x9fb4c0);
        R('ball', 'paint', 0, 2.42, -0.35, 0.62, 0.5, 0.56, 0xd9e5ec);
        R('ball', 'glow', 0, 2.44, -0.12, 0.46, 0.16, 0.16, 0x39d0ff, 0, 0, 1.3);
        R('cyl', 'metal', 0.18, 2.8, -0.35, 0.03, 0.35, 0.03, 0x9fb4c0);
        R('ball', 'alive', 0.18, 2.98, -0.35, 0.08, 0.08, 0.08, 0xff4a3d, 0, 0, 1.6);
        for (const s of [-1, 1]) {
          R('ball', 'metal', s * 0.6, 1.95, -0.35, 0.26, 0.26, 0.26, 0x9fb4c0);
          R('cyl', 'metal', s * 0.7, 1.5, -0.3, 0.12, 0.8, 0.12, 0x9fb4c0, 0.2, s * 0.15);
          R('ball', 'paint', s * 0.76, 1.06, -0.22, 0.2, 0.2, 0.2, 0xffd84d);
        }
        R('box', 'metal', 0, 2.1, -0.95, 2.2, 0.06, 0.28, 0x3c4d58);           // police na stěně s náhradními díly
        for (let i = 0; i < 5; i++) R(i % 2 ? 'cyl' : 'box', 'metal', -0.8 + i * 0.4, 2.22, -0.96, 0.18, 0.18, 0.18, [0xd9e5ec, 0xffd84d, 0x9fb4c0][i % 3]);
      },
      timing(R) {                                            // čerpadlo z potrubí s kolem a startovací pákou
        for (const s of [-1, 1]) {
          R('cyl', 'metal', s * 0.85, 2.0, -0.8, 0.36, 4.0, 0.36, 0x3d74b8);        // trubky vedou až do stropu
          for (const y of [0.35, 1.6, 3.2]) R('cyl', 'metal', s * 0.85, y, -0.8, 0.48, 0.1, 0.48, 0xc8d8e0);
        }
        R('cyl', 'metal', 0, 1.6, -0.8, 0.34, 1.7, 0.34, 0x3d74b8, 0, PI / 2);
        R('ball', 'paint', 0, 1.6, -0.72, 0.74, 0.74, 0.74, 0x5b93d6);
        R('cyl', 'metal', 0, 1.6, -0.42, 0.12, 0.3, 0.12, 0x9fb4c0, PI / 2);
        R('ring', 'metal', 0, 1.6, -0.28, 0.75, 0.75, 1.6, 0xff4a3d);
        for (let k = 0; k < 3; k++) R('box', 'metal', 0, 1.6, -0.28, 0.05, 0.72, 0.05, 0xff8f7a, 0, (k * PI) / 3);
        R.gauge(-0.85, 2.3, 0.42, -0.6);
        R('box', 'metal', 0.6, 0.45, 0.05, 0.4, 0.9, 0.35, 0x2d4766);               // stojan se startovací pákou
        R('box', 'metal', 0.6, 0.93, 0.05, 0.16, 0.06, 0.3, 0x1a1a1a);
        R('cyl', 'metal', 0.6, 1.22, 0.0, 0.05, 0.6, 0.05, 0xc8d8e0, -0.35);
        R('ball', 'metal', 0.6, 1.5, -0.1, 0.17, 0.17, 0.17, 0xff4a3d);
        for (const [k, col] of [[0, 0x8dffb0], [1, 0xff4a3d]]) R('ball', 'alive', -0.15 + k * 0.3, 2.25, -0.75, 0.12, 0.12, 0.12, col, 0, 0, 1.5);
      },
      match(R, c) {                                          // nádrž se vzorkem a skenovacím kruhem
        R('cyl', 'paint', 0, 0.2, -0.45, 1.3, 0.4, 1.3, 0x57486f);
        R('cyl', 'glow', 0, 0.42, -0.45, 1.0, 0.03, 1.0, c, 0, 0, 1.3);
        R('cyl', 'glass', 0, 1.35, -0.45, 1.1, 1.85, 1.1, 0xe8dcff);
        R('cyl', 'paint', 0, 2.3, -0.45, 1.3, 0.3, 1.3, 0x57486f);
        R('cyl', 'metal', 0, 2.8, -0.45, 0.15, 0.7, 0.15, 0x9fb4c0);
        R('ball', 'alive', 0, 1.45, -0.45, 0.36, 0.28, 0.36, 0xff8fb3, 0, 0, 1.1);
        R('coral0', 'coral', 0, 1.42, -0.45, 0.42, 0.5, 0.42, 0xff8fb3, PI);      // chapadla
        for (let k = 0; k < 6; k++) R('ball', 'glass', (rnd() - 0.5) * 0.6, 0.6 + rnd() * 1.4, -0.45 + (rnd() - 0.5) * 0.6, 0.08, 0.08, 0.08, 0xffffff);
        R('ring', 'glow', 0, 1.7, -0.45, 1.15, 1.15, 0.6, c, PI / 2, 0, 1.6);
        R('box', 'metal', 0.95, 0.9, -0.35, 0.08, 1.8, 0.08, 0x3c4d58);             // obrazovka na rameni
        R('box', 'metal', 0.95, 1.85, -0.15, 0.6, 0.42, 0.06, 0x1e2830, -0.2);
        R('box', 'glow', 0.95, 1.85, -0.11, 0.52, 0.34, 0.02, c, -0.2, 0, 0.5);
      },
      pressure(R, c) {                                       // vnitřní dveře přechodové komory ve stěně
        R('ring', 'metal', 0, 1.4, -1.0, 2.5, 2.5, 2.4, 0xd9e5ec);
        R('cyl', 'paint', 0, 1.4, -1.12, 2.25, 0.14, 2.25, 0xb5503f, PI / 2);
        R('ball', 'glass', 0, 1.85, -1.02, 0.6, 0.6, 0.12, 0xbdf3ff);
        R('ring', 'metal', 0, 1.85, -1.03, 0.66, 0.66, 1.2, 0xd2b370);
        R('ring', 'metal', 0, 1.05, -0.95, 0.75, 0.75, 1.6, 0xd2b370);
        for (let k = 0; k < 3; k++) R('box', 'metal', 0, 1.05, -0.95, 0.05, 0.72, 0.05, 0xd2b370, 0, (k * PI) / 3);
        R('cyl', 'metal', 0, 1.05, -1.0, 0.2, 0.2, 0.2, 0xd2b370, PI / 2);
        for (let i = 0; i < 7; i++) R('box', 'glow', -0.9 + i * 0.3, 0.02, -0.55, 0.14, 0.02, 0.5, i % 2 ? 0x1a1a1a : 0xffc94d, 0, 0, 0.9);
        for (const s of [-1, 1]) {
          R.gauge(s * 1.5, 2.0, 0.42, -1.12);
          R('ball', 'alive', s * 0.35, 2.85, -1.08, 0.16, 0.16, 0.1, s < 0 ? 0xff4a3d : 0x8dffb0, 0, 0, 1.6);
        }
      },
      lights(R) {                                            // jističová skříň s pákami
        R('box', 'metal', 0, 1.1, -0.1, 1.0, 2.2, 0.5, 0x4a5a3a);
        R('box', 'metal', 0, 1.15, 0.16, 0.86, 1.6, 0.03, 0x6a7a52);
        for (let i = 0; i < 3; i++) {
          R('box', 'metal', -0.28 + i * 0.28, 1.4, 0.19, 0.14, 0.4, 0.04, 0x1a1a1a);
          R('box', 'metal', -0.28 + i * 0.28, 1.48, 0.24, 0.07, 0.24, 0.07, 0xffd84d, 0.5);
        }
        for (let i = 0; i < 5; i++) R('box', 'glow', -0.36 + i * 0.18, 0.55, 0.18, 0.09, 0.3, 0.02, i % 2 ? 0x1a1a1a : 0xffd84d, 0, 0.6, 0.9);
        R('ball', 'alive', 0, 2.3, -0.1, 0.22, 0.22, 0.22, 0xff4a3d, 0, 0, 1.6);
      },
      flood(R) {                                             // trubka s velkým červeným kolem
        R('cyl', 'metal', 0, 1.2, -0.25, 0.4, 2.4, 0.4, 0x5b93d6);
        for (const y of [0.3, 2.1]) R('cyl', 'metal', 0, y, -0.25, 0.5, 0.12, 0.5, 0xc8d8e0);
        R('cyl', 'metal', 0, 1.3, -0.05, 0.12, 0.3, 0.12, 0x9fb4c0, PI / 2);
        R('ring', 'metal', 0, 1.3, 0.12, 0.8, 0.8, 1.8, 0xff4a3d);
        for (let k = 0; k < 3; k++) R('box', 'metal', 0, 1.3, 0.12, 0.05, 0.76, 0.05, 0xff8f7a, 0, (k * PI) / 3);
        R.gauge(0.45, 1.8, 0.35);
      },
      noise(R) {                                             // anténa s talířem a blikajícím světlem
        R('box', 'metal', 0, 0.5, 0, 1.0, 1.0, 0.8, 0x2b4656);
        R('box', 'glow', 0, 0.75, 0.41, 0.7, 0.3, 0.02, 0x39d0ff, 0, 0, 0.6);
        R('cyl', 'metal', 0, 1.3, -0.1, 0.08, 0.6, 0.08, 0x9fb4c0);
        R('ball', 'metal', 0, 1.85, -0.1, 1.0, 1.0, 0.35, 0xd9e5ec, -0.3);
        R('cyl', 'metal', 0, 1.95, 0.12, 0.04, 0.5, 0.04, 0x9fb4c0, 1.2);
        R('ball', 'alive', 0, 2.05, 0.3, 0.1, 0.1, 0.1, 0xff4a3d, 0, 0, 1.6);
      },
    };
    // Na výchozí stanici jsou šrouby, krmení a obvody přímo na předmětech (dílna, akvárium…).
    // Vlastní mapa ty předměty nemá, tak dostanou vlastní pult.
    const EXTRA = {
      bolts(R, c) {                                          // ponk se svěrákem a rozsypanými šrouby
        R('box', 'metal', 0, 0.85, -0.35, 2.4, 0.1, 1.1, 0xb08a3e);
        for (const s of [-1, 1]) R('box', 'metal', s * 1.05, 0.4, -0.35, 0.12, 0.8, 1.0, 0x4a5f6c);
        R('box', 'metal', -0.7, 1.05, -0.4, 0.4, 0.3, 0.3, 0x53636d);
        R('cyl', 'metal', -0.7, 1.05, -0.15, 0.06, 0.4, 0.06, 0xc8d8e0, PI / 2);
        for (let i = 0; i < 8; i++) R('cyl', 'metal', -0.2 + rnd() * 1.2, 0.93, -0.7 + rnd() * 0.7, 0.12, 0.07, 0.12, 0xffd84d);
        R('box', 'metal', 0, 1.8, -0.9, 2.2, 1.0, 0.06, 0x3a4650);
        R('box', 'glow', 0, 1.32, -0.86, 2.0, 0.04, 0.03, c, 0, 0, 1.3);
      },
      feed(R, c) {                                           // malá nádrž s rybkami a krmítkem
        R('box', 'metal', 0, 0.4, -0.45, 2.0, 0.8, 0.9, 0x2d6068);
        R('box', 'glass', 0, 1.35, -0.45, 1.9, 1.1, 0.8, 0x7ffcf0);
        R('box', 'glow', 0, 0.83, -0.45, 1.8, 0.04, 0.7, 0x2ee6d6, 0, 0, 0.8);
        for (let i = 0; i < 5; i++) { const h = 0.35 + rnd() * 0.35; R('coral' + i % 2, 'coral', -0.7 + i * 0.35, 0.85, -0.45 + (rnd() - 0.5) * 0.3, h, h, h, [0xff6f91, 0xffb45c, 0xb58cff][i % 3]); }
        R('cyl', 'metal', 0.6, 2.05, -0.45, 0.3, 0.3, 0.3, 0xffc94d);
        R('cone', 'metal', 0.6, 1.82, -0.45, 0.3, 0.2, 0.3, 0xffc94d, PI);
      },
      circuit(R, c) {                                        // rozvaděč s barevnými kabely
        R.base(2.0, 0x2b4656, c);
        R.panel(2.0);
        const COL = [0xff4a3d, 0x5dffa0, 0x39d0ff, 0xffc94d];
        for (let i = 0; i < 4; i++) {
          R('box', 'glow', -0.6 + i * 0.4, 1.62, -0.3, 0.06, 0.9, 0.02, COL[i], 0, 0, 1.3);
          R('ball', 'alive', -0.6 + i * 0.4, 2.15, -0.3, 0.1, 0.1, 0.06, COL[i], 0, 0, 1.5);
        }
      },
    };
    // Pulty u úkolů a oprav (podle aktuální mapy v data.js)
    function consoles(custom) {
    zone = SZ(custom);
    for (const s of d.STATIONS.concat(Object.values(d.FIXES))) {
      const make = CONSOLES[s.id] || (custom && EXTRA[s.id]);
      if (!make) continue;
      const ry = Math.atan2(s.x - s.px, s.z - s.pz), y0 = d.baseY(s.level), cs = Math.cos(ry), sn = Math.sin(ry);
      const fix = s.id in d.FIXES, c = fix ? 0xff6b5c : d.byId[s.area].color;
      const R = (geo, mat, lat, up, fw, sx, sy, sz, color, rx = 0, rz = 0, boost = 1) =>
        add(geo, mat, s.px + cs * lat + sn * fw, y0 + up, s.pz - sn * lat + cs * fw, sx, sy, sz, color, rx, ry, rz, boost);
      R.base = (w, body, col) => {                           // skříňka s deskou a svítící lištou dole
        R('box', 'metal', 0, 0.45, 0, w, 0.9, 0.9, body);
        R('box', 'metal', 0, 0.93, 0.05, w + 0.06, 0.06, 1.0, 0x8fa5b2);
        R('box', 'glow', 0, 0.1, 0.46, w - 0.1, 0.05, 0.02, col, 0, 0, 1.4);
      };
      R.panel = (w) => R('box', 'metal', 0, 1.62, -0.38, w, 1.2, 0.12, 0x1e2830);
      R.gauge = (lat, up, size, fw = -0.32) => {             // kulatý tlakoměr s ručičkou
        R('cyl', 'metal', lat, up, fw, size, 0.08, size, 0xc8d8e0, PI / 2);
        R('cyl', 'glow', lat, up, fw + 0.05, size * 0.85, 0.02, size * 0.85, 0xeaf6ff, PI / 2, 0, 0.6);
        R('box', 'metal', lat, up + size * 0.1, fw + 0.07, 0.03, size * 0.38, 0.02, 0xff4a3d, 0, 0.5 + rnd() * 0.8);
      };
      R.at = (lat, up, fw) => [s.px + cs * lat + sn * fw, y0 + up, s.pz - sn * lat + cs * fw];
      make(R, c);
      if (fix) R('box', 'glow', 0, 2.55, -0.2, 0.9, 0.12, 0.04, 0xff6b5c, 0, 0, 1.6);   // červená cedulka opravy
      // Svítící kruh na podlaze, kde se u pultu stojí
      add('ring', 'glow', s.x, y0 + 0.03, s.z, 0.9, 0.9, 0.3, c, PI / 2, 0, 0, 0.9);
    }
    // Zvon na poradu
    {
      const { x: X, z: Z } = d.BELL, b = d.baseY(d.BELL.level);
      add('cyl', 'metal', X, b + 0.5, Z, 0.5, 1.0, 0.5, 0x3f5664);
      add('cyl', 'metal', X, b + 1.03, Z, 0.9, 0.1, 0.9, 0xc8d8e0);
      add('ball', 'metal', X, b + 1.2, Z, 0.55, 0.55, 0.55, 0xffc94d);
      add('cyl', 'metal', X, b + 1.1, Z, 0.68, 0.12, 0.68, 0xffc94d);
      add('ring', 'glow', X, b + 0.04, Z, 2.2, 2.2, 0.5, 0xffc94d, Math.PI / 2, 0, 0, 1.4);
    }
    }
    consoles(false);
    // Skleník řas – záhony a závěsné lahve
    for (const cx of [2, 6]) {
      const [X, Z] = P(cx, 5);
      add('box', 'paint', X, 6.3, Z, 2.8, 0.6, 0.9, 0x3f6b5a);
      add('box', 'metal', X, 6.62, Z, 2.9, 0.06, 1.0, 0x8fa5b2);
      add('box', 'matte', X, 6.62, Z, 2.6, 0.04, 0.7, 0x4a3320);
      add('box', 'glow', X, 6.05, Z + 0.46, 2.6, 0.04, 0.02, 0x5dffa0, 0, 0, 0, 1.4);
      for (let i = 0; i < 7; i++) plant(X - 1.1 + i * 0.37 + (rnd() - 0.5) * 0.1, 6.64, Z + (rnd() - 0.5) * 0.3, 0.55 + rnd() * 0.45, GREENS, 8, i % 3 === 0);
    }
    {                                                        // vysoká trubice s chaluhami
      const [X, Z] = P(0.65, 2.7);
      add('cyl', 'metal', X, 6.12, Z, 0.95, 0.24, 0.95, 0x3c4d58);
      add('cyl', 'metal', X, 9.6, Z, 0.95, 0.24, 0.95, 0x3c4d58);
      add('cyl', 'glass', X, 7.85, Z, 0.85, 3.3, 0.85, 0xaaffcc);
      add('cyl', 'glow', X, 6.26, Z, 0.7, 0.03, 0.7, 0x5dffa0, 0, 0, 0, 1.5);
      for (let k = 0; k < 10; k++) add('leaf', 'plant', X + (rnd() - 0.5) * 0.25, 6.25, Z + (rnd() - 0.5) * 0.25, 0.16, 2.2 + rnd() * 1.0, 0.4, GREENS[k % 4], (rnd() - 0.5) * 0.25, rnd() * 6, (rnd() - 0.5) * 0.25);
      for (let k = 0; k < 8; k++) add('ball', 'glass', X + (rnd() - 0.5) * 0.5, 6.6 + rnd() * 2.6, Z + (rnd() - 0.5) * 0.5, 0.07, 0.07, 0.07, 0xffffff);
    }
    for (let i = 0; i < 5; i++) {
      const [X, Z] = P(1.2 + i * 1.4, 3.3);
      add('cyl', 'metal', X, 9.1, Z, 0.04, 1.4, 0.04, 0x9fb4c0);
      add('ball', 'glass', X, 8.55, Z, 0.75, 0.95, 0.75, 0xaaffcc);            // výš, ať neplavou před očima
      add('ball', 'alive', X, 8.45, Z, 0.32, 0.4, 0.32, 0x5dffa0, 0, 0, 0, 1.2);
    }
    // Sonar – kulatý stůl s hologramem
    {
      const [X, Z] = P(15, 3.4);
      add('cyl', 'metal', X, 6.4, Z, 2.2, 0.8, 2.2, 0x33505f);
      add('cyl', 'glow', X, 6.82, Z, 1.9, 0.05, 1.9, 0x1599cc, 0, 0, 0, 0.7);
    }
    // Dok – průzkumná ponorka
    {
      // Trup ve tvaru kapky, prosklená příď, věžička, kormidla, lodní šroub v prstenci a ruka
      const [X, Z] = P(26.5, 4), y = 7.35, L = 5.2, D = 2.0, HX = X - 0.3;   // trup končí před prosklenou kabinou
      const r = (dx) => hullR((X + dx - HX) / L + 0.5) * D;
      const ORANGE = 0xff9a2e;
      add('box', 'metal', X, 6.04, Z, 6.4, 0.08, 2.8, 0x3c4d58);                   // podložka v doku
      add('hull', 'paint', HX, y, Z, L, D, D, ORANGE);
      for (const dx of [-1.7, -0.4, 1.0]) add('ring', 'metal', X + dx, y, Z, r(dx) * 2 + 0.03, r(dx) * 2 + 0.03, 1.6, 0x2e3d47, 0, PI / 2);
      add('hull', 'paint', HX + 0.05, y - 0.22, Z, L * 0.9, D * 0.85, D * 0.92, 0xf2efe6);   // světlé břicho
      // příď: velká prosklená kabina, uvnitř sedačka a svítící přístroje
      add('ball', 'glass', X + 2.15, y + 0.1, Z, 1.7, 1.55, 1.7, 0xbdf3ff);
      add('ring', 'metal', X + 1.75, y + 0.1, Z, 1.5, 1.45, 2, 0xd2b370, 0, PI / 2);
      add('box', 'paint', X + 2.0, y - 0.15, Z, 0.45, 0.6, 0.55, 0x2b3a44);
      add('box', 'paint', X + 1.85, y + 0.2, Z, 0.12, 0.6, 0.55, 0x2b3a44);
      add('box', 'glow', X + 2.55, y - 0.2, Z, 0.08, 0.3, 0.7, 0x39d0ff, 0, 0, -0.4, 1.2);
      // věžička s poklopem a stožárem
      add('pill', 'paint', X + 0.3, y + 0.95, Z, 1.7, 1.0, 0.85, ORANGE);
      add('cyl', 'metal', X + 0.3, y + 1.46, Z, 0.62, 0.06, 0.62, 0x53636d);
      add('ring', 'metal', X + 0.3, y + 1.5, Z, 0.64, 0.64, 1.2, 0xd2b370, PI / 2);
      for (const s of [-1, 1]) for (const k of [-0.35, 0.15]) {
        add('ball', 'glow', X + 0.3 + k, y + 1.0, Z + s * 0.41, 0.2, 0.2, 0.06, 0xffe1a8, 0, 0, 0, 0.9);
        add('ring', 'metal', X + 0.3 + k, y + 1.0, Z + s * 0.425, 0.24, 0.24, 0.8, 0xd2b370);
      }
      add('cyl', 'metal', X - 0.15, y + 1.85, Z, 0.05, 0.9, 0.05, 0x9fb4c0);
      add('ball', 'alive', X - 0.15, y + 2.32, Z, 0.1, 0.1, 0.1, 0xff4a3d, 0, 0, 0, 1.6);
      // kormidla a příďová křidélka
      add('box', 'paint', X - 2.2, y, Z, 0.7, 0.06, 1.9, ORANGE);               // kormidla končí před prstencem šroubu
      add('box', 'paint', X - 2.2, y, Z, 0.7, 1.5, 0.06, ORANGE);
      add('box', 'paint', X + 1.15, y + 0.45, Z, 0.5, 0.05, 2.5, ORANGE);
      // lodní šroub v ochranném prstenci
      add('ring', 'metal', X - 2.85, y, Z, 1.2, 1.2, 4, 0x53636d, 0, PI / 2);
      add('cone', 'metal', X - 3.05, y, Z, 0.24, 0.4, 0.24, 0xd2b370, 0, 0, PI / 2);
      for (let k = 0; k < 4; k++) add('box', 'metal', X - 2.85, y, Z, 0.04, 0.95, 0.16, 0xd2b370, (k * PI) / 2 + 0.4, 0, 0);
      for (const s of [-1, 1]) {
        // boční motory
        add('pill', 'metal', X - 1.0, y - 0.3, Z + s * 1.0, 0.42, 1.3, 0.42, 0x3c4d58, 0, 0, PI / 2);
        add('ring', 'glow', X - 1.65, y - 0.3, Z + s * 1.0, 0.4, 0.4, 0.6, 0x39d0ff, 0, PI / 2, 0, 1.6);
        // světlomety
        add('cyl', 'metal', X + 1.6, y - 0.5, Z + s * 0.55, 0.34, 0.2, 0.34, 0x53636d, 0, 0, PI / 2);
        add('cyl', 'glow', X + 1.71, y - 0.5, Z + s * 0.55, 0.26, 0.04, 0.26, 0xfff4d0, 0, 0, PI / 2, 2);
        // ližiny
        add('cyl', 'metal', X, 6.25, Z + s * 0.75, 0.18, 4.4, 0.18, 0x53636d, 0, 0, PI / 2);
        for (const k of [-1.3, 1.3]) add('box', 'metal', X + k, 6.58, Z + s * 0.62, 0.1, 0.72, 0.1, 0x53636d, s * 0.35);
      }
      // ruka s klepety pod přídí
      add('ball', 'metal', X + 2.0, y - 0.8, Z + 0.45, 0.22, 0.22, 0.22, 0x9fb4c0);
      add('cyl', 'metal', X + 2.35, y - 0.95, Z + 0.45, 0.1, 0.75, 0.1, 0x9fb4c0, 0, 0, 1.1);
      add('ball', 'metal', X + 2.7, y - 1.1, Z + 0.45, 0.16, 0.16, 0.16, 0x9fb4c0);
      for (const s of [-1, 1]) add('box', 'metal', X + 2.85, y - 1.1, Z + 0.45 + s * 0.07, 0.3, 0.05, 0.05, 0xd2b370, 0, s * 0.4);
    }
    // Kajuty – lůžka
    for (const [cx, cz] of [[6.5, 11.7], [5.9, 18.3]]) {     // dolní lůžko mimo seříznutý roh
      const [X, Z] = P(cx, cz);
      add('box', 'metal', X, 6.2, Z, 3.2, 0.4, 1.2, 0x6b5a72);
      add('box', 'metal', X + 1.58, 6.55, Z, 0.08, 0.75, 1.24, 0x6b5a72);            // čelo postele a trubka přes nohy
      add('cyl', 'metal', X - 1.56, 6.62, Z, 0.07, 1.2, 0.07, 0xc8d8e0, PI / 2);
      for (const s of [-1, 1]) add('cyl', 'metal', X - 1.56, 6.5, Z + s * 0.57, 0.07, 0.3, 0.07, 0xc8d8e0);
      add('soft', 'matte', X, 6.5, Z, 3.06, 0.28, 1.12, 0xf3e6ee);                   // matrace
      add('soft', 'matte', X - 0.42, 6.55, Z, 2.2, 0.26, 1.2, 0xff8fc2);             // deka s přehnutým okrajem
      add('soft', 'matte', X + 0.62, 6.63, Z, 0.34, 0.14, 1.2, 0xffd3e7);
      add('soft', 'matte', X + 1.14, 6.7, Z, 0.62, 0.24, 0.86, 0xfff3f8, 0, 0.06, 0.1);
      add('box', 'glow', X, 7.7, Z + (cz < 14 ? -0.3 : 0.3), 1.6, 0.07, 0.07, 0xffc7df, 0, 0, 0, 1.8);
    }
    // Dílna – stůl s rozebraným robotem
    {
      const [X, Z] = P(25.5, 15);
      add('box', 'metal', X, 6.85, Z, 3.4, 0.12, 1.6, 0xb08a3e);
      for (const sx of [-1.5, 1.5]) add('box', 'metal', X + sx, 6.4, Z, 0.15, 0.8, 1.4, 0x4a5f6c);
      add('cyl', 'paint', X - 0.75, 7.14, Z, 0.72, 0.42, 0.72, 0x39c2d6);             // tělo robota s otevřeným vrškem
      for (const y of [6.95, 7.34]) add('ring', 'metal', X - 0.75, y, Z, 0.72, 0.72, 1, 0xd2b370, PI / 2);
      add('cyl', 'matte', X - 0.75, 7.345, Z, 0.56, 0.02, 0.56, 0x0b161d);
      for (let i = 0; i < 4; i++) add('cyl', 'glow', X - 0.9 + i * 0.1, 7.38, Z + (i % 2 - 0.5) * 0.2, 0.05, 0.1, 0.05, [0x39d0ff, 0xffc94d, 0xff6b5c, 0x5dffa0][i], 0, 0, 0, 1.2);
      add('ball', 'glass', X + 0.3, 7.2, Z + 0.3, 0.5, 0.56, 0.5, 0xfff2b0);          // lucerna v kleci, vedle její stříška
      for (let i = 0; i < 2; i++) add('ring', 'metal', X + 0.3, 7.2, Z + 0.3, 0.53, 0.58, 0.8, 0xd2b370, 0, i * PI / 2);
      add('cyl', 'metal', X + 0.3, 6.94, Z + 0.3, 0.34, 0.07, 0.34, 0xd2b370);
      add('ball', 'alive', X + 0.3, 7.17, Z + 0.3, 0.17, 0.24, 0.17, 0xffe9a8, 0, 0, 0, 1.2);
      add('cone', 'metal', X + 0.05, 7.02, Z - 0.4, 0.46, 0.22, 0.46, 0xd2b370, 0, 0, 0.1);
      for (let i = 0; i < 2; i++) {                                                  // dvě odmontované nohy
        const lx = X + 0.95 + i * 0.3, lz = Z - 0.1 + i * 0.15;
        add('cyl', 'metal', lx, 6.97, lz, 0.09, 0.75, 0.09, 0x8fa5b2, PI / 2, 0.25);
        for (const s of [-1, 0.1]) add('ball', 'metal', lx + s * 0.1, 6.98, lz + s * 0.38, 0.15, 0.15, 0.15, 0x53636d);
        add('cyl', 'metal', lx + 0.1, 6.97, lz + 0.4, 0.22, 0.06, 0.22, 0x53636d, PI / 2, 0.25);
      }
      for (let i = 0; i < 9; i++) add('cyl', 'metal', X - 1.3 + rnd() * 2.7, 6.95, Z - 0.6 + rnd() * 1.2, 0.12, 0.08, 0.12, 0xffd84d);
      add('cyl', 'metal', X, 9.0, Z, 0.05, 1.6, 0.05, 0x9fb4c0);
      add('cone', 'metal', X, 8.2, Z, 1.2, 0.45, 1.2, 0xffd84d);
      add('ball', 'glow', X, 8.05, Z, 0.3, 0.3, 0.3, 0xfff6cf, 0, 0, 0, 2);
    }
    // Akvárium – válcová nádrž
    {
      const [X, Z] = P(4, 3.5);
      add('cyl', 'metal', X, 0.3, Z, 4.4, 0.6, 4.4, 0x2d6068);
      add('cyl', 'glass', X, 2.1, Z, 4.1, 3.1, 4.1, 0x7ffcf0);
      add('cyl', 'metal', X, 3.75, Z, 4.4, 0.4, 4.4, 0x2d6068);
      add('cyl', 'glow', X, 0.62, Z, 3.9, 0.05, 3.9, 0x2ee6d6, 0, 0, 0, 0.8);
      for (let i = 0; i < 16; i++) {
        const a = rnd() * 7, r = rnd() * 1.5;
        reef(X + Math.cos(a) * r, 0.62, Z + Math.sin(a) * r, 0.5 + rnd() * 1.1, [0xff6f91, 0xffb45c, 0xb58cff][i % 3]);
      }
      add('box', 'metal', X, 0.95, wz(4.75), 1.3, 0.12, 0.5, 0xc8d8e0, 0.4);
      add('box', 'glow', X, 1.03, wz(4.77), 1.0, 0.04, 0.3, 0x2ee6d6, 0.4, 0, 0, 1.2);
    }
    // Čerpadla – válce a potrubí
    for (const [cx, cz] of [[12.6, 2], [17.6, 1]]) {
      const [X, Z] = P(cx, cz);
      add('cyl', 'metal', X, 1.1, Z, 1.6, 2.2, 1.6, 0x3d74b8);
      add('ball', 'metal', X, 2.2, Z, 1.6, 1.0, 1.6, 0x5b93d6);
      for (const y of [0.4, 1.1, 1.8]) add('ring', 'metal', X, y, Z, 1.75, 1.75, 1.4, 0xc8d8e0, Math.PI / 2);
      add('cyl', 'metal', X, 3.2, Z, 0.35, 1.6, 0.35, 0x9fb4c0);
      add('cyl', 'glow', X, 1.45, Z, 1.64, 0.08, 1.64, 0x8fd0ff, 0, 0, 0, 1.5);
    }
    add('cyl', 'metal', wx(15.5), 3.55, wz(0.5), 0.3, 13.6, 0.3, 0x5b93d6, 0, 0, Math.PI / 2);   // končí před seříznutým rohem
    // Sklad – regály se svítícími vzorky
    for (const cx of [24.3, 28.3]) {
      const [X, Z] = P(cx, 5.6);
      for (const y of [0.15, 1.05, 1.95, 2.85]) add('box', 'metal', X, y, Z, 1.0, 0.08, 3.6, 0x57486f);
      for (const s of [-1.75, 1.75]) add('box', 'metal', X, 1.5, Z + s, 1.0, 3, 0.08, 0x57486f);
      for (let r = 0; r < 3; r++) for (let i = 0; i < 5; i++) {
        const y = 0.5 + r * 0.9, zz = Z - 1.35 + i * 0.68;
        add('cyl', 'glass', X, y, zz, 0.4, 0.55, 0.4, 0xe8dcff);
        add('ball', 'alive', X, y - 0.02, zz, 0.2, 0.28, 0.2, [0xb58cff, 0x5dffa0, 0xff8fb3, 0x39d0ff][(r + i) % 4], 0, 0, 0, 1.1);
        for (const up of [-0.27, 0.27]) add('cyl', 'metal', X, y + up, zz, 0.43, 0.06, 0.43, 0x9fb4c0);   // víčko a dno sklenice
      }
    }
    // Tlaková komora – potápěčský zvon
    {
      const [X, Z] = P(5.6, 17);
      add('bell', 'paint', X, 1.68, Z, 2, 2.2, 2, 0xe0604e);
      for (let i = 0; i < 12; i++) add('ball', 'metal', X + Math.cos(i * PI / 6) * 0.95, 1.33, Z + Math.sin(i * PI / 6) * 0.95, 0.08, 0.08, 0.08, 0xd2b370);   // nýty
      for (const s of [-1, 1]) for (const k of [-0.35, 0.35]) {                      // vzduchové láhve po stranách
        add('bottle', 'metal', X + s * 0.93, 1.5, Z + k, 0.3, 1.25, 0.3, 0x9fb4c0);
      }
      for (const s of [-1, 1]) add('box', 'metal', X + s * 0.98, 1.5, Z, 0.2, 0.08, 1.1, 0x53636d);
      add('cyl', 'metal', X, 0.4, Z, 2.0, 0.5, 2.0, 0x53636d);
      add('cyl', 'metal', X, 3.3, Z, 0.12, 1.5, 0.12, 0xc8d8e0);
      add('ring', 'metal', X, 1.75, Z - 0.88, 0.78, 0.78, 2.4, 0xd9e5ec);
      add('ball', 'glow', X, 1.75, Z - 0.84, 0.66, 0.66, 0.2, 0xffd2a8, 0, 0, 0, 1.1);
      add('box', 'metal', X, 1.75, Z - 0.95, 0.05, 0.72, 0.04, 0xd9e5ec);
      for (const s of [-1, 1]) {
        add('bottle', 'metal', wx(1) + s * 0.5, 1.02, wz(12), 0.54, 2.04, 0.54, 0xffc94d);
        add('ring', 'metal', wx(1) + s * 0.5, 0.75, wz(12), 0.54, 0.54, 1, 0x53636d, PI / 2);
      }
      for (const y of [0.75, 1.5]) add('box', 'metal', wx(1), y, wz(12), 0.5, 0.08, 0.12, 0x53636d);
    }
    // Generátor – turbína (rotor se točí zvlášť níže)
    const turbine = new T.Group();
    {
      const [X, Z] = P(26, 15);
      add('cyl', 'metal', X, 0.35, Z, 4, 0.7, 4, 0x6a6438);
      add('cyl', 'metal', X, 3.7, Z, 3.4, 0.6, 3.4, 0x6a6438);
      add('cyl', 'glow', X, 2.05, Z, 0.4, 2.7, 0.4, 0xfff07a, 0, 0, 0, 1.7);
      for (const y of [0.76, 3.34]) add('ring', 'metal', X, y, Z, 3.3, 3.3, 1.6, 0xd2b370, PI / 2);
      for (let i = 0; i < 12; i++) {                          // šrouby na přírubě a měděné cívky kolem hřídele
        const a = (i / 12) * PI * 2 + 0.13;
        add('cyl', 'metal', X + Math.cos(a) * 1.84, 0.73, Z + Math.sin(a) * 1.84, 0.13, 0.08, 0.13, 0xc8d8e0);
        if (i % 2) for (const y of [0.84, 3.26]) add('ring', 'metal', X + Math.cos(a) * 0.62, y, Z + Math.sin(a) * 0.62, 0.3, 0.3, 3, 0xc07a42, PI / 2);
      }
      add('cyl', 'glass', X, 2.05, Z, 3.4, 2.8, 3.4, 0xfff9c9);
      // Lopatky nejsou ve sdílených dílech, proto mají vlastní barvu (bez ní by byly bílé jako papír)
      const blade = new T.MeshStandardMaterial({ color: 0x4d4a3a, roughness: 0.45, metalness: 0.65, envMapIntensity: 0.55, side: T.DoubleSide });
      worn(blade, 0.4);
      const rotor = (geo, y = 0, ry = 0) => { const m = new T.Mesh(geo, blade); m.position.y = y; m.rotation.y = ry; turbine.add(m); };
      const scoop = (u, v) => {                               // lopatka: dole a nahoře užší, ke kraji zahnutá a po výšce zkroucená
        const r = 0.42 + u * (0.62 + 0.42 * Math.sin(v * Math.PI)), a = u * u * 0.6 + (v - 0.5) * 0.8;
        return [Math.cos(a) * r, (v - 0.5) * 2, Math.sin(a) * r];
      };
      for (let i = 0; i < 6; i++) rotor(H9.shapes.sheet(T, scoop, 8, 12), 0, (i / 6) * Math.PI * 2);
      for (const s of [-1, 1]) rotor(lathe([[0.21, -0.12], [0.42, -0.12], [0.5, -0.04], [0.5, 0.04], [0.42, 0.12], [0.21, 0.12]], 28), s * 1.04);
      for (const y of [-0.5, 0, 0.5]) rotor(lathe([[0.21, -0.04], [0.45, -0.04], [0.45, 0.04], [0.21, 0.04]], 24), y);
      H9.mergeByMat(T, turbine);
      turbine.position.set(X, 2.05, Z);
      groups.base.add(turbine);
      add('box', 'metal', X, 0.95, wz(16.15), 1.2, 0.12, 0.5, 0xc8d8e0, 0.4);
      add('box', 'glow', X, 1.03, wz(16.17), 0.9, 0.04, 0.3, 0xfff07a, 0.4, 0, 0, 1.2);
    }
    // Průlezy – kulatá dvířka nízko ve stěně. Poklop je zvlášť, aby se dal pootevřít,
    // když je někdo uvnitř (world.setVents).
    const lidMat = new T.MeshStandardMaterial({ color: 0x34505f, roughness: 0.35, metalness: 0.85, envMapIntensity: 0.7 });
    const lidTrim = new T.MeshStandardMaterial({ color: 0xc8d8e0, roughness: 0.3, metalness: 0.9, envMapIntensity: 0.7 });
    // Průlezy, pozorovací moduly a potrubí pod stropem. target = skupina pro samostatné díly.
    let lidGeos = [];
    function gear(custom, target) {
    zone = SZ(custom);
    lidGeos = [];
    const lids = d.HATCHES.map((h) => {
      const y = d.baseY(h.level) + 0.75, s = h.px < h.x ? 1 : -1, X = h.px + s * 0.16;
      add('ring', 'metal', X + s * 0.05, y, h.pz, 1.1, 1.1, 2.2, 0xd2b370, 0, Math.PI / 2);
      add('ball', 'matte', X - s * 0.06, y, h.pz, 0.06, 0.92, 0.92, 0x020406);       // tmavý otvor za poklopem
      add('box', 'glow', X + s * 0.02, y - 0.58, h.pz, 0.06, 0.05, 0.7, 0xffb45c, 0, 0, 0, 1.4);
      const hinge = new T.Group();
      hinge.position.set(X, y + 0.47, h.pz);
      const part = (geo, mat, x, sx, sy, sz, rx = 0, ry = 0) => {
        const m = new T.Mesh(geo, mat);
        m.position.set(x, -0.47, 0); m.scale.set(sx, sy, sz); m.rotation.set(rx, ry, 0);
        hinge.add(m);
      };
      part(G.ballBig, lidMat, 0, 0.22, 0.95, 0.95);
      part(G.ringBig, lidTrim, s * 0.15, 0.45, 0.45, 1.4, 0, Math.PI / 2);
      for (let i = 0; i < 3; i++) part(G.box, lidTrim, s * 0.15, 0.04, 0.44, 0.05, (i * Math.PI) / 3);
      lidGeos.push(...H9.mergeByMat(T, hinge));
      hinge.userData = { s, open: 0, want: 0 };
      target.add(hinge);
      return hinge;
    });
    // Pozorovací moduly: dveře uvnitř, venku na trubce skleněná koule
    for (const m of d.MODULES) {
      const base = d.baseY(m.level), s = m.px < m.x ? 1 : -1, X = m.px;
      add('ring', 'glow', X + s * 0.12, base + 1.4, m.pz, 1.9, 1.9, 1.2, 0x7fe8ff, 0, Math.PI / 2, 0, 1.6);
      add('box', 'metal', X + s * 0.08, base + 1.4, m.pz, 0.1, 2.4, 1.6, 0x2a4352);
      add('box', 'glow', X + s * 0.14, base + 1.4, m.pz, 0.04, 1.6, 0.08, 0x7fe8ff, 0, 0, 0, 1.4);
      // venkovní část (trubka a koule) patří ke stanici, aby u vlastní mapy nevisela ve vodě ta výchozí
      add('cyl', 'metal', X - s * 1.1, base + 1.4, m.pz, 1.1, 2.2, 1.1, 0x3c5563, 0, 0, Math.PI / 2);
      add('ball', 'glass', X - s * 3.2, base + 1.5, m.pz, 2.8, 2.6, 2.8, 0xbdf3ff);
      add('ring', 'metal', X - s * 3.2, base + 1.5, m.pz, 2.9, 2.9, 1.6, 0xd2b370, Math.PI / 2);
      add('ball', 'alive', X - s * 3.2, base + 2.85, m.pz, 0.25, 0.25, 0.25, 0x7fe8ff, 0, 0, 0, 1.8);
    }

    // ---------- doplňky: potrubí, obrazovky a vybavení místností ----------
    // Potrubí pod stropem podél plných stěn a oken (místnosti i chodby, ne přípravna)
    for (const e of d.edges) {
      if (e.L > 1 || (e.kind !== 'wall' && e.kind !== 'window')) continue;
      const inA = !!e.a && e.a !== 'hole' && !d.isRamp(e.a), inB = !!e.b && e.b !== 'hole' && !d.isRamp(e.b);
      if (inA === inB || d.isRamp(e.a) || d.isRamp(e.b)) continue;   // v rampě by trubka projela podlahou
      const id = inA ? e.a : e.b, info = d.byId[id];
      if (!info || info.type === 'lift') continue;
      const s = inA ? -1 : 1, h = e.L === 0 ? 4 : 3.8, base = d.baseY(e.L);
      const X = (e.x0 + e.x1) / 2 + (e.vertical ? s * 0.32 : 0), Z = (e.z0 + e.z1) / 2 + (e.vertical ? 0 : s * 0.32);
      const X2 = (e.x0 + e.x1) / 2 + (e.vertical ? s * 0.55 : 0), Z2 = (e.z0 + e.z1) / 2 + (e.vertical ? 0 : s * 0.55);
      const rx = e.vertical ? Math.PI / 2 : 0, rz = e.vertical ? 0 : Math.PI / 2;
      add('cyl', 'metal', X, base + h - 0.38, Z, 0.2, 2.02, 0.2, 0x7d8f99, rx, 0, rz);
      add('cyl', 'metal', X2, base + h - 0.3, Z2, 0.12, 2.02, 0.12, tint(info.color, 0.5), rx, 0, rz);
      add('ring', 'metal', e.x0 + (e.vertical ? s * 0.32 : 0), base + h - 0.38, e.z0 + (e.vertical ? 0 : s * 0.32), 0.3, 0.3, 0.6, 0xc8d8e0, 0, e.vertical ? 0 : Math.PI / 2);
    }
    zone = 'station';
    return lids;
    }
    let hatchLids = gear(false, groups.base);
    const baseLids = hatchLids;
    lidGeos = [];                                            // poklopy výchozí stanice zůstávají pořád
    // Obrazovka na stěně. side = která stěna (n/s/w/e), line = čára stěny v buňkách, mid = střed podél ní
    const NORM = { n: [0, 1, 0], s: [0, -1, Math.PI], w: [1, 0, Math.PI / 2], e: [-1, 0, -Math.PI / 2] };
    const onWall = (side, line, mid, k) => {
      const [nx, nz, ry] = NORM[side], vert = side === 'w' || side === 'e';
      return { X: (vert ? wx(line) : wx(mid)) + nx * k, Z: (vert ? wz(mid) : wz(line)) + nz * k, ry, tx: Math.cos(ry), tz: -Math.sin(ry) };
    };
    // kind = co ukazuje (viz SCREENS), skip = kolik náhodných čísel se přeskočí (aby se neposunulo další vybavení),
    // gain = jas (1 = běžný)
    function screen(L, side, line, mid, w, y, h, color, kind, skip = 6, gain = 1) {
      const b = d.baseY(L);
      let p = onWall(side, line, mid, 0.17);
      add('box', 'metal', p.X, b + y, p.Z, w + 0.18, h + 0.18, 0.1, 0x1e2c35, 0, p.ry);
      p = onWall(side, line, mid, 0.23);
      add('box', 'screen', p.X, b + y, p.Z, w, h, 0.02, color, 0, p.ry, 0, 1.15 * gain, [SCREENS[kind], (line * 3 + mid) % 7, w / h, 0]);
      for (let i = 0; i < skip; i++) rnd();
    }
    // Bedna z plechu s rohovými lištami
    function crate(L, cx, cz, size, color, ry = 0, y0 = 0) {
      const [X, Z] = P(cx, cz), y = d.baseY(L) + y0 + size / 2;
      add('box', 'metal', X, y, Z, size, size, size, color, 0, ry);
      add('box', 'metal', X, y, Z, size + 0.04, 0.1, size + 0.04, 0x3c4d58, 0, ry);
      add('box', 'metal', X, y + size / 2 - 0.04, Z, size + 0.04, 0.08, size + 0.04, 0x3c4d58, 0, ry);
      const f = size / 2 + 0.02;                             // štítek na přední stěně bedny
      add('box', 'glow', X + Math.sin(ry) * f, y, Z + Math.cos(ry) * f, size * 0.35, 0.08, 0.02, 0xffc94d, 0, ry, 0, 1.2);
    }
    // Horní patro
    // Obrazovky jen na plných stěnách, ne přes okna
    screen(1, 'n', 0, 12.5, 1.6, 1.9, 1.1, 0x39d0ff, 'sonar');       // sonar: dvě velké obrazovky
    screen(1, 'n', 0, 16.5, 1.6, 1.9, 1.1, 0x39d0ff, 'floor');
    screen(1, 'e', 8, 5.5, 1.5, 1.7, 0.9, 0x5dffa0, 'bars', 5);    // skleník
    screen(1, 'w', 22, 5.4, 1.6, 1.8, 0.9, 0xffb45c, 'log', 5);   // dok
    screen(1, 'n', 9, 12, 2.4, 1.9, 1.2, 0x8ab8ff, 'floor', 8, 0.75);     // můstek
    screen(1, 'n', 9, 18, 2.4, 1.9, 1.2, 0x8ab8ff, 'bars', 8, 0.75);
    // Znak Můstku: obě obrazovky mají lem a dvě rysky směrem k průchodu do Sonaru.
    // dir = kde je střed místnosti (1 = vpravo, -1 = vlevo)
    function bridgeTrim(mid, dir) {
      const b = d.baseY(1), p = onWall('n', 9, mid, 0.17), face = onWall('n', 9, mid, 0.22);
      for (const dy of [0.73, -0.73]) add('box', 'metal', p.X, b + 1.9 + dy, p.Z, 2.7, 0.06, 0.07, 0x708995, 0, p.ry);
      add('box', 'matte', p.X + dir * 1.64, b + 1.9, p.Z, 0.64, 0.46, 0.07, 0x142b38, 0, p.ry);
      for (const [dy, w] of [[0.085, 0.44], [-0.085, 0.28]]) {
        add('box', 'glow', face.X + dir * (1.4 + w / 2), b + 1.9 + dy, face.Z, w, 0.045, 0.016, 0xacd9ea, 0, face.ry, 0, 0.8);
      }
    }
    bridgeTrim(12, 1);
    bridgeTrim(18, -1);
    {                                                        // sonar: stoličky u stolu, hologram mřížka
      for (const cx of [13.9, 16.1]) {
        const [X, Z] = P(cx, 3.4);
        add('cyl', 'metal', X, 6.3, Z, 0.12, 0.6, 0.12, 0x9fb4c0);
        add('cyl', 'metal', X, 6.58, Z, 0.58, 0.05, 0.58, 0x53636d);
        add('soft', 'matte', X, 6.65, Z, 0.56, 0.13, 0.56, 0x1f5f7a);
      }
      const [X, Z] = P(15, 3.4);
      add('ring', 'glow', X, 6.9, Z, 1.6, 1.6, 0.3, 0x39d0ff, Math.PI / 2, 0, 0, 1.2);
      add('ring', 'glow', X, 6.9, Z, 0.9, 0.9, 0.3, 0x39d0ff, Math.PI / 2, 0, 0, 1.2);
    }
    {                                                        // skleník: sudy s vodou a visící listy
      for (const [cx, cz] of [[7.2, 0.7], [6.6, 0.55]]) {
        const [X, Z] = P(cx, cz);
        add('cyl', 'metal', X, 6.55, Z, 0.9, 1.1, 0.9, 0x2f7a5a);
        for (const y of [6.2, 6.9]) add('ring', 'metal', X, y, Z, 0.95, 0.95, 0.5, 0xc8d8e0, Math.PI / 2);
        add('cyl', 'glow', X, 7.11, Z, 0.75, 0.02, 0.75, 0x9dffc4, 0, 0, 0, 0.8);
      }
      for (let i = 0; i < 14; i++) {
        const [X, Z] = P(0.6 + rnd() * 0.3 + (i % 2) * 6.8, 3.6 + rnd() * 2.2), h = 0.7 + rnd() * 1.3;
        add('leaf', 'plant', X, 9.8, Z, 0.26, h, h * 0.5, GREENS[i % 4], PI - (rnd() - 0.5) * 0.4, rnd() * 6, 0);
      }
      // Květináče s rostlinami po stanici
      for (const [L, cx, cz, size] of [[1, 10.6, 9.6, 1.1], [1, 19.4, 9.6, 1.1], [1, 10.55, 18.45, 0.9], [1, 19.45, 18.45, 0.9],
        [1, 11.5, 1.5, 0.9], [1, 22.55, 6.4, 0.9], [0, 28.6, 17.5, 0.9]]) potted(L, cx, cz, size);
    }
    crate(1, 28.6, 1.1, 1.1, 0xb0763e, 0.1);                 // dok: bedny a cívka lana
    crate(1, 28.7, 1.15, 0.75, 0xc98a4a, -0.25, 1.1);
    crate(1, 27.6, 1.0, 0.8, 0x8f6a3e, 0.3);
    {
      const [X, Z] = P(23.4, 1.2);
      add('cyl', 'metal', X, 6.45, Z, 1.0, 0.9, 1.0, 0xffa63d, 0, 0, 0);
      add('cyl', 'matte', X, 6.45, Z, 0.75, 0.92, 0.75, 0xe9e1c8);
      for (const s of [-1, 1]) add('cyl', 'metal', X, 6.45 + s * 0.46, Z, 1.15, 0.06, 1.15, 0x53636d);
      // žlutý výstražný rám kolem ponorky
      const [SX, SZ] = P(26.5, 4);
      for (const s of [-1, 1]) {
        add('box', 'glow', SX, 6.015, SZ + s * 1.75, 7.0, 0.02, 0.12, 0xffc94d, 0, 0, 0, 0.9);
        add('box', 'glow', SX + s * 3.5, 6.015, SZ, 0.12, 0.02, 3.5, 0xffc94d, 0, 0, 0, 0.9);
      }
    }
    {                                                        // kajuty: skříňky, koberec, polička
      for (let i = 0; i < 2; i++) {
        const [X, Z] = P(0.2, 12.33 + i * 0.48);
        add('box', 'metal', X, 7.0, Z, 0.55, 2.0, 0.95, 0x7a6688);
        add('box', 'metal', X + 0.28, 7.3, Z, 0.02, 0.4, 0.04, 0xd9e5ec);
        add('box', 'glow', X + 0.28, 7.7, Z, 0.02, 0.06, 0.6, 0xffc7df, 0, 0, 0, 1.2);
      }
      {                                                      // kulatý stolek se stoličkami, hrnkem a lampičkou
        const [TX, TZ] = P(6.4, 16.2);
        add('cyl', 'metal', TX, 6.4, TZ, 0.14, 0.8, 0.14, 0x9fb4c0);
        add('cyl', 'metal', TX, 6.04, TZ, 0.6, 0.06, 0.6, 0x53636d);
        add('cyl', 'paint', TX, 6.82, TZ, 1.2, 0.06, 1.2, 0xe9e1d0);
        add('cyl', 'glow', TX, 6.79, TZ, 1.22, 0.02, 1.22, 0xff9ecb, 0, 0, 0, 1.2);
        add('cyl', 'paint', TX - 0.25, 6.92, TZ + 0.15, 0.14, 0.14, 0.14, 0x39d0ff);
        add('ring', 'paint', TX - 0.33, 6.92, TZ + 0.15, 0.09, 0.09, 0.8, 0x39d0ff, 0, PI / 2);
        add('cyl', 'metal', TX + 0.2, 7.0, TZ - 0.2, 0.03, 0.32, 0.03, 0xd9e5ec);
        add('cone', 'paint', TX + 0.2, 7.2, TZ - 0.2, 0.3, 0.18, 0.3, 0xff9ecb);
        add('ball', 'glow', TX + 0.2, 7.12, TZ - 0.2, 0.12, 0.12, 0.12, 0xfff2c8, 0, 0, 0, 1.8);
        for (const s of [-1, 1]) {
          add('cyl', 'metal', TX + s * 0.95, 6.25, TZ, 0.08, 0.5, 0.08, 0x9fb4c0);
          add('soft', 'matte', TX + s * 0.95, 6.53, TZ, 0.5, 0.12, 0.5, 0xd46a9f);
        }
      }
      const [X, Z] = P(4.2, 15);
      add('box', 'matte', X, 6.015, Z, 5.2, 0.02, 3.4, 0x8d3f6c);
      add('box', 'matte', X, 6.02, Z, 4.6, 0.02, 2.8, 0xd46a9f);
      add('ring', 'matte', X, 6.035, Z, 1.6, 1.6, 0.2, 0xffd0e6, Math.PI / 2);
    }
    screen(1, 's', 19, 4.5, 1.6, 1.9, 0.9, 0xff9ecb, 'log', 4);   // kajuty
    {                                                        // dílna: nástěnka s nářadím a bedny
      const p = onWall('w', 22, 15.9, 0.14), b = 6;
      add('box', 'metal', p.X, b + 1.8, p.Z, 2.4, 1.5, 0.08, 0x3a4650, 0, p.ry);
      for (let i = 0; i < 7; i++) {
        const off = -1.05 + i * 0.35, q = onWall('w', 22, 15.9 + off / 2, 0.22), tall = 0.3 + rnd() * 0.5;
        add('box', 'metal', q.X, b + 1.95 - tall / 4, q.Z, 0.08, tall, 0.06, [0xffd84d, 0xd9e5ec, 0xff6b5c][i % 3], 0, q.ry, (rnd() - 0.5) * 0.5);
      }
      for (let i = 0; i < 5; i++) {
        const q = onWall('w', 22, 15.4 + i * 0.25, 0.24);
        add('cyl', 'metal', q.X, b + 1.3, q.Z, 0.18, 0.08, 0.18, 0xc8d8e0, Math.PI / 2, q.ry);
      }
      crate(1, 23.5, 17.8, 0.95, 0x9a7a3a, 0.2);
      crate(1, 23.4, 17.0, 0.7, 0xc9a24a, -0.3);
    }
    // Dolní patro
    screen(0, 'e', 8, 5.0, 1.4, 1.9, 0.9, 0x2ee6d6, 'waves', 5);    // akvárium
    screen(0, 's', 6, 12.8, 1.6, 2.0, 0.9, 0x4f9dff, 'bars', 5);   // čerpadla
    screen(0, 'n', 0, 24.5, 1.5, 2.0, 0.9, 0xb58cff, 'log', 5);   // sklad
    screen(0, 'e', 30, 16.5, 1.5, 2.0, 0.9, 0xfff07a, 'waves', 5);  // generátor
    {                                                        // akvárium: lavička a kořenáče s korály
      const [X, Z] = P(5.7, 0.35);
      add('box', 'metal', X, 0.45, Z, 1.6, 0.1, 0.55, 0x2d6068);
      for (const s of [-0.6, 0.6]) add('box', 'metal', X + s, 0.22, Z, 0.1, 0.44, 0.45, 0x1f4249);
      for (const [cx, cz] of [[1.4, 1.0], [6.6, 5.6]]) {
        const [PX, PZ] = P(cx, cz);
        add('cyl', 'metal', PX, 0.3, PZ, 0.8, 0.6, 0.8, 0x2d6068);
        for (let i = 0; i < 4; i++) reef(PX + (rnd() - 0.5) * 0.45, 0.58, PZ + (rnd() - 0.5) * 0.45, 0.5 + rnd() * 0.5, [0xff6f91, 0xffb45c, 0xb58cff][i % 3]);
      }
    }
    {                                                        // čerpadla: tlakoměry na stěně
      for (const cx of [16.7, 17.5]) {
        const q = onWall('s', 6, cx, 0.2);
        add('cyl', 'metal', q.X, 1.6, q.Z, 0.55, 0.12, 0.55, 0xc8d8e0, Math.PI / 2, q.ry);
        const r = onWall('s', 6, cx, 0.27);
        add('cyl', 'glow', r.X, 1.6, r.Z, 0.45, 0.02, 0.45, 0xeaf6ff, Math.PI / 2, q.ry, 0, 0.6);
        add('box', 'metal', r.X, 1.66, r.Z, 0.03, 0.18, 0.03, 0xff4a3d, 0, q.ry, rnd() - 0.5);
      }
    }
    crate(0, 29.3, 2.4, 0.95, 0x6d5a8f, 0.2);                // sklad: bedny se vzorky
    crate(0, 29.35, 3.4, 0.8, 0x8a74b0, -0.15);
    crate(0, 29.3, 2.45, 0.6, 0xb58cff, 0.5, 0.95);
    {                                                        // tlaková komora: potápěčské obleky
      for (const cx of [2.3, 3.0, 3.7]) {
        const [X, Z] = P(cx, 18.72);
        add('soft', 'matte', X, 1.2, Z, 0.54, 0.72, 0.4, 0xe6e0d0);
        for (const s of [-1, 1]) {
          add('soft', 'matte', X + s * 0.31, 1.13, Z - 0.03, 0.17, 0.78, 0.2, 0xd8d0bc, 0, 0, s * 0.12);
          add('soft', 'matte', X + s * 0.14, 0.58, Z, 0.24, 0.72, 0.28, 0xe6e0d0);
          add('soft', 'matte', X + s * 0.14, 0.2, Z - 0.06, 0.24, 0.2, 0.42, 0x53453a);
          add('ball', 'metal', X + s * 0.36, 0.72, Z - 0.03, 0.17, 0.2, 0.17, 0xd2b370);
        }
        add('soft', 'matte', X, 0.95, Z, 0.58, 0.13, 0.44, 0xff7a66);
        add('cyl', 'metal', X, 1.58, Z, 0.42, 0.1, 0.4, 0xd2b370);
        add('ball', 'metal', X, 1.85, Z, 0.55, 0.55, 0.55, 0xd2b370);
        add('ring', 'metal', X, 1.87, Z - 0.24, 0.32, 0.32, 1, 0x8a6a34);
        add('ball', 'glow', X, 1.87, Z - 0.23, 0.28, 0.28, 0.1, 0x7fc8d8, 0, 0, 0, 0.35);
        add('cyl', 'metal', X, 2.4, Z + 0.1, 0.05, 0.4, 0.05, 0x9fb4c0);
      }
      add('box', 'metal', wx(3), 2.6, wz(18.9), 2.2, 0.08, 0.2, 0x53636d);
      screen(0, 'n', 11, 2.0, 1.4, 2.0, 0.8, 0xff7a66, 'bars', 4);
    }
    {                                                        // generátor: řada baterií a výstražné pruhy
      for (let i = 0; i < 5; i++) {
        const [X, Z] = P(24.6 + i * 0.7, 18.7);
        add('box', 'metal', X, 0.75, Z, 1.15, 1.5, 0.55, 0x3a4a2c);
        for (let k = 0; k < 5; k++) add('box', 'glow', X, 0.36 + k * 0.2, Z - 0.29, 0.8, 0.14, 0.02, 0x8dff7a, 0, 0, 0, k < 3 + (i * 2) % 3 ? 0.8 : 0.08);   // dílky nabití
        add('box', 'metal', X, 1.55, Z, 0.25, 0.1, 0.25, 0xffd84d);
      }
      const [TX, TZ] = P(26, 15);
      add('ring', 'glow', TX, 0.02, TZ, 4.7, 4.7, 0.3, 0xffd84d, PI / 2, 0, 0, 0.9);   // žlutý výstražný kruh
    }

    // ---------- přípravna ----------
    zone = 'lobby';
    const LY = d.baseY(2);
    {
      // Šatník: pódium a velké kulaté zrcadlo
      let { px: X, pz: Z } = d.LOBBY.wardrobe;
      add('box', 'metal', X, LY + 0.3, Z, 1.0, 0.6, 2.5, 0x3c5563);
      add('ball', 'mirror', X, LY + 1.95, Z, 0.14, 2.3, 2.3, 0xe9f4f8);
      add('ring', 'metal', X, LY + 1.95, Z, 2.4, 2.4, 2.4, 0xe8a08f, 0, Math.PI / 2);
      add('ring', 'glow', d.LOBBY.wardrobe.x, LY + 0.04, Z, 1.7, 1.7, 0.5, 0xff9ecb, Math.PI / 2, 0, 0, 1.5);
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        add('ball', 'glow', X + 0.1, LY + 1.95 + Math.cos(a) * 1.38, Z + Math.sin(a) * 1.38, 0.16, 0.16, 0.16, 0xffe3f0, 0, 0, 0, 2);
      }
      // Pult s nastavením hry
      ({ px: X, pz: Z } = d.LOBBY.settings);
      add('box', 'metal', X, LY + 0.45, Z, 1.0, 0.9, 2.5, 0x3c5563);
      add('box', 'metal', X - 0.1, LY + 0.98, Z, 1.0, 0.1, 2.5, 0xc8d8e0, 0, 0, 0.25);
      add('box', 'glow', X + 0.35, LY + 1.75, Z, 0.06, 1.2, 2.3, 0x39d0ff, 0, 0, 0, 0.55);
      for (let i = 0; i < 5; i++) {
        add('box', 'metal', X + 0.28, LY + 1.4 + (i % 3) * 0.32, Z, 0.05, 0.05, 1.9, 0x0b3550);
        add('ball', 'glow', X + 0.24, LY + 1.4 + (i % 3) * 0.32, Z - 0.8 + i * 0.4, 0.15, 0.15, 0.15, 0xffc94d, 0, 0, 0, 1.6);
      }
      add('ring', 'glow', d.LOBBY.settings.x, LY + 0.04, Z, 1.7, 1.7, 0.5, 0x39d0ff, Math.PI / 2, 0, 0, 1.5);
      // Ponorný zvon, kterým se vyráží do stanice
      ({ px: X, pz: Z } = d.LOBBY.launch);
      add('cyl', 'metal', X, LY + 0.2, Z, 3.0, 0.4, 3.0, 0x53636d);
      add('cyl', 'glass', X, LY + 1.6, Z, 2.4, 2.4, 2.4, 0xfff0c0);
      add('cyl', 'metal', X, LY + 2.95, Z, 2.7, 0.3, 2.7, 0xffc94d);
      add('cone', 'metal', X, LY + 3.45, Z, 2.4, 0.8, 2.4, 0xffc94d);
      add('cyl', 'metal', X, LY + 4.1, Z, 0.1, 0.8, 0.1, 0xc8d8e0);
      add('cyl', 'glow', X, LY + 0.43, Z, 2.2, 0.05, 2.2, 0xffe9a8, 0, 0, 0, 1.2);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        add('cyl', 'metal', X + Math.cos(a) * 1.22, LY + 1.6, Z + Math.sin(a) * 1.22, 0.1, 2.5, 0.1, 0xd2a860);
      }
      add('ring', 'glow', d.LOBBY.launch.x, LY + 0.04, d.LOBBY.launch.z, 1.7, 1.7, 0.5, 0xffc94d, Math.PI / 2, 0, 0, 1.5);
      // Květináče s korály a kruh uprostřed, kde se hráči scházejí
      for (const cx of [11.2, 18.8]) {
        const [cX, cZ] = P(cx, 13);
        add('cyl', 'metal', cX, LY + 0.3, cZ, 1.4, 0.6, 1.4, 0x2d6068);
        for (let i = 0; i < 6; i++) reef(cX + (rnd() - 0.5) * 0.8, LY + 0.58, cZ + (rnd() - 0.5) * 0.8, 0.5 + rnd() * 0.9, [0xff6f91, 0x3ff0d0, 0xb58cff][i % 3]);
      }
      for (const s of [3.2, 6.2]) add('ring', 'glow', wx(15), LY + 0.03, wz(10.6), s, s, 0.4, 0x7fe8ff, Math.PI / 2, 0, 0, 1.1);
      // Sloupy, které drží přípravnu nad dnem
      for (const cx of [10.5, 19.5]) for (const cz of [5.5, 13.5]) add('cyl', 'metal', wx(cx), LY / 2 - 0.8, wz(cz), 0.7, LY + 1.2, 0.7, 0x3c5563);
    }

    // ---------- mořské dno a skály (mimo stanici) ----------
    zone = 'sea';
    const inside = (x, z, m) => x > wx(0) - m && x < wx(d.W) + m && z > wz(0) - m && z < wz(d.D) + m;
    const bump = (x, z) => inside(x, z, 3) ? 0 : (Math.sin(x * 0.13) * Math.cos(z * 0.11) + Math.sin(x * 0.05 + z * 0.07)) * 1.3 * Math.min(1, (Math.hypot(x, z) - 25) / 25);
    const sand = new T.PlaneGeometry(260, 260, 90, 90);
    sand.rotateX(-Math.PI / 2);
    for (let i = 0; i < sand.attributes.position.count; i++) {
      const p = sand.attributes.position;
      p.setY(i, -1.2 + bump(p.getX(i), p.getZ(i)));
    }
    sand.computeVertexNormals();
    const sandMat = new T.MeshLambertMaterial({ color: 0x2d6f80 });
    sandMat.onBeforeCompile = (s) => {
      s.uniforms.uT = time;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = (modelMatrix * vec4(position,1.)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vW; uniform float uT;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          vec2 q = vW.xz * .55; float k = 0.;
          for (int i = 0; i < 3; i++) { q += vec2(sin(q.y * 1.3 + uT * .5), cos(q.x * 1.2 - uT * .4)); k += 1. / (.35 + abs(sin(q.x + q.y))); }
          totalEmissiveRadiance += vec3(.05, .3, .36) * pow(k * .18, 3.) * .22;`);
    };
    scene.add(new T.Mesh(sand, sandMat));
    for (let i = 0; i < 170; i++) {
      const x = (rnd() - 0.5) * 170, z = (rnd() - 0.5) * 150;
      if (inside(x, z, 4)) continue;
      const s = 1 + rnd() * rnd() * 8;
      add('rock', 'matte', x, -1.3 + bump(x, z), z, s * 1.4, s, s * 1.2, [0x23505e, 0x1d4250, 0x2f6270][i % 3], rnd(), rnd() * 6, rnd());
    }
    for (let i = 0; i < 150; i++) {
      const x = (rnd() - 0.5) * 120, z = (rnd() - 0.5) * 100;
      if (inside(x, z, 2)) continue;
      const c = [0xff6f91, 0xffa95c, 0xb58cff, 0x3ff0d0][i % 4], y = -1.2 + bump(x, z);
      for (let k = 0; k < 2; k++) reef(x + (rnd() - 0.5) * 1.6, y - 0.05, z + (rnd() - 0.5) * 1.6, 0.6 + rnd() * 1.9, c);
    }
    zone = 'station';
    for (let i = 0; i < 24; i++) {
      const a = rnd() * 7, r = 7 + rnd() * 2, x = Math.cos(a) * r, z = 9 + Math.sin(a) * r;
      if (Math.abs(z - 9) < 3.2 || Math.abs(x) < 3) continue;
      reef(x, -1.22, z, 0.7 + rnd() * 1.5, [0xff6f91, 0x3ff0d0, 0xb58cff][i % 3]);
    }

    // ---------- hotové díly do scény ----------
    // Díly výchozí stanice jdou do groups.base, aby se daly schovat, když se hraje vlastní mapa.
    // Stěny a podlahy se nejdřív nakreslí jen do hloubky (bez barev). Grafika pak nemusí
    // počítat světlo na věcech, které jsou za zdí.
    const depthOnly = new T.MeshBasicMaterial({ colorWrite: false });
    let ownGeos = [];                                        // obaly tvarů vlastní mapy (uvolní se s ní)
    function flush() {
      for (const [k, list] of parts) {
        const [where, geo, mat] = k.split('|');
        let shape;
        if (mat === 'panel' || mat === 'floor') {              // stejný tvar, navíc jen údaje o tmavých koutech
          shape = new T.BufferGeometry().copy(G[geo]);
          shape.setAttribute('aAo', new T.InstancedBufferAttribute(new Float32Array(list.flatMap((p) => p.ao || [0, 0, 0, 0])), 4));
          // Která dlaždice kam patří, určuje místo: pokaždé stejně a vedle sebe různě. Nejvíc je obyčejných.
          const tiles = list.flatMap((p) => {
            const e = p.m.elements, h = Math.abs(Math.sin(e[12] * 12.9898 + e[13] * 3.7 + e[14] * 78.233) * 43758.5453) % 1;
            const kind = mat === 'floor' ? 2 : p.ao && p.ao[2] === -1 ? 0 : 1;
            return [[0, 1, 0, 2, 1, 0, 2, 3][Math.floor(h * 8)] + (Math.floor(h * 64) % 2 ? 4 : 0), kind];
          });
          shape.setAttribute('aTile', new T.InstancedBufferAttribute(new Float32Array(tiles), 2));
          if (where === 'custom') lidGeos.push(shape);         // uvolní se s vlastní mapou
        } else if (mat === 'screen') {                         // druh obrazovky
          shape = new T.BufferGeometry().copy(G[geo]);
          shape.setAttribute('aAo', new T.InstancedBufferAttribute(new Float32Array(list.flatMap((p) => p.ao)), 4));
        } else {
          shape = H9.shareGeo(T, G[geo]);                      // vlastní obal, viz H9.shareGeo
          if (where === 'custom') ownGeos.push(shape);
        }
        const im = new T.InstancedMesh(shape, M[mat], list.length);
        list.forEach((p, i) => { im.setMatrixAt(i, p.m); im.setColorAt(i, p.c); });
        if (mat === 'glass' || mat === 'pane') im.renderOrder = 5;
        im.frustumCulled = false;
        const group = groups[where === 'station' ? 'base' : where];
        group.add(im);
        if (mat === 'panel' || mat === 'floor') {
          const pre = new T.InstancedMesh(shape, depthOnly, 0);   // stejný tvar, jiný program = vlastní VAO
          pre.instanceMatrix = im.instanceMatrix;              // stejná místa, žádná paměť navíc
          pre.count = list.length;
          pre.frustumCulled = false;
          pre.renderOrder = -10;
          group.add(pre);
        }
      }
      parts = new Map();
    }
    flush();

    // ---------- hladina v šachtě ----------
    const waterMat = new T.ShaderMaterial({
      transparent: true, depthWrite: false, side: T.DoubleSide, uniforms: { uT: time },
      vertexShader: `varying vec3 vP; uniform float uT;
        void main(){ vec3 p = position; p.y += sin(p.x*1.4+uT*1.3)*.05 + cos(p.z*1.8-uT)*.05; vP = p;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p,1.); }`,
      fragmentShader: `varying vec3 vP; uniform float uT;
        void main(){ vec2 q = vP.xz*.8; float k = 0.;
        for(int i=0;i<3;i++){ q += vec2(sin(q.y*1.5+uT*.6), cos(q.x*1.4-uT*.5)); k += .4/(.35+abs(sin(q.x+q.y))); }
        float c = pow(k*.45, 3.);
        gl_FragColor = vec4(vec3(.03,.36,.46) + vec3(.35,.95,1.)*c*.3, .26 + min(c*.18,.35)); }`,
    });
    const waterGeo = new T.PlaneGeometry(12, 12, 36, 36);
    waterGeo.rotateX(-Math.PI / 2);
    const water = new T.Mesh(waterGeo, waterMat);
    water.position.set(0, 5.35, wz(14));
    water.renderOrder = 3;
    groups.base.add(water);
    // Voda v zaplaveném tunelu (jen při sabotáži)
    const floodMat = new T.MeshStandardMaterial({ color: 0x1b9fc4, transparent: true, opacity: 0.5, roughness: 0.1, depthWrite: false });
    const baseFlood = new T.Mesh(new T.BoxGeometry(27.6, 1, 3.7), floodMat);
    baseFlood.position.set(0, 0, wz(14));
    baseFlood.visible = false;
    groups.base.add(baseFlood);

    // ---------- moře v dálce ----------
    // Místo jedné barvy: nahoře prosvítá hladina, dole je tma a na obzoru stojí dvě řady skal. Barvy se počítají jen
    // ve vrcholech, takže to nestojí skoro nic. Koule se drží kolem kamery a kreslí se až po ostatních neprůhledných věcech.
    const deep = new T.Mesh(H9.shapes.horizon(T), new T.ShaderMaterial({
      side: T.DoubleSide, depthWrite: false, uniforms: { uFog: { value: scene.fog.color } },
      vertexShader: `attribute float aRow; varying vec3 vC; uniform vec3 uFog;
        void main(){ float h = normalize(position).y;                                       // aRow: 0 = voda, 1 = vzdálené skály, 2 = bližší
        vec3 light = uFog * vec3(5., 3.6, 2.9) + vec3(.004, .02, .024);                      // barva vody proti hladině
        vec3 c = mix(uFog * .7, uFog * vec3(2.2, 2.2, 2.), smoothstep(-.32, .02, h));
        c = mix(c, light, smoothstep(0., .8, h) * .9);
        if (h > -.3) c = aRow > 1.5 ? mix(c, uFog * .85, .85) : aRow > .5 ? mix(c, uFog * 1.55, .75) : c;   // dole skály splynou s vodou
        vC = c; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); gl_Position.z = gl_Position.w * .99999; }`,
      fragmentShader: `varying vec3 vC;
        void main(){ gl_FragColor = vec4(vC, 1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        }`,
    }));
    deep.renderOrder = 20;
    deep.frustumCulled = false;
    scene.add(deep);
    // Vysoké chaluhy kolem stanice sahají až k oknům horního patra a vlní se
    const kelpMat = new T.MeshLambertMaterial({ color: 0xffffff, vertexColors: true, side: T.DoubleSide, emissive: 0x0b2f2c });
    kelpMat.onBeforeCompile = (s) => {
      s.uniforms.uT = time;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          float sway = uT * .7 + instanceMatrix[3].x * .8 + instanceMatrix[3].z * .5;
          transformed.x += (sin(sway - position.y * 3.) + sin(sway * .6)) * position.y * position.y * .7;
          transformed.z += cos(sway * .8 - position.y * 2.5) * position.y * position.y * .6;`);
    };
    {
      const at2 = [], edge = [wx(0), wx(d.W), wz(0), wz(d.D)];
      for (let i = 0; i < 64; i++) {                         // vlastní náhoda (sin), aby se neposunulo ostatní vybavení
        const u = Math.abs(Math.sin(i * 12.9898) * 43758.5) % 1, v = Math.abs(Math.sin(i * 78.233) * 9631.7) % 1, out = 6.5 + v * 9;
        const x = i % 4 === 0 ? edge[0] - out : i % 4 === 1 ? edge[1] + out : edge[0] - 6 + u * (edge[1] - edge[0] + 12);
        const z = i % 4 === 2 ? edge[2] - out : i % 4 === 3 ? edge[3] + out : edge[2] - 6 + u * (edge[3] - edge[2] + 12);
        at2.push([x, z, 7 + v * 6 + u * 2, u * 6]);
      }
      const kelp = new T.InstancedMesh(H9.shapes.kelp(T), kelpMat, at2.length);
      at2.forEach(([x, z, size, turn], i) => {
        tmp.position.set(x, -1.3 + bump(x, z), z); tmp.rotation.set(0, turn, 0); tmp.scale.set(size * 0.16, size, size * 0.16); tmp.updateMatrix();
        kelp.setMatrixAt(i, tmp.matrix);
        kelp.setColorAt(i, new T.Color([0x3f8f6a, 0x5a9a4a, 0x2f7f7a][i % 3]));
      });
      kelp.frustumCulled = false;
      scene.add(kelp);
    }

    // ---------- paprsky světla, plankton ----------
    const rayMat = new T.ShaderMaterial({
      transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending, uniforms: { uT: time },
      vertexShader: 'varying vec2 vUv; varying float vS; void main(){ vUv=uv; vS=modelMatrix[3].x; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: `varying vec2 vUv; varying float vS; uniform float uT;
        void main(){ float a = sin(vUv.x*3.1416)*smoothstep(0.,.7,vUv.y)*smoothstep(1.,.62,vUv.y)*1.25*(.6+.4*sin(uT*.5+vS));   // oba konce do ztracena
        gl_FragColor = vec4(.3,.8,1., a*.075); }`,
    });
    for (let i = 0; i < 16; i++) {
      const ray = new T.Mesh(new T.PlaneGeometry(4 + rnd() * 5, 46), rayMat);
      const a = (i / 16) * Math.PI * 2, r = 42 + rnd() * 14;
      ray.position.set(Math.cos(a) * r, 18, Math.sin(a) * r);
      ray.rotation.set(0, -a + Math.PI / 2, 0.25);
      scene.add(ray);
    }
    const dots = [];
    while (dots.length < 2400 * 3) {
      const x = (rnd() - 0.5) * 120, y = -1 + rnd() * 26, z = (rnd() - 0.5) * 100;
      if (inside(x, z, 1.5) && y < 11) continue;
      dots.push(x, y, z);
    }
    const dotGeo = new T.BufferGeometry();
    dotGeo.setAttribute('position', new T.Float32BufferAttribute(dots, 3));
    const plankton = new T.Points(dotGeo, new T.PointsMaterial({
      color: 0x9fe8ff, size: 0.09, transparent: true, opacity: 0.6, depthWrite: false, blending: T.AdditiveBlending,
    }));
    scene.add(plankton);

    // ---------- ryby ----------
    const fishGeo = H9.shapes.fish(T);
    const fish = [];
    const tank = P(4, 3.5);
    for (let i = 0; i < 150; i++) {
      const kind = i < 14 ? 'tank' : i < 34 ? 'pool' : 'sea';
      const school = Math.floor(i / 9);
      fish.push(kind === 'tank'
        ? { st: 1, cx: tank[0], cz: tank[1], r: 0.6 + rnd() * 1.0, y: 1.2 + rnd() * 2.1, s: 0.22, v: 0.5 + rnd() * 0.5, a: rnd() * 7 }
        : kind === 'pool'
          ? { st: 1, cx: 0, cz: wz(14), r: 2 + rnd() * 3.3, y: 4.35 + rnd() * 0.6, s: 0.24, v: 0.25 + rnd() * 0.25, a: rnd() * 7 }
          : { cx: 0, cz: 0, r: 39 + (school % 5) * 4 + rnd() * 2.5, y: 2 + (school % 4) * 2.6 + rnd() * 1.8, s: 0.35 + rnd() * 0.4, v: (school % 2 ? 1 : -1) * 0.045, a: school * 1.3 + rnd() * 0.22 });
    }
    const fishMesh = new T.InstancedMesh(fishGeo, new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide, emissive: 0x1d3a4a, emissiveIntensity: 0.8 }), fish.length);
    fish.forEach((f, i) => fishMesh.setColorAt(i, new T.Color([0xffb45c, 0x5de8ff, 0xff8fb3, 0xfff07a, 0xb58cff][Math.floor(i / 9) % 5])));
    fishMesh.frustumCulled = false;
    scene.add(fishMesh);

    // ---------- medúzy a obří rejnok ----------
    const jellies = [];
    const jellyShape = H9.shapes.jelly(T, 1);
    for (let i = 0; i < 12; i++) {
      const g = new T.Group(), c = [0xff8fd0, 0x7fd8ff, 0xb58cff][i % 3];
      const bell = new T.Mesh(jellyShape,
        H9.shapes.jellyMaterial(T, c, 0.6));
      const heart = new T.Mesh(G.ball, new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(1.5) }));
      heart.scale.set(0.55, 0.38, 0.55); heart.position.y = 0.35;
      g.add(bell, heart);
      const a = (i / 12) * Math.PI * 2;
      g.position.set(Math.cos(a) * 38, 5, Math.sin(a) * 27);
      g.userData = { y: 4 + rnd() * 6, p: rnd() * 7 };
      scene.add(g);
      jellies.push(g);
    }
    const rayShape = new T.PlaneGeometry(9, 5, 16, 8);
    rayShape.rotateX(-Math.PI / 2);
    {
      const p = rayShape.attributes.position;
      for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) * (1 - Math.abs(p.getX(i)) / 4.9) - Math.abs(p.getX(i)) * 0.12);
    }
    const mantaMat = new T.MeshStandardMaterial({ color: 0x23526e, emissive: 0x0d4a66, roughness: 0.6, side: T.DoubleSide });
    mantaMat.onBeforeCompile = (s) => {
      s.uniforms.uT = time;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y += sin(uT*1.4 - abs(position.x)*.45) * abs(position.x) * .3;');
    };
    const manta = new T.Group();
    manta.add(new T.Mesh(rayShape, mantaMat));
    const mBody = new T.Mesh(G.ballBig, mantaMat); mBody.scale.set(1.6, 0.7, 4); manta.add(mBody);
    const mTail = new T.Mesh(G.cone, mantaMat); mTail.scale.set(0.25, 5, 0.25); mTail.rotation.x = Math.PI / 2; mTail.position.z = 4; manta.add(mTail);
    // Stejný materiál jako M.alive, ale vlastní: když jeden materiál kreslí InstancedMesh i obyčejný díl,
    // three.js mu při každém přepnutí znovu hledá program (drahé na slabém procesoru)
    const aliveSolo = M.alive.clone();
    for (let i = 0; i < 8; i++) {
      const s = new T.Mesh(G.ball, aliveSolo);
      s.scale.setScalar(0.14); s.position.set(i % 2 ? 0.45 : -0.45, -0.25, -1.4 + i * 0.4);
      manta.add(s);
    }
    H9.mergeByMat(T, manta);
    scene.add(manta);

    // ---------- hologram nad sonarem, výtah ----------
    const holo = new T.Group();
    const holoMat = new T.MeshBasicMaterial({ color: 0x5de8ff, wireframe: true, transparent: true, opacity: 0.5 });
    const globe = new T.Mesh(new T.IcosahedronGeometry(0.6, 2), holoMat);
    holo.add(globe, new T.Mesh(new T.TorusGeometry(0.9, 0.012, 6, 60), holoMat));
    holo.position.set(wx(15), 7.8, wz(3.4));
    holo.children[1].rotation.x = Math.PI / 2;
    groups.base.add(holo);

    const padGeo = new T.CylinderGeometry(0.98, 0.98, 0.12, 24), padRing = new T.TorusGeometry(0.85, 0.03, 8, 32);
    const padMetal = M.metal.clone();                       // vlastní kopie kovu, důvod viz aliveSolo
    padMetal.onBeforeCompile = M.metal.onBeforeCompile;
    const padMat = new T.MeshBasicMaterial({ color: new T.Color(0x7fe8ff).multiplyScalar(1.6) });
    const makePads = (target) => [0, 6].map((y) => {
      const m = new T.Mesh(padGeo, padMetal);
      m.position.set(d.LIFT.x, y - 0.06, d.LIFT.z);
      const r = new T.Mesh(padRing, padMat);
      r.rotation.x = Math.PI / 2; r.position.y = 0.08;
      m.add(r);
      target.add(m);
      return m;
    });
    const baseLamps = lamps.length;
    const basePads = makePads(groups.base);
    let liftPads = basePads, flood = baseFlood, floodBase = 0, builtKey = '';
    const noPads = [];

    // Postaví vlastní mapu z data.js (po d.load). Pro výchozí mapu jen ukáže výchozí stanici.
    function loadMap() {
      if (builtKey === d.mapKey) return;
      builtKey = d.mapKey;
      // úklid předchozí vlastní mapy (geometrie a materiály jsou sdílené, jen instance se zahodí)
      for (const o of groups.custom.children.slice()) {
        groups.custom.remove(o);
        if (o.isInstancedMesh) o.dispose();
      }
      lidGeos.forEach((geo) => geo.dispose());
      lidGeos = [];
      ownGeos.forEach(H9.unshareGeo);
      ownGeos = [];
      lamps.length = baseLamps;
      const custom = !!d.mapKey;
      groups.base.visible = !custom;
      if (!custom) { hatchLids = baseLids; liftPads = basePads; flood = baseFlood; floodBase = 0; return; }
      parts = new Map();
      buildShell(true);
      consoles(true);
      hatchLids = gear(true, groups.custom);
      flush();
      liftPads = d.LIFT ? makePads(groups.custom) : noPads;
      // Voda při zaplavení: po buňkách místnosti s opravou zaplavení
      flood = new T.Group();
      flood.visible = false;
      const fa = d.FLOOD_AREA && d.byId[d.FLOOD_AREA];
      if (fa) {
        floodBase = d.baseY(fa.level);
        const L = fa.level;
        for (let z = fa.z0; z < fa.z1; z++) for (let x = fa.x0; x < fa.x1; x++) {
          if (d.cell(L, x, z) !== fa.id) continue;
          const w = new T.Mesh(G.box, floodMat);
          w.scale.set(d.CELL, 1, d.CELL);
          w.position.set(wx(x + 0.5), 0, wz(z + 0.5));
          flood.add(w);
        }
      }
      groups.custom.add(flood);
      poolT = 0;
    }

    // ---------- osvětlení ----------
    // Tlumené modré světlo moře všude, teplé světlo jen pod lampami. Rozdíl dělá hloubku.
    const hemi = new T.HemisphereLight(0x9fd4ea, 0x24414d, 1.3);
    scene.add(hemi);
    const sun = new T.DirectionalLight(0x8fe6ff, 0.55);
    sun.position.set(12, 40, 18);
    scene.add(sun);
    // Čtyři skutečná světla se přesouvají k lampám, které jsou nejblíž kameře.
    const pool = [];
    for (let i = 0; i < 4; i++) {
      const l = new T.PointLight(0xffffff, 0, 17, 1.6);
      scene.add(l);
      pool.push({ light: l, lamp: null });
    }
    let poolT = 0, power = 1, active = 'station', bright = 1;

    // ---------- bubliny ----------
    const bubbles = [];
    const bubbleMesh = new T.InstancedMesh(G.ball, new T.MeshStandardMaterial({
      color: 0xc9f6ff, transparent: true, opacity: 0.55, roughness: 0.05, emissive: 0x3aa8c8, emissiveIntensity: 0.6,
    }), 120);
    bubbleMesh.frustumCulled = false;
    scene.add(bubbleMesh);
    const emitters = [];

    // Ukazatel opravy při sabotáži: červená šipka nad pultem a kruh kolem něj.
    // Kreslí se přes stěny (depthTest: false), aby šel najít odkudkoli, a svítí i ve tmě.
    const beacon = new T.Group(), beaconArrow = new T.Group();
    {
      const mat = new T.MeshBasicMaterial({ color: 0xff5a4a, transparent: true, opacity: 0.85, depthTest: false, depthWrite: false });
      const head = new T.Mesh(new T.ConeGeometry(0.45, 0.7, 4), mat);
      head.rotation.x = Math.PI; head.position.y = 0.35;
      const shaft = new T.Mesh(new T.BoxGeometry(0.22, 0.7, 0.22), mat);
      shaft.position.y = 1.0;
      beaconArrow.add(head, shaft);
      const ring = new T.Mesh(new T.TorusGeometry(1.1, 0.07, 6, 32), mat);
      ring.rotation.x = Math.PI / 2;
      beacon.add(beaconArrow, ring);
      beacon.userData.ring = ring;
      beacon.traverse((o) => { o.renderOrder = 999; o.frustumCulled = false; });
      beacon.visible = false;
      groups.station.add(beacon);                            // v přípravně se nikdy neukáže
    }

    // Svítící šipky na podlaze, které vedou k opravě (červené) nebo k vybranému úkolu (zlaté) (přes zdi nejsou vidět, jen na cestě)
    const TRAIL_MAX = 60;
    const chevron = new T.Shape();
    [[0, 0.42], [0.42, 0], [0.42, -0.22], [0, 0.18], [-0.42, -0.22], [-0.42, 0]].forEach(([x, y], i) => (i ? chevron.lineTo(x, y) : chevron.moveTo(x, y)));
    const trail = new T.InstancedMesh(new T.ShapeGeometry(chevron).rotateX(-Math.PI / 2),
      new T.MeshBasicMaterial({ color: 0xff5a4a, transparent: true, opacity: 0.9, depthWrite: false }), TRAIL_MAX);
    trail.count = 0;
    trail.visible = false;                                   // prázdný InstancedMesh by stál kreslení i tak
    trail.frustumCulled = false;
    trail.renderOrder = 6;
    groups.station.add(trail);
    let trailPts = [];

    const world = {
      M, G, lampCount: lamps.length, bubbleMat: bubbleMesh.material,
      // Postaví kulisu ze stejných dílů a povrchů do cizí skupiny (scéna po zhasnutí, cutscene.js)
      stage(group, build) { const was = zone; groups.stage = group; zone = 'stage'; build(add); flush(); zone = was; },
      // Podle právě postavené mapy (výchozí nebo vlastní)
      get liftPads() { return liftPads; },
      get flood() { return flood; },
      get floodBase() { return floodBase; },
      get hatchLids() { return hatchLids; },
      loadMap() { loadMap(); for (const p of pool) { p.lamp = null; p.light.intensity = 0; } },
      // Body cesty k opravě nebo k úkolu [{ x, y, z, yaw }] a barva šipek, nebo prázdné pole
      get trailCount() { return trail.count; },
      setTrail(pts, color = 0xff5a4a) { trail.material.color.setHex(color); trailPts = pts.slice(0, TRAIL_MAX); trail.count = trailPts.length; trail.visible = trail.count > 0; },
      // Kde opravit sabotáž ({ level, px, pz } z data.FIXES), nebo null
      setBeacon(p) {
        beacon.visible = !!p;
        if (p) beacon.position.set(p.px, d.baseY(p.level), p.pz);
      },
      // Pootevřené poklopy: množina čísel průlezů, ve kterých někdo je
      setVents(open) { hatchLids.forEach((l, i) => { l.userData.want = open.has(i) ? 1 : 0; }); },
      blackout: false,
      // 'station' = kolo, 'lobby' = světlejší mělčina s přípravnou
      setZone(name) {
        if (active === name) return;
        active = name;
        poolT = 0;
        bright = name === 'lobby' ? 1.25 : 1;
        groups.station.visible = name === 'station';
        groups.lobby.visible = name === 'lobby';
        const c = name === 'lobby' ? 0x0a5874 : 0x04293f;
        scene.background.setHex(c);
        scene.fog.color.setHex(c);
      },
      bubble(x, y, z, seconds) { emitters.push({ x, y, z, t: seconds, next: 0 }); },
      update(dt, cam) {
        time.value += dt;
        const t = time.value;
        power += ((world.blackout ? 0.04 : 1) - power) * Math.min(1, dt * 5);
        M.glow.color.setScalar(power);
        M.screen.color.setScalar(power);
        hemi.intensity = (0.7 + 0.22 * power) * bright;                 // 0.7 = výpadek proudu, ať není větší tma než dřív (skla už nesvítí)
        sun.intensity = 0.15 + 0.2 * power;
        turbine.rotation.y += dt * (0.3 + power * 2.2);
        holo.rotation.y = t * 0.5;
        holo.visible = power > 0.4;
        if (trailPts.length) {                                // šipky „běží“ směrem k opravě
          trailPts.forEach((p, i) => {
            const k = 0.75 + 0.35 * Math.max(0, Math.sin(t * 6 - i * 0.7));
            tmp.position.set(p.x, p.y, p.z); tmp.rotation.set(0, p.yaw, 0); tmp.scale.set(k, 1, k);
            tmp.updateMatrix();
            trail.setMatrixAt(i, tmp.matrix);
          });
          trail.instanceMatrix.needsUpdate = true;
        }
        if (beacon.visible) {
          beaconArrow.position.y = 2.7 + Math.sin(t * 4) * 0.25;
          beaconArrow.rotation.y = t * 1.5;
          const r = 1 + (t * 0.8) % 1 * 0.5;
          beacon.userData.ring.scale.set(r, r, r);
          beacon.userData.ring.position.y = 0.05;
        }
        deep.position.copy(cam);
        plankton.position.y = Math.sin(t * 0.15) * 0.8;
        plankton.position.x = Math.sin(t * 0.1) * 0.8;

        poolT -= dt;
        if (poolT <= 0) {
          poolT = 0.25;
          const score = (l) => Math.hypot(l.x - cam.x, (l.y - cam.y) * 2.2, l.z - cam.z);
          const want = active === 'station' && builtKey ? 'custom' : active;
          const best = lamps.filter((l) => l.zone === want).sort((a, b) => score(a) - score(b)).slice(0, pool.length);
          const free = pool.filter((p) => !best.includes(p.lamp));
          for (const p of free) if (p.lamp && p.lamp.zone !== want) p.lamp = null;
          for (const l of best) {
            if (pool.some((p) => p.lamp === l)) continue;
            const p = free.pop();
            p.lamp = l; p.light.intensity = 0;
            p.light.position.set(l.x, l.y, l.z);
            p.light.color.copy(l.color);
          }
        }
        for (const p of pool) p.light.intensity += (30 * power - p.light.intensity) * Math.min(1, dt * 5);
        for (const l of hatchLids) {
          const u = l.userData;
          u.open += (u.want - u.open) * Math.min(1, dt * 6);
          l.rotation.z = u.s * u.open * (0.45 + Math.sin(t * 7) * 0.03 * u.want);
        }

        fish.forEach((f, i) => {
          const a = f.a + t * f.v, dir = Math.sign(f.v);
          tmp.position.set(f.cx + Math.cos(a) * f.r, f.y + Math.sin(t + i) * 0.12, f.cz + Math.sin(a) * f.r * (f.r > 20 ? 0.78 : 1));
          tmp.rotation.set(0, -a - (dir * Math.PI) / 2 + Math.sin(t * 7 + i) * 0.18, 0);
          tmp.scale.setScalar(f.st && (active !== 'station' || builtKey) ? 0.0001 : f.s);   // akvárium a šachta jsou jen ve výchozí stanici
          tmp.updateMatrix();
          fishMesh.setMatrixAt(i, tmp.matrix);
        });
        fishMesh.instanceMatrix.needsUpdate = true;
        for (const j of jellies) {
          const pulse = Math.sin(t * 1.6 + j.userData.p);
          j.position.y = j.userData.y + Math.sin(t * 0.4 + j.userData.p) * 1.4;
          j.visible = Math.hypot(j.position.x - cam.x, j.position.z - cam.z) < 42;
          j.scale.set(1 - pulse * 0.09, 1 + pulse * 0.09, 1 - pulse * 0.09);
        }
        const ma = t * 0.07;
        manta.position.set(Math.cos(ma) * 24, 15 + Math.sin(t * 0.25) * 1.5, Math.sin(ma) * 18);
        manta.rotation.y = -ma + Math.PI;

        for (let i = emitters.length - 1; i >= 0; i--) {
          const e = emitters[i];
          e.t -= dt; e.next -= dt;
          if (e.next <= 0 && bubbles.length < 120) {
            e.next = 0.07;
            bubbles.push({ x: e.x + (Math.random() - 0.5) * 0.5, y: e.y, z: e.z + (Math.random() - 0.5) * 0.5, s: 0.05 + Math.random() * 0.13, life: 2 });
          }
          if (e.t <= 0) emitters.splice(i, 1);
        }
        for (let i = bubbles.length - 1; i >= 0; i--) {
          const b = bubbles[i];
          b.life -= dt; b.y += dt * 1.1; b.x += Math.sin(t * 5 + i) * dt * 0.25;
          if (b.life <= 0) bubbles.splice(i, 1);
        }
        bubbles.forEach((b, i) => {
          tmp.position.set(b.x, b.y, b.z); tmp.rotation.set(0, 0, 0); tmp.scale.setScalar(b.s * Math.min(1, b.life * 2));
          tmp.updateMatrix();
          bubbleMesh.setMatrixAt(i, tmp.matrix);
        });
        bubbleMesh.count = bubbles.length;
        bubbleMesh.visible = bubbles.length > 0;
        if (bubbles.length) bubbleMesh.instanceMatrix.needsUpdate = true;
      },
    };
    groups.lobby.visible = false;
    return world;
  };
})();
