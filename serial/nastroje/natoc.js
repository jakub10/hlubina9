// Natočí díl: otevře studio.html v prohlížeči, vykreslí snímek po snímku
// a pošle je do ffmpeg. Pak přidá zvuk.
//
//   node nastroje/natoc.js dil01            celé video
//   node nastroje/natoc.js dil01 --nahled 5,20,40   jen pár obrázků na kontrolu
//
// Potřebuje: Node, balíček playwright (npm i playwright) a ffmpeg.
// Prohlížeč: Edge nebo Chrome, který už v počítači je.
const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { chromium } = require('playwright');

const SERIAL = path.resolve(__dirname, '..');
const HRA = path.resolve(SERIAL, '..');            // složka hlubina9 (kvůli js/ ze hry)
const dil = process.argv[2] || 'dil01';
const nahledArg = process.argv.indexOf('--nahled');
const nahled = nahledArg > 0 ? process.argv[nahledArg + 1].split(',').map(Number) : null;
// Jen část dílu (snímky od–do), aby šlo natáčet ve dvou oknech naráz: --cast 0 3000
const castArg = process.argv.indexOf('--cast');
const cast = castArg > 0 ? [Number(process.argv[castArg + 1]), Number(process.argv[castArg + 2])] : null;
const OUT = path.join(SERIAL, 'vystup', dil);
const FFMPEG = process.env.FFMPEG || 'ffmpeg';
// Když není internet, jde Three.js vzít z místní složky (proměnná THREE_DIR = node_modules/three)
const THREE_DIR = process.env.THREE_DIR || '';

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.wav': 'audio/wav', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };

// Malý server jen pro tenhle počítač (127.0.0.1), aby prohlížeč mohl načíst ../js/
function serve() {
  return new Promise((ok) => {
    const srv = http.createServer((req, res) => {
      const url = decodeURIComponent(req.url.split('?')[0]);
      const file = path.normalize(path.join(HRA, url));
      if (!file.startsWith(HRA) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
      fs.createReadStream(file).pipe(res);
    });
    srv.listen(0, '127.0.0.1', () => ok(srv));
  });
}

async function openBrowser() {
  const args = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
  const tries = process.env.CHROME_PATH ? [{ executablePath: process.env.CHROME_PATH }] : [{ channel: 'msedge' }, { channel: 'chrome' }, {}];
  for (const t of tries) {
    try { return await chromium.launch({ ...t, args: process.env.CHROME_PATH ? args : ['--ignore-gpu-blocklist'] }); } catch (e) { /* zkusit další */ }
  }
  throw new Error('Nenašel jsem Edge ani Chrome. Spusť: npx playwright install chromium');
}

(async () => {
  const tl = JSON.parse(fs.readFileSync(path.join(OUT, 'timeline.json'), 'utf8'));
  const srv = await serve();
  const base = `http://127.0.0.1:${srv.address().port}/serial/studio.html`;
  const browser = await openBrowser();
  const page = await browser.newPage({ viewport: { width: 1700, height: 1000 } });
  page.on('console', (m) => { if (m.type() === 'error') console.log('prohlížeč:', m.text()); });
  page.on('pageerror', (e) => console.log('chyba stránky:', e.message));
  if (THREE_DIR) {
    await page.route('https://unpkg.com/three@0.160.0/**', (route) => {
      const rel = route.request().url().split('three@0.160.0/')[1];
      route.fulfill({ path: path.join(THREE_DIR, rel), contentType: 'text/javascript' });
    });
  }
  await page.goto(base);
  await page.waitForFunction(() => window.STUDIO_READY === true, null, { timeout: 120000 });
  await page.evaluate((t) => STUDIO.load(t), tl);

  if (nahled) {
    // Kontrolní obrázky: studio musí projít čas postupně (roboti si pamatují pohyb)
    const want = new Set(nahled.map((s) => Math.round(s * tl.fps)));
    const last = Math.max(...want);
    for (let f = 0; f <= last; f++) {
      if (want.has(f)) {
        const url = await page.evaluate((t) => STUDIO.grab(t, 0.92), f / tl.fps);
        const name = path.join(OUT, `nahled_${(f / tl.fps).toFixed(1)}s.jpg`);
        fs.writeFileSync(name, Buffer.from(url.split(',')[1], 'base64'));
        console.log('obrázek', name);
      } else {
        await page.evaluate((t) => { STUDIO.step(t); }, f / tl.fps);
      }
    }
    await browser.close(); srv.close();
    return;
  }

  const total = cast ? Math.min(cast[1], Math.ceil(tl.duration * tl.fps)) : Math.ceil(tl.duration * tl.fps);
  const first = cast ? cast[0] : 0;
  // studio si pamatuje pohyb kamery a robotů, tak čas nejdřív projde bez kreslení
  for (let f = 0; f < first; f += 50) await page.evaluate(([a, b, fps]) => { for (let i = a; i < b; i++) STUDIO.step(i / fps); }, [f, Math.min(first, f + 50), tl.fps]);
  const video = path.join(OUT, cast ? `obraz_${first}.mp4` : 'obraz.mp4');
  const ff = spawn(FFMPEG, ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(tl.fps), '-c:v', 'mjpeg', '-i', '-',
    '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-pix_fmt', 'yuv420p', video], { stdio: ['pipe', 'inherit', 'inherit'] });
  const started = Date.now();
  // Několik snímků najednou, ať je přenos z prohlížeče rychlejší
  const BATCH = 6;
  for (let f = first; f < total; f += BATCH) {
    const n = Math.min(BATCH, total - f);
    const urls = await page.evaluate(([f0, n, fps]) => {
      const r = [];
      for (let i = 0; i < n; i++) r.push(STUDIO.grab((f0 + i) / fps, 0.9));
      return r;
    }, [f, n, tl.fps]);
    for (const u of urls) {
      if (!ff.stdin.write(Buffer.from(u.split(',')[1], 'base64'))) await new Promise((ok) => ff.stdin.once('drain', ok));
    }
    if ((f / BATCH) % 20 === 0) {
      const done = f + n, s = (Date.now() - started) / 1000;
      console.log(`snímek ${done}/${total}  (${Math.round(done / total * 100)} %, zbývá asi ${Math.round(s / done * (total - done))} s)`);
    }
  }
  ff.stdin.end();
  await new Promise((ok) => ff.on('close', ok));
  await browser.close(); srv.close();
  if (cast) { console.log('ČÁST HOTOVÁ:', video); return; }

  // Obraz + zvuk = hotový díl
  const final = path.join(OUT, `Hlubina9_${dil}.mp4`);
  await new Promise((ok, bad) => {
    const p = spawn(FFMPEG, ['-y', '-loglevel', 'error', '-i', video, '-i', path.join(OUT, 'zvuk.wav'), '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-shortest', '-movflags', '+faststart', final], { stdio: 'inherit' });
    p.on('close', (c) => (c === 0 ? ok() : bad(new Error('ffmpeg skončil chybou'))));
  });
  console.log('HOTOVO:', final);
})().catch((e) => { console.error(e); process.exit(1); });
