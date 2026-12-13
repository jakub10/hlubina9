// HLUBINA 9 – společné tvary: zaoblené díly robotů a nepravidelné tvary z přírody.
// Používá je world.js, sea.js a robots.js. Všechno jsou vlastní tvary počítané kódem.
(function () {
  'use strict';
  const H9 = window.H9;

  const shapes = {
    // Vlastní náhoda, aby tvary vypadaly u všech hráčů stejně
    random(seed) { let s = seed; return () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; },

    // Ohnutá trubka proměnlivé tloušťky (větev korálu, chapadlo, noha). pts = [[x, y, z]…],
    // radius(t) = poloměr od začátku (0) do konce (1).
    tube(T, pts, radius, seg = 8, radial = 7) {
      const curve = new T.CatmullRomCurve3(pts.map((p) => new T.Vector3(...p)));
      const geo = new T.TubeGeometry(curve, seg, 1, radial), p = geo.attributes.position, n = geo.attributes.normal;
      for (let i = 0; i < p.count; i++) {
        const r = radius(Math.floor(i / (radial + 1)) / seg) - 1;
        p.setXYZ(i, p.getX(i) + n.getX(i) * r, p.getY(i) + n.getY(i) * r, p.getZ(i) + n.getZ(i) * r);
      }
      return geo;
    },

    // Poloměr šestiúhelníku s oblými rohy v daném úhlu (roh = 1)
    hex(angle) {
      const s = Math.PI / 3, a = ((angle % s) + s) % s - s / 2, f = Math.cos(s / 2) / Math.cos(a), k = 55;
      return -Math.log(Math.exp(-k * f) + Math.exp(-k * 0.965)) / k;
    },
    // Otáčený tvar (soustruh) se šestihranným průřezem a oblými hranami. profile = [[poloměr, výška]…] odspodu
    hexLathe(T, profile, seg = 36) {
      const geo = new T.LatheGeometry(profile.map(([r, y]) => new T.Vector2(r, y)), seg), p = geo.attributes.position, m = profile.length;
      for (let i = 0; i < p.count; i++) {
        const f = shapes.hex(Math.floor(i / m) / seg * Math.PI * 2);
        p.setX(i, p.getX(i) * f); p.setZ(i, p.getZ(i) * f);
      }
      geo.computeVertexNormals();
      const n = geo.attributes.normal;                       // začátek a konec kruhu jsou stejné místo, ať není vidět šev
      for (let j = 0; j < m; j++) {
        const e = seg * m + j, v = new T.Vector3(n.getX(j) + n.getX(e), n.getY(j) + n.getY(e), n.getZ(j) + n.getZ(e)).normalize();
        n.setXYZ(j, v.x, v.y, v.z); n.setXYZ(e, v.x, v.y, v.z);
      }
      return geo;
    },

    // Barva podél tvaru (násobí barvu materiálu): shade(x, y, z) → jas, nebo [r, g, b]
    paint(T, geo, shade) {
      const p = geo.attributes.position, c = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) {
        const v = shade(p.getX(i), p.getY(i), p.getZ(i));
        c.set(Array.isArray(v) ? v : [v, v, v], i * 3);
      }
      geo.setAttribute('color', new T.BufferAttribute(c, 3));
      return geo;
    },

    // ---------- příroda (výška 1, roste od y = 0) ----------
    // Rovný list. Ohyb, zkroucení a zoubky mu dá až grafika (leafMaterial), každému jiné.
    leaf(T) {
      const geo = new T.PlaneGeometry(1, 1, 4, 12).translate(0, 0.5, 0), p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const t = p.getY(i), w = Math.pow(Math.sin(Math.PI * Math.pow(Math.min(0.999, t * 0.97 + 0.03), 0.75)), 0.8);
        p.setXYZ(i, p.getX(i) * w, t, Math.abs(p.getX(i)) * w * 0.16);                 // přeložený podél středu
      }
      geo.computeVertexNormals();
      return geo;
    },
    leafMaterial(T, time) {
      const mat = new T.MeshStandardMaterial({ roughness: 0.55, metalness: 0, side: T.DoubleSide });
      mat.defines = { USE_UV: '' };
      mat.onBeforeCompile = (s) => {
        s.uniforms.uT = time;
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT; varying vec3 vLeaf;')
          .replace('#include <begin_vertex>', `#include <begin_vertex>
            #ifdef USE_INSTANCING
              vec3 at = instanceMatrix[3].xyz + instanceMatrix[1].xyz * 3.1;
            #else
              vec3 at = vec3(0.);
            #endif
            vec3 h = fract(sin(vec3(dot(at, vec3(12.9, 78.2, 37.7)), dot(at, vec3(39.3, 11.1, 83.1)), dot(at, vec3(73.1, 52.2, 9.1)))) * 4375.5);
            float lt = position.y, side = position.x;
            float lobes = h.z > .62 ? .62 + .38 * abs(sin(lt * 15. + h.x * 3.)) : .93 + .07 * sin(lt * 23. + h.y * 6. + side * 5.);
            transformed.x = side * lobes * (.75 + h.y * .6) + (h.x - .5) * 1.5 * lt * lt + sin(uT * .9 + h.z * 6.3) * .1 * lt * lt;
            transformed.z += (h.y * .55 - .12) * lt * lt + sin(lt * 11. + h.x * 6.3) * side * .12;
            vLeaf = vec3(uv, h.x);`);
        s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLeaf;')
          .replace('#include <color_fragment>', `#include <color_fragment>
            float mid = abs(vLeaf.x - .5), vein = smoothstep(.035, .0, mid);
            float ribs = smoothstep(.25, .0, abs(fract(vLeaf.y * 9. - mid * 3.) - .5)) * .16;
            diffuseColor.rgb *= mix(.22, .72, smoothstep(0., .75, vLeaf.y)) * (1. - ribs) + vein * .1 * diffuseColor.g;
            float dry = smoothstep(.72, 1., vLeaf.y + mid * .5 + sin(vLeaf.y * 31. + vLeaf.z * 40.) * .06) * step(.45, vLeaf.z);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.24, .17, .05), dry * .65);`);
      };
      return mat;
    },
    // Dva druhy korálu: 0 = rozvětvený keř, 1 = trs trubic. far = jednodušší tvar na mořské dno
    coral(T, kind, far = false) {
      const r = shapes.random(kind ? 771 : 342), list = [];
      if (kind) {
        for (let i = 0; i < 6; i++) {
          const a = i * 2.4 + r(), d = i ? 0.1 + r() * 0.13 : 0, h = i ? 0.4 + r() * 0.45 : 1, lean = 0.04 + r() * 0.12, w = 0.034 + r() * 0.018;
          const X = Math.cos(a), Z = Math.sin(a);
          list.push(shapes.tube(T, [[X * d * 0.5, 0, Z * d * 0.5], [X * d, h * 0.45, Z * d], [X * (d + lean), h, Z * (d + lean)]],
            (t) => w * (0.8 + t * 0.35 + Math.sin(t * 17 + i) * 0.07) * Math.sqrt(Math.max(0.0004, 1 - Math.pow(Math.max(0, (t - 0.8) / 0.2), 2))), far ? 6 : 20, far ? 5 : 10));   // nahoře oblé zakončení
        }
      } else {
        const grow = (from, dir, len, w, depth) => {
          const to = [0, 1, 2].map((k) => from[k] + dir[k] * len);
          const mid = [0, 1, 2].map((k) => (from[k] + to[k]) / 2 + (r() - 0.5) * len * 0.28);
          list.push(shapes.tube(T, [from, mid, to], (t) => w * (1 - t * (depth > 1 ? 0.85 : 0.35)) + 0.004, far ? 2 : 7, far ? 4 : 8));
          if (depth > 1) return;
          const n = depth ? 2 : 4;
          for (let i = 0; i < n; i++) {
            const a = (i / n) * Math.PI * 2 + r() * 1.2, out = 0.45 + r() * 0.4;
            const v = new T.Vector3(dir[0] + Math.cos(a) * out, dir[1] * 0.8 + 0.25, dir[2] + Math.sin(a) * out).normalize();
            grow(i % 2 ? mid : to, [v.x, v.y, v.z], len * (0.6 + r() * 0.35), w * 0.6, depth + 1);
          }
        };
        grow([0, 0, 0], [0, 1, 0], 0.42, 0.06, 0);
      }
      const geo = H9.merge(list);
      return shapes.paint(T, geo, (x, y) => 0.3 + Math.min(1, Math.max(0, y)) * 0.75);
    },
    // Korál odráží světlo a sám trochu svítí svou barvou
    coralMaterial(T) {
      const mat = new T.MeshLambertMaterial({ vertexColors: true });
      mat.onBeforeCompile = (s) => {
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vCor;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvCor = position;');
        s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vCor;')
          .replace('#include <color_fragment>', `#include <color_fragment>
            vec3 q = vCor * 95. + sin(vCor.zxy * 31.) * 1.4;                         // póry a hrbolky
            float pore = sin(q.x) * sin(q.y) * sin(q.z), patch1 = sin(vCor.x * 19. + vCor.y * 8.) * sin(vCor.z * 23. - vCor.y * 11.);
            diffuseColor.rgb *= .72 + .2 * patch1 - .34 * smoothstep(.1, .55, pore) + .22 * smoothstep(.15, .6, -pore);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(.35, .45, .2))), .22);`)
          .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * .38;');
      };
      return mat;
    },
    // Balvan: koule zprohýbaná několika vlnami, pokaždé otočená jinak
    rock(T) {
      const geo = new T.SphereGeometry(0.5, 16, 11), p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
        const f = 1 + 0.16 * Math.sin(x * 7 + 1) * Math.cos(z * 6) + 0.12 * Math.sin(y * 9 + x * 5) + 0.07 * Math.sin(z * 15 + y * 11) + 0.05 * Math.cos(x * 21 - z * 13);
        p.setXYZ(i, x * f, y * f * 0.9, z * f);
      }
      geo.computeVertexNormals();
      return geo;
    },
    // Medúza: zvonec s vlnitým okrajem a zvlněná chapadla různé délky. R = poloměr zvonce
    jelly(T, R, n = 8, seed = 5) {
      const r = shapes.random(seed), bell = new T.SphereGeometry(R, 32, 12, 0, Math.PI * 2, 0, Math.PI * 0.56), p = bell.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i), low = Math.max(0, 1 - y / R);
        const w = 1 + Math.cos(Math.atan2(z, x) * 8) * 0.07 * low * low;
        p.setXYZ(i, x * w, y * 0.82 + Math.sin(Math.atan2(z, x) * 8) * 0.05 * R * low * low, z * w);
      }
      bell.computeVertexNormals();
      const list = [bell];
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2 + r() * 0.4, d = R * (0.25 + r() * 0.5), len = R * (1.4 + r() * 1.6), X = Math.cos(a) * d, Z = Math.sin(a) * d;
        const pts = Array.from({ length: 6 }, (_, i) => [X + Math.sin(i * 1.5 + k) * R * 0.13, R * 0.1 - len * i / 5, Z + Math.cos(i * 1.7 + k * 2) * R * 0.13]);
        list.push(shapes.tube(T, pts, (t) => R * 0.045 * (1 - t * 0.8), 10, 5));
      }
      return H9.merge(list);
    },
    // Průsvitná kůže: proti okraji je vidět víc, uprostřed skoro nic
    jellyMaterial(T, color, opacity) {
      const mat = new T.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: 0.45, transparent: true, opacity, side: T.DoubleSide, depthWrite: false });
      mat.onBeforeCompile = (s) => {
        s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `float rim = 1. - abs(dot(normal, normalize(vViewPosition)));
          diffuseColor.a *= .45 + rim * rim * 1.5;
          outgoingLight *= .8 + rim * .7;
          #include <opaque_fragment>`);
      };
      return mat;
    },
  };
  H9.shapes = shapes;
})();
