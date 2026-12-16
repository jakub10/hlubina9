// Měření výkonu: spustí hru ve vlastním Chromu na pozadí a změří, jak rychle se kreslí.
//   node tools/vykon.js                      změří tuhle složku
//   node tools/vykon.js C:\cesta\k\zaloze    změří jinou verzi (na porovnání)
//   node tools/vykon.js . C:\obrazky         navíc uloží obrázek každého místa
// Chrome běží s vlastním dočasným profilem, takže se nedotkne tvého Chromu ani přihlášení.
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
const { spawn } = require('child_process');

const root = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const shots = process.argv[3] ? path.resolve(process.argv[3]) : null;
const CHROME = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find((f) => f && fs.existsSync(f));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.jpg': 'image/jpeg', '.webp': 'image/webp' };
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));

// Místa, kde se měří: [název, patro, buňka x, buňka z, natočení, sklon]
const PLACES = [
  ['Můstek', 1, 15, 17.5, 0, -0.1], ['Skleník', 1, 6.5, 6, 0.7, -0.1], ['Dok', 1, 23, 7, -0.8, -0.1],
  ['Akvárium', 0, 7, 6, 0.8, -0.1], ['Generátor', 0, 23.5, 12.5, -2.3, -0.1], ['Tunel', 0, 9, 14, -1.57, 0],
];

// Počítadlo vykreslovacích volání (vloží se do stránky dřív než hra)
const COUNTER = `(() => {
  const P = WebGL2RenderingContext.prototype; window.__draws = 0; window.__tris = 0;
  const count = (name, tris) => { const old = P[name]; P[name] = function (...a) { window.__draws++; window.__tris += tris(a); return old.apply(this, a); }; };
  count('drawElements', (a) => a[0] === 4 ? a[1] / 3 : 0); count('drawArrays', (a) => a[0] === 4 ? a[2] / 3 : 0);
  count('drawElementsInstanced', (a) => a[0] === 4 ? a[1] / 3 * a[4] : 0); count('drawArraysInstanced', (a) => a[0] === 4 ? a[2] / 3 * a[3] : 0);
  window.__gaps = []; let last = 0;
  const tick = (t) => { if (last) window.__gaps.push(t - last); last = t; requestAnimationFrame(tick); }; requestAnimationFrame(tick);
})()`;

// Změří jedno místo přímo ve stránce. finish = počkat, až grafika opravdu dokreslí.
function measure(level, x, z, yaw, pitch, quality, frames) {
  const D = H9.debug, d = H9.data, gl = document.getElementById('view').getContext('webgl2'), px = new Uint8Array(4);
  D.lockQuality(quality);
  const me = D.me;
  me.level = level; me.x = d.wx(x); me.z = d.wz(z);
  D.look(yaw, pitch);
  // Roboti stojí v řadě před kamerou, aby byli vždy vidět stejně
  [...D.ents.values()].forEach((q, i) => {
    const a = yaw + (i % 5 - 2) * 0.22, r = 3 + (i % 3) * 1.1;
    q.tx = q.x = me.x - Math.sin(a) * r; q.tz = q.z = me.z - Math.cos(a) * r; q.ty = q.y = d.baseY(level); q.tyaw = q.yaw = a + Math.PI; q.level = level;
  });
  const finish = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
  for (let i = 0; i < 12; i++) D.frame(40);                    // rozsvítit světla, zahřát
  finish();
  window.__draws = window.__tris = 0;
  let cpu = 0;
  const t0 = performance.now();
  for (let i = 0; i < frames; i++) { const a = performance.now(); D.frame(16); cpu += performance.now() - a; finish(); }
  const ms = (performance.now() - t0) / frames;
  return { ms, cpu: cpu / frames, draws: window.__draws / frames, tris: window.__tris / frames };
}

