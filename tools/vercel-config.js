// Vytvoří vercel.json s bezpečnostními hlavičkami. Spusť ve složce hlubina9:
//   node tools/vercel-config.js
// Je to potřeba po každé změně skriptů přímo v index.html, adres knihoven
// nebo adresy Supabase. Jestli je soubor aktuální, hlídá tests/run.js.
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8').replace(/\r\n/g, '\n');

function build() {
  const { url, kamosfera } = require('../js/cloud-config.js');
  // Skripty přímo v stránce povolí jen jejich otisk, ne 'unsafe-inline'.
  const inline = [...read('index.html').matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)]
    .map((m) => "'sha256-" + crypto.createHash('sha256').update(m[1]).digest('base64') + "'");
  const libs = ['js/net.js', 'js/cloud.js', 'index.html']
    .flatMap((f) => [...read(f).matchAll(/https:\/\/unpkg\.com\/((?:@[\w-]+\/)?[\w.-]+@\d+\.\d+\.\d+)\//g)].map((m) => 'https://unpkg.com/' + m[1] + '/'));
  const api = url ? [url, url.replace('https:', 'wss:')] : ['https://0.peerjs.com', 'wss://0.peerjs.com'];
  // Kamosféra: jen čtení přezdívky, kámošů a bodů (hra_profil)
  if (url && kamosfera && kamosfera.url) api.push(kamosfera.url);
  const csp = [
    "default-src 'none'",
    ['script-src', "'self'", ...new Set(libs), ...inline].join(' '),
    ['connect-src', "'self'", ...api].join(' '),
    "style-src 'self'",
    "img-src 'self' data: blob:",
    'worker-src blob:',
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
  ].join('; ');
  const headers = {
    'Content-Security-Policy': csp,
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=()',
    'Cache-Control': 'public, max-age=0, must-revalidate',
  };
  return JSON.stringify({
    $schema: 'https://openapi.vercel.sh/vercel.json',
    framework: null, buildCommand: null, installCommand: null, outputDirectory: '.',
    headers: [{ source: '/(.*)', headers: Object.entries(headers).map(([key, value]) => ({ key, value })) }],
  }, null, 2) + '\n';
}

module.exports = { build };
if (require.main === module) {
  fs.writeFileSync(path.join(root, 'vercel.json'), build());
  console.log('vercel.json je hotový');
}
