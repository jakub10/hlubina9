// HLUBINA 9 – online spojení (WebRTC). Přenáší zprávy mezi hráči a místností
// (room.js). O pravidlech nic neví.
// Totožnost hráče určuje SPOJENÍ, nikdy to, co o sobě napíše ve zprávě.
//
// Hráče spojí Supabase, a když není nastavená (cloud-config.js), tak PeerJS.
// Přes server jde jen navázání spojení. Samotná hra běží přímo mezi hráči.
(function () {
  'use strict';
  const H9 = window.H9, cfg = H9.cfg;
  const PEER_URL = 'https://unpkg.com/peerjs@1.5.4/dist/peerjs.min.js';
  const PEER_SRI = 'sha384-nlUQ8ZqCbvStErob+biJNzSgltf6urV3VGqhfIfzhmg9RXmpeRm76ELw0pYnKlTR';
  const PREFIX = 'hlubina9-v' + cfg.PROTOCOL + '-';
  const ABC = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const HELLO_MS = 8000, LINK_MS = 15000, DIRECT_MS = 9000, MAX_PENDING = 6, MAX_LINKS = 16, RATE = 40, BURST = 100;
  const MAX_BUFFER = 64 * 1024, MAX_IN = 64 * 1024, MAX_BOX = 24000;
  const ICE = { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun.cloudflare.com:3478' }] };

  const random = (n) => crypto.getRandomValues(new Uint8Array(n));
  const newCode = () => Array.from(random(6), (v) => ABC[v % 32]).join('');   // 32 znaků, takže bez zkreslení
  const cleanCode = (t) => String(t || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  const wait = (ms) => new Promise((res) => setTimeout(res, ms));
  // Omezovač: kolik zpráv za sekundu projde
  function limiter(rate, burst) {
    let tokens = burst, last = performance.now();
    return () => {
      const now = performance.now();
      tokens = Math.min(burst, tokens + (now - last) / 1000 * rate);
      last = now;
      if (tokens < 1) return false;
      tokens--;
      return true;
    };
  }

  // =================== hostitel a hráč nad hotovým spojením ===================
  // Spojení „link“: open, buffered, send(), close() a události onData, onClose.
  function makeHub(room) {
    const links = new Map();                         // id hráče -> spojení
    let nextId = 1, pending = 0;
    return {
      accept(link) {
        if (pending >= MAX_PENDING) { link.close(); return; }
        pending++;
        const pass = limiter(RATE, BURST);
        let id = null, waiting = true;
        const settle = () => { if (waiting) { waiting = false; pending--; clearTimeout(timer); } };
        const drop = () => {
          settle();
          if (id && links.get(id) === link) { links.delete(id); room.leave(id); }
          id = null;
        };
        const timer = setTimeout(() => { drop(); link.close(); }, HELLO_MS);
        const refuse = (why) => {
          settle();
          try { link.send({ t: 'no', why }); } catch (e) { /* už je zavřené */ }
          setTimeout(() => link.close(), 400);
        };
        link.onData = (m) => {
          if (!pass()) { drop(); link.close(); return; }      // zahlcování
          if (!m || typeof m !== 'object') return;
          if (id) { if (links.get(id) === link) room.message(id, m); return; }
          if (!waiting || m.t !== 'hello') return;
          if (m.v !== cfg.PROTOCOL) { refuse('Máte různé verze hry.'); return; }
          const want = 'p' + nextId++, why = room.join(want, m.look, false);
          if (why) { refuse(why); return; }
          settle();
          id = want;
          links.set(id, link);
        };
        link.onClose = drop;
      },
      send(id, m) {
        const c = links.get(id);
        if (!c || !c.open) return;
        // Když spojení nestíhá, zahodí se rychlý pohled (za chvíli přijde nový).
        if (m.t === 'f' && c.buffered > MAX_BUFFER) return;
        try { c.send(m); } catch (e) { /* zrovna se zavřelo */ }
      },
      kick(id) {
        const c = links.get(id);
        if (!c) return;
        try { c.send({ t: 'no', why: 'Hostitel tě odebral z místnosti.' }); } catch (e) { /* už je zavřené */ }
        links.delete(id);
        room.leave(id);
        setTimeout(() => c.close(), 400);
      },
    };
  }
  // Pozdraví hostitele a počká na první zprávu. stop() uklidí celé spojení.
  async function greet(link, look, onMessage, onEnd, stop) {
    let ended = false, started = false;
    await new Promise((res, rej) => {
      const finish = (why) => {
        if (ended) return;
        ended = true;
        clearTimeout(timer);
        stop();
        if (started) onEnd(why); else rej(new Error(why));
      };
      const timer = setTimeout(() => finish('Hostitel neodpovídá.'), HELLO_MS);
      link.onData = (m) => {
        if (ended || !m || typeof m !== 'object') return;
        if (m.t === 'no') { finish(cfg.cleanText(m.why, 100) || 'Hostitel spojení odmítl.'); return; }
        clearTimeout(timer);
        started = true;
        res();
        onMessage(m);
      };
      link.onClose = () => finish('Hostitel ukončil hru nebo vypadlo spojení.');
      try { link.send({ t: 'hello', v: cfg.PROTOCOL, look }); } catch (e) { finish('Spojení skončilo.'); }
    });
    return {
      send(m) { if (!ended && link.open) { try { link.send(m); } catch (e) { /* zrovna se zavřelo */ } } },
      close() { ended = true; stop(); },
    };
  }

  // =================== spojení přes Supabase ===================
  // Kdo zná kód místnosti, může číst její kanál. Nabídky spojení obsahují IP
  // adresy, proto se šifrují klíčem, který zná jen hostitel a daný hráč.
  const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
  const unb64 = (t) => Uint8Array.from(atob(t), (c) => c.charCodeAt(0));
  const EC = { name: 'ECDH', namedCurve: 'P-256' };
  async function keyPair() {
    const pair = await crypto.subtle.generateKey(EC, false, ['deriveKey']);
    return { secret: pair.privateKey, pub: b64(await crypto.subtle.exportKey('raw', pair.publicKey)) };
  }
  async function shared(mine, theirs) {
    const pub = await crypto.subtle.importKey('raw', unb64(theirs), EC, false, []);
    return crypto.subtle.deriveKey({ name: 'ECDH', public: pub }, mine.secret, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  // „label“ (směr a číslo hráče) zaručí, že zprávu nejde použít jinde.
  async function seal(key, label, sdp) {
    const iv = random(12), enc = new TextEncoder();
    const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(label) }, key, enc.encode(sdp));
    return b64(iv) + '.' + b64(data);
  }
  async function unseal(key, label, box) {
    const [iv, data] = box.split('.').map(unb64);
    const raw = await crypto.subtle.decrypt({ name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(label) }, key, data);
    return new TextDecoder().decode(raw);
  }
  const text = (v, max) => typeof v === 'string' && v.length > 0 && v.length <= max;

  // Počká na adresy, aby se celé spojení vešlo do jedné zprávy.
  function gathered(pc) {
    if (pc.iceGatheringState === 'complete') return Promise.resolve();
    return Promise.race([wait(2500), new Promise((res) => {
      pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') res(); });
    })]);
  }
  function rtcLink(pc, dc) {
    let over = false;
    const link = {
      onData() {}, onClose() {},
      get open() { return dc.readyState === 'open'; },
      get buffered() { return dc.bufferedAmount; },
      send(m) { dc.send(JSON.stringify(m)); },
      close() {
        if (over) return;
        over = true;
        dc.onmessage = null;
        pc.close();
        link.onClose();
      },
    };
    dc.onmessage = (e) => {
      let m = null;
      if (typeof e.data === 'string' && e.data.length <= MAX_IN) { try { m = JSON.parse(e.data); } catch (err) { /* poškozená zpráva */ } }
      link.onData(m);
    };
    dc.onclose = () => link.close();
    pc.addEventListener('connectionstatechange', () => { if (pc.connectionState === 'failed') link.close(); });
    return link;
  }

  // =================== záložní cesta přes Supabase ===================
  // Když přímé spojení neprojde (mobilní data, přísná wifi, některé routery), jdou
  // zprávy přes kanál místnosti. Každá je zašifrovaná klíčem hostitele a hráče a má
  // pořadové číslo, takže ji ostatní v kanálu nepřečtou ani nepošlou znovu.
  // every = nejkratší odstup (ms) mezi zprávami daného typu; posílá se vždy ta poslední.
  const MAX_RELAY = 96000, RELAY_ALIVE = 4000, RELAY_DEAD = 16000;
  function relayLink(sig, keyP, me, them, every) {
    let outN = 0, inN = -1, over = false, queued = 0, lastIn = performance.now(), lastOut = 0;
    let outChain = Promise.resolve(), inChain = Promise.resolve();
    const later = new Map(), lastT = {};
    const push = (m) => {
      const n = outN++;
      queued++;
      lastOut = performance.now();
      outChain = outChain.then(async () => {
        const box = await seal(await keyP, me + '>' + them + ' ' + n, JSON.stringify(m));
        if (!over || m.t === 'bye') sig.send({ to: them, from: me, k: 'd', n, box });
      }).catch(() => { /* zpráva se ztratila, další přijde */ }).finally(() => { queued--; });
    };
    const alive = setInterval(() => {
      if (performance.now() - lastIn > RELAY_DEAD) link.close();
      else if (performance.now() - lastOut > RELAY_ALIVE - 500) push({ t: 'ka' });   // jen když je ticho
    }, RELAY_ALIVE / 2);
    const link = {
      onData() {}, onClose() {},
      relayed: true,
      get open() { return !over; },
      get buffered() { return queued * 8192; },
      send(m) {
        if (over) return;
        const gap = every[m && m.t];
        if (!gap) { push(m); return; }
        const slot = later.get(m.t);
        if (slot) { slot.m = m; return; }                    // čeká se, pošle se ta nejnovější
        const now = performance.now(), left = (lastT[m.t] || 0) + gap - now;
        if (left <= 0) { lastT[m.t] = now; push(m); return; }
        const s = { m, timer: setTimeout(() => { later.delete(m.t); lastT[m.t] = performance.now(); if (!over) push(s.m); }, left) };
        later.set(m.t, s);
      },
      close() {
        if (over) return;
        push({ t: 'bye' });
        over = true;
        clearInterval(alive);
        for (const s of later.values()) clearTimeout(s.timer);
        later.clear();
        link.onClose();
      },
      // Příchozí zpráva z kanálu: rozšifrovat v pořadí, staré a cizí zahodit
      take(msg) {
        if (over || !Number.isSafeInteger(msg.n) || msg.n <= inN || !text(msg.box, MAX_RELAY)) return;
        const n = msg.n;
        inChain = inChain.then(async () => {
          const raw = await unseal(await keyP, them + '>' + me + ' ' + n, msg.box);
          if (over || n <= inN) return;
          inN = n;
          lastIn = performance.now();
          let m = null;
          if (raw.length <= MAX_IN) { try { m = JSON.parse(raw); } catch (err) { /* poškozená zpráva */ } }
          if (m && m.t === 'ka') return;
          if (m && m.t === 'bye') { link.close(); return; }
          link.onData(m);
        }).catch(() => { /* nejde rozšifrovat: podvržená zpráva */ });
      },
    };
    keyP.catch(() => link.close());
    return link;
  }

  async function hostCloud(room) {
    const code = newCode(), keys = await keyPair(), hub = makeHub(room);
    const peers = new Map(), pass = limiter(8, 24);   // číslo hráče -> RTCPeerConnection
    const relays = new Map();                         // číslo hráče -> záložní spojení
    let sig = null, closed = false, busy = 0;

    function startRelay(m) {
      const link = relayLink(sig, shared(keys, m.key), 'host', m.from, { f: 200 });
      relays.set(m.from, link);
      hub.accept(link);
      const drop = link.onClose;
      link.onClose = () => { drop(); if (relays.get(m.from) === link) relays.delete(m.from); };
    }

    async function answer(m) {
      const pc = new RTCPeerConnection(ICE);
      peers.set(m.from, pc);
      busy++;
      let working = true;
      const settle = () => { if (working) { working = false; busy--; clearTimeout(timer); } };
      const end = () => { settle(); pc.close(); if (peers.get(m.from) === pc) peers.delete(m.from); };
      const timer = setTimeout(end, LINK_MS);
      pc.addEventListener('connectionstatechange', () => { if (pc.connectionState === 'failed') end(); });
      pc.ondatachannel = (e) => {
        if (!working || closed) { e.channel.close(); return; }
        settle();
        pc.ondatachannel = (extra) => extra.channel.close();       // stačí jeden kanál
        const link = rtcLink(pc, e.channel);
        hub.accept(link);
        const drop = link.onClose;
        link.onClose = () => { drop(); end(); };
        if (pc.signalingState === 'closed') end();                 // místnost spojení hned odmítla
      };
      try {
        const key = await shared(keys, m.key);
        await pc.setRemoteDescription({ type: 'offer', sdp: await unseal(key, 'offer ' + m.from, m.box) });
        await pc.setLocalDescription(await pc.createAnswer());
        await gathered(pc);
        if (closed || !working) return;
        sig.send({ to: m.from, k: 'answer', box: await seal(key, 'answer ' + m.from, pc.localDescription.sdp) });
      } catch (err) { end(); }
    }

    sig = await H9.cloud.signal(code, (m) => {
      if (closed || !sig || !m || m.to !== 'host' || !text(m.from, 32) || !/^[a-f0-9]{32}$/.test(m.from)) return;
      if (m.k === 'd') { const r = relays.get(m.from); if (r) r.take(m); return; }   // hru hlídá omezovač v makeHub
      if (!pass()) return;
      if (m.k === 'hi') sig.send({ to: m.from, k: 'key', key: keys.pub });
      else if (m.k === 'offer' && text(m.key, 200) && text(m.box, MAX_BOX)
        && !peers.has(m.from) && busy < MAX_PENDING && peers.size + relays.size < MAX_LINKS) answer(m);
      else if (m.k === 'relay' && text(m.key, 200) && !relays.has(m.from) && peers.size + relays.size < MAX_LINKS) {
        const pc = peers.get(m.from);                              // přímé spojení se nepovedlo, uklidit ho
        if (pc) { pc.close(); peers.delete(m.from); }
        startRelay(m);
      }
    });
    return {
      code, send: hub.send, kick: hub.kick,
      close() {
        closed = true;
        for (const r of [...relays.values()]) r.close();
        relays.clear();
        sig.close();
        for (const pc of [...peers.values()]) pc.close();
        peers.clear();
      },
    };
  }

  async function joinCloud(code, look, onMessage, onEnd) {
    const id = Array.from(random(16), (v) => v.toString(16).padStart(2, '0')).join('');
    const keys = await keyPair(), pc = new RTCPeerConnection(ICE);
    let gotKey, gotAnswer, sig = null, relay = null;
    const hostKey = new Promise((res) => { gotKey = res; });
    const reply = new Promise((res) => { gotAnswer = res; });
    const quit = (why, ms) => wait(ms).then(() => { throw new Error(why); });
    try {
      sig = await H9.cloud.signal(code, (m) => {
        if (!m || m.to !== id) return;
        if (m.k === 'd') { if (relay && m.from === 'host') relay.take(m); }
        else if (m.k === 'key' && text(m.key, 200)) gotKey(m.key);
        else if (m.k === 'answer' && text(m.box, MAX_BOX)) gotAnswer(m.box);
      });
      let found = null;
      for (let i = 0; i < 4 && !found; i++) {
        sig.send({ to: 'host', from: id, k: 'hi' });
        found = await Promise.race([hostKey, wait(1500)]);
      }
      if (!found) throw new Error('Místnost s tímhle kódem neexistuje.');
      const key = await shared(keys, found);
      const dc = pc.createDataChannel('game'), link = rtcLink(pc, dc);
      const opened = new Promise((res, rej) => {
        dc.onopen = res;
        link.onClose = () => rej(new Error('Přímé spojení se nepovedlo. Může ho blokovat síť.'));
      });
      opened.catch(() => { /* chybu zpracuje Promise.race níž */ });
      let direct = false;
      try {
        if (H9.forceRelay) throw new Error('relay');               // jen pro testy
        await pc.setLocalDescription(await pc.createOffer());
        await gathered(pc);
        sig.send({ to: 'host', from: id, k: 'offer', key: keys.pub, box: await seal(key, 'offer ' + id, pc.localDescription.sdp) });
        const box = await Promise.race([reply, quit('Hostitel neodpovídá.', LINK_MS)]);
        await pc.setRemoteDescription({ type: 'answer', sdp: await unseal(key, 'answer ' + id, box) });
        await Promise.race([opened, quit('direct', DIRECT_MS)]);
        direct = true;
      } catch (err) {
        if (err && err.message === 'Hostitel neodpovídá.') throw err;
      }
      if (direct) {
        sig.close();                       // dál už hráč kanál nepotřebuje
        sig = null;
        return await greet(link, look, onMessage, onEnd, () => link.close());
      }
      // Přímé spojení síť zablokovala: hra pojede přes záložní cestu
      link.onClose = () => {};
      pc.close();
      const s = sig;
      relay = relayLink(s, Promise.resolve(key), id, 'host', { pos: 150 });
      s.send({ to: 'host', from: id, k: 'relay', key: keys.pub });
      const session = await greet(relay, look, onMessage, onEnd, () => { relay.close(); s.close(); });
      session.relayed = true;
      return session;
    } catch (err) {
      if (relay) relay.close();
      if (sig) sig.close();
      pc.close();
      // Technické chyby prohlížeče hráč vidět nemusí.
      throw err instanceof DOMException ? new Error('Spojení se nepovedlo.') : err;
    }
  }

  // =================== spojení přes PeerJS ===================
  let loading = null;
  function loadPeer() {
    if (window.Peer) return Promise.resolve();
    loading = loading || new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = PEER_URL;
      s.integrity = PEER_SRI;
      s.crossOrigin = 'anonymous';
      s.onload = () => res();
      s.onerror = () => { loading = null; s.remove(); rej(new Error('Nepodařilo se načíst online část. Zkontroluj internet.')); };
      document.head.append(s);
    });
    return loading;
  }
  const explain = (err) => ({
    'peer-unavailable': 'Místnost s tímhle kódem neexistuje.',
    'network': 'Spojení se serverem se nepovedlo.',
    'server-error': 'Server pro spojování hráčů teď neodpovídá.',
    'browser-incompatible': 'Tenhle prohlížeč online hru neumí.',
    'webrtc': 'Přímé spojení se nepovedlo. Může ho blokovat síť.',
  }[err && err.type] || 'Spojení se nepovedlo.');
  function peerLink(conn) {
    const link = {
      onData() {}, onClose() {},
      get open() { return conn.open; },
      get buffered() { return conn.dataChannel ? conn.dataChannel.bufferedAmount : 0; },
      send: (m) => conn.send(m),
      close: () => conn.close(),
    };
    conn.on('data', (m) => link.onData(m));
    conn.on('close', () => link.onClose());
    conn.on('error', () => link.onClose());
    return link;
  }
  async function hostPeer(room, onNotice, triesLeft = 3) {
    await loadPeer();
    const code = newCode(), hub = makeHub(room);
    const peer = new window.Peer(PREFIX + code, { debug: 0 });
    let closed = false;
    peer.on('connection', (conn) => {
      // Binární formáty odmítáme: JSON má v PeerJS pevný limit velikosti.
      if (closed || conn.serialization !== 'json') { conn.close(); return; }
      hub.accept(peerLink(conn));
    });
    try {
      await new Promise((res, rej) => { peer.once('open', res); peer.once('error', rej); });
    } catch (err) {
      peer.destroy();
      if (err && err.type === 'unavailable-id' && triesLeft > 0) return hostPeer(room, onNotice, triesLeft - 1);
      throw new Error(explain(err));
    }
    peer.on('error', (err) => console.warn('[net]', err && err.type));
    // Výpadek spojovacího serveru nevadí připojeným, jen novým hráčům.
    peer.on('disconnected', () => {
      if (closed) return;
      onNotice('Obnovuji spojení pro nové hráče…');
      setTimeout(() => { if (!closed && !peer.destroyed && peer.disconnected) peer.reconnect(); }, 2000);
    });
    return { code, send: hub.send, kick: hub.kick, close() { closed = true; peer.destroy(); } };
  }
  async function joinPeer(code, look, onMessage, onEnd) {
    await loadPeer();
    const peer = new window.Peer({ debug: 0 });
    let link = null;
    try {
      await new Promise((res, rej) => {
        const fail = (why) => { clearTimeout(timer); rej(new Error(why)); };
        const timer = setTimeout(() => fail('Hostitel neodpovídá. Zkontroluj kód.'), LINK_MS);
        peer.on('error', (err) => fail(explain(err)));
        peer.on('open', () => {
          const conn = peer.connect(PREFIX + code, { reliable: true, serialization: 'json' });
          link = peerLink(conn);
          link.onClose = () => fail('Spojení skončilo.');
          conn.on('open', () => { clearTimeout(timer); res(); });
        });
      });
      return await greet(link, look, onMessage, onEnd, () => peer.destroy());
    } catch (err) {
      peer.destroy();
      throw err;
    }
  }

  const cloud = () => !!(H9.cloud && H9.cloud.on);
  H9.net = {
    cleanCode,
    host: (room, onNotice) => (cloud() ? hostCloud(room) : hostPeer(room, onNotice)),
    join: (code, look, onMessage, onEnd) => (cloud() ? joinCloud : joinPeer)(cleanCode(code), look, onMessage, onEnd),
  };
})();