async function main() {
  if (!CHROME) throw new Error('Nenašel jsem Chrome ani Edge (nastav CHROME_PATH).');
  const srv = http.createServer((req, res) => {
    const file = path.normalize(path.join(root, decodeURIComponent(req.url.split('?')[0])));
    if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  const profile = path.join(os.tmpdir(), 'hlubina9-mereni');
  fs.mkdirSync(profile, { recursive: true });
  fs.rmSync(path.join(profile, 'DevToolsActivePort'), { force: true });
  const chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + profile, '--no-first-run', '--mute-audio',
    '--window-size=1366,768', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--disable-background-timer-throttling', 'about:blank'], { stdio: 'ignore' });
  try {
    let port = 0;
    for (let i = 0; i < 100 && !port; i++) { await wait(200); try { port = Number(fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]); } catch (e) { /* ještě ne */ } }
    if (!port) throw new Error('Chrome se nespustil.');
    const page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === 'page');
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((ok, bad) => { ws.onopen = ok; ws.onerror = bad; });
    let n = 0; const calls = new Map(), errors = [];
    ws.onmessage = (e) => {
      const m = JSON.parse(e.data);
      if (m.id) { const c = calls.get(m.id); calls.delete(m.id); if (m.error) c.bad(new Error(m.error.message)); else c.ok(m.result); }
      else if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
      else if (m.method === 'Runtime.consoleAPICalled' && /error|warning/.test(m.params.type)) errors.push(m.params.args.map((a) => a.value || a.description).join(' ').slice(0, 400));
    };
    const cdp = (method, params = {}) => new Promise((ok, bad) => { calls.set(++n, { ok, bad }); ws.send(JSON.stringify({ id: n, method, params })); });
    const run = async (expression) => {
      const r = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    };
    const until = async (expression, ms = 60000) => { const t = Date.now(); while (!(await run(expression))) { if (Date.now() - t > ms) throw new Error('Nedočkal jsem se: ' + expression); await wait(50); } return Date.now() - t; };
    const shot = async (name) => {
      if (!shots) return;
      await wait(1500);                                      // ať se stihnou rozsvítit lampy
      fs.mkdirSync(shots, { recursive: true });
      const r = await cdp('Page.captureScreenshot', { format: 'jpeg', quality: 85 });
      fs.writeFileSync(path.join(shots, name + '.jpg'), Buffer.from(r.data, 'base64'));
    };
    await cdp('Page.enable'); await cdp('Runtime.enable');
    await cdp('Emulation.setDeviceMetricsOverride', { width: 1366, height: 768, deviceScaleFactor: 1, mobile: false });
    await cdp('Page.addScriptToEvaluateOnNewDocument', { source: COUNTER });
    const t0 = Date.now();
    await cdp('Page.navigate', { url: `http://127.0.0.1:${srv.address().port}/index.html#debug` });
    await until('!!(window.H9 && H9.debug)');
    console.log('Složka: ' + root);
    console.log('Načtení hry: ' + (Date.now() - t0) + ' ms');
    const gpu = await run(`(() => { const g = document.getElementById('view').getContext('webgl2'); if (!g) return ''; const e = g.getExtension('WEBGL_debug_renderer_info'); return (e && g.getParameter(e.UNMASKED_RENDERER_WEBGL)) || 'GPU neuvedeno'; })()`);
    if (!gpu) throw new Error('Prohlížeč nemá WebGL2, výkon tu nejde změřit.');
    console.log('Grafika: ' + gpu);
    await wait(1500);
    await run(`document.getElementById('name').value = 'Tester'; document.getElementById('solo').click()`);
    await until('!!(H9.debug.S && H9.debug.F)');
    await wait(2500);
    await run(`H9.debug.room.setSettings({ maxPlayers: 10, fillTo: 10 })`);
    const hitch = async (name, start, ms) => {
      await run('window.__gaps.length = 0; ' + start);
      await wait(ms);
      const g = await run('window.__gaps');
      const sum = g.reduce((a, b) => a + b, 0);
      console.log(name + ': nejdelší zásek ' + Math.round(Math.max(...g)) + ' ms, součet záseků nad 100 ms ' + Math.round(g.filter((v) => v > 100).reduce((a, b) => a + b, 0)) + ' ms, průměr ' + (g.length * 1000 / sum).toFixed(1) + ' FPS');
    };
    await hitch('Přípravna', '0', 4000);
    await shot('pripravna');
    // Stejná náhoda pro všechny verze: stejní roboti i role
    await hitch('Start kola (6 s)', `{ let s = 5; H9.debug.room.rng = () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; } H9.debug.room.startNow()`, 6000);
    await until('H9.debug.S.phase === "game"');
    // Čas kola se zastaví, aby se měřilo pořád to samé
    await run(`H9.debug.room.tick = () => {}; document.querySelectorAll('#reveal,#zapped').forEach((e) => { e.hidden = true; })`);
    console.log('\nmísto        | se září: ms   FPS  JS ms  kreslení | bez záře: ms   FPS  JS ms  kreslení  trojúhelníky');
    const total = [0, 0, 0, 0];
    for (const [name, ...at] of PLACES) {
      const a = await run(`(${measure})(${at.join()}, 1, 30)`);
      await shot(name + '-zare');
      const b = await run(`(${measure})(${at.join()}, 3, 30)`);
      [a.ms, a.draws, b.ms, b.draws].forEach((v, i) => { total[i] += v / PLACES.length; });
      const row = (m) => [m.ms.toFixed(1).padStart(6), (1000 / m.ms).toFixed(0).padStart(5), m.cpu.toFixed(1).padStart(6), m.draws.toFixed(0).padStart(6)].join(' ');
      console.log(name.padEnd(12) + ' |      ' + row(a) + '     |       ' + row(b) + '      ' + Math.round(b.tris / 1000) + ' tis.');
    }
    console.log('průměr: se září ' + total[0].toFixed(1) + ' ms a ' + total[1].toFixed(0) + ' kreslení, bez záře ' + total[2].toFixed(1) + ' ms a ' + total[3].toFixed(0) + ' kreslení');
    console.log(errors.length ? 'Chyby ve stránce:\n  ' + [...new Set(errors)].join('\n  ') : 'Chyby ve stránce: žádné');
    // Chrome na Browser.close někdy neodpoví, proto se čeká nejvýš 3 s a pak se ukončí natvrdo (finally)
    try { await Promise.race([cdp('Browser.close'), wait(3000)]); } catch (e) { /* už se zavřel */ }
  } finally { chrome.kill(); srv.close(); }
}
main().then(() => process.exit(0), (e) => { console.error(e.message); process.exit(1); });
