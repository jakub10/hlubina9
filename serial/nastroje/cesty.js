// Cesty robotů pro seriál: použije hledání cest přímo ze hry (js/data.js).
// Čte ze standardního vstupu JSON [{from:{level,x,z}, to:{level,x,z}}, ...]
// a vypíše [[{x,y,z,L}, ...], ...] – body po půl metru i s výškou na rampách.
const path = require('path');
const d = require(path.join(__dirname, '..', '..', 'js', 'data.js'));
d.buildNav();

const STEP = 0.5;

// Výška a patro bodu mezi dvěma body cesty
function spot(a, b, f) {
  const x = a.x + (b.x - a.x) * f, z = a.z + (b.z - a.z) * f;
  for (const L of [a.level, b.level]) {
    if (d.isRamp(d.areaAt(L, x, z))) {
      const y = d.heightAt(L, x, z);
      return { x, z, y, L: y > 3 ? 1 : 0 };
    }
  }
  const L = f < 0.5 ? a.level : b.level;
  return { x, z, y: d.baseY(L), L };
}

function route(from, to) {
  const p = d.findPath(from, to);
  if (!p) return null;
  const pts = [from, ...p];
  const out = [{ x: from.x, z: from.z, y: d.heightAt(from.level, from.x, from.z), L: from.level }];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const n = Math.max(1, Math.ceil(len / STEP));
    for (let k = 1; k <= n; k++) out.push(spot(a, b, k / n));
  }
  // konec cesty má přesně patro cíle
  const last = out[out.length - 1];
  last.L = to.level; last.y = d.heightAt(to.level, to.x, to.z);
  return out.map((q) => ({ x: +q.x.toFixed(3), y: +q.y.toFixed(3), z: +q.z.toFixed(3), L: q.L }));
}

let inp = '';
process.stdin.on('data', (c) => (inp += c));
process.stdin.on('end', () => {
  const req = JSON.parse(inp);
  process.stdout.write(JSON.stringify(req.map((r) => route(r.from, r.to))));
});
