// HLUBINA 9 – vlastní ikony (žádné smajlíky). Kreslí se na mřížce 24 × 24.
// Části začínající „!“ se vyplní, ostatní jsou čáry. Stejná data se použijí
// v HTML (H9.icon) i na plátně (H9.drawIcon – nálepky robotů, minihry).
// Nová ikona: přidej řádek do ICONS a použij její jméno.
(function () {
  'use strict';
  const H9 = window.H9;
  const C = (x, y, r) => `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
  const ICONS = {
    // ---------- ovládání a menu ----------
    user: [C(12, 8, 4), 'M4 21c0-4 3.6-6 8-6s8 2 8 6'],
    friends: [C(9, 8, 3.5), 'M2.5 20c0-3.6 2.9-5.5 6.5-5.5s6.5 1.9 6.5 5.5', C(17, 9, 2.8), 'M16 14.6c3.3 0 5.5 1.7 5.5 4.9'],
    plus: ['M12 5v14', 'M5 12h14'],
    clock: [C(12, 12, 9), 'M12 7v5l3.5 2.5'],
    eye: ['M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z', '!' + C(12, 12, 2.8)],
    home: ['M3 11 12 4l9 7', 'M5 10v10h14V10', 'M10 20v-6h4v6'],
    trophy: ['M8 4h8v5a4 4 0 0 1-8 0z', 'M8 6H4v1.5A4 4 0 0 0 8 11.5', 'M16 6h4v1.5a4 4 0 0 1-4 4', 'M12 13v4', 'M8 20h8', 'M9 17h6v3H9z'],
    shirt: ['M8 3 3.5 6l2 4.5 2.5-1.2V21h8V9.3l2.5 1.2 2-4.5L16 3c-.8 1.8-2.3 3-4 3S8.8 4.8 8 3z'],
    gear: [C(12, 12, 3), C(12, 12, 7), 'M12 2v3', 'M12 19v3', 'M2 12h3', 'M19 12h3', 'M4.9 4.9 7 7', 'M17 17l2.1 2.1', 'M4.9 19.1 7 17', 'M17 7l2.1-2.1'],
    wave: ['M7 13V7a1.5 1.5 0 0 1 3 0v4', 'M10 11V4.5a1.5 1.5 0 0 1 3 0V11', 'M13 11V5.5a1.5 1.5 0 0 1 3 0V12', 'M16 12V9a1.5 1.5 0 0 1 3 0v5c0 4-3 7-7 7-2.8 0-4.6-1.6-5.8-3.8L4.5 15a1.5 1.5 0 0 1 2.6-1.5L8 15'],
    spin: ['M20 12a8 8 0 1 1-2.4-5.7', 'M20 4v5h-5'],
    bulb: ['M9 18h6', 'M10 21h4', 'M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z'],
    dice: ['M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z', '!' + C(8.5, 8.5, 1.5), '!' + C(15.5, 15.5, 1.5), '!' + C(12, 12, 1.5), '!' + C(15.5, 8.5, 1.5), '!' + C(8.5, 15.5, 1.5)],
    cart: ['M3 4h2.2l2.4 11h10.6l2-8H6.3', '!' + C(9, 19.5, 1.6), '!' + C(17, 19.5, 1.6)],
    camera: ['M4 8h3.2L9 5h6l1.8 3H20v11H4z', C(12, 13.5, 3.5)],
    chart: ['M4 20h16', 'M7 16v-5', 'M12 16V6', 'M17 16V9'],
    lock: ['M6 11h12v9H6z', 'M8 11V8a4 4 0 0 1 8 0v3'],
    check: ['M5 12.5l4.5 4.5L19 7'],
    close: ['M6 6l12 12', 'M18 6 6 18'],
    turn: ['M4 12a8 8 0 0 1 14-5.3', 'M18 3v4h-4', 'M20 12a8 8 0 0 1-14 5.3', 'M6 21v-4h4'],
    info: [C(12, 12, 9), 'M12 11v6', '!' + C(12, 7.5, 1.2)],
    warn: ['M12 3 2 20h20z', 'M12 9v5', '!' + C(12, 17, 1.2)],
    sparkle: ['M12 3c.8 4.5 2.5 6.2 7 7-4.5.8-6.2 2.5-7 7-.8-4.5-2.5-6.2-7-7 4.5-.8 6.2-2.5 7-7z', 'M19 3v4', 'M17 5h4'],
    sound: ['M4 10v4h3l5 4V6L7 10z', 'M16 9a4 4 0 0 1 0 6', 'M18.5 6.5a7.5 7.5 0 0 1 0 11'],
    mute: ['M4 10v4h3l5 4V6L7 10z', 'M16 9l5 6', 'M21 9l-5 6'],
    link: ['M10 14a4 4 0 0 0 6 .5l3-3a4 4 0 0 0-5.7-5.7l-1.3 1.3', 'M14 10a4 4 0 0 0-6-.5l-3 3a4 4 0 0 0 5.7 5.7l1.3-1.3'],
    door: ['M5 21V4h10v17', 'M15 8l4 1v12', '!' + C(12, 13, 1.1), 'M3 21h18'],
    play: ['!M8 5.5v13l10.5-6.5z'],
    pause: ['!M7 5h3.5v14H7z', '!M13.5 5H17v14h-3.5z'],
    // ---------- akce ve hře ----------
    hand: ['M9 11V5a1.5 1.5 0 0 1 3 0v6', 'M12 10V4a1.5 1.5 0 0 1 3 0v7', 'M15 10a1.5 1.5 0 0 1 3 0v4c0 4-3 7-7 7s-6-3-6-6v-3a1.5 1.5 0 0 1 3 0v1'],
    megaphone: ['M3 10v4h3l8 4V6L6 10z', 'M17.5 9a4 4 0 0 1 0 6', 'M7 14l1.2 5h2.6l-1.1-4.4'],
    bolt: ['!M13 2 5 13.5h6l-1 8.5 8-11.5h-6z'],
    hatch: [C(12, 12, 8), C(12, 12, 4), 'M12 4v4', 'M12 16v4', 'M4 12h4', 'M16 12h4'],
    water: ['M2 9c2.5 0 2.5-2 5-2s2.5 2 5 2 2.5-2 5-2 2.5 2 5 2', 'M2 14c2.5 0 2.5-2 5-2s2.5 2 5 2 2.5-2 5-2 2.5 2 5 2', 'M2 19c2.5 0 2.5-2 5-2s2.5 2 5 2 2.5-2 5-2 2.5 2 5 2'],
    map: ['M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z', 'M9 4v14', 'M15 6v14'],
    torch: ['M7 3h10l-2 5H9z', 'M9 8h6v12a1 1 0 0 1-1 1h-4a1 1 0 0 1-1-1z', 'M12 12v3'],
    noise: ['M3 12h3l2-5 3 10 3-12 3 9 2-2h2'],
    bell: ['M6 16V11a6 6 0 0 1 12 0v5l2 2H4z', 'M10 21h4'],
    // ---------- odměny ----------
    bubble: [C(12, 12, 8.5), 'M8.5 9.5a4 4 0 0 1 3.5-3'],
    scan: ['M4 8V4h4', 'M16 4h4v4', 'M20 16v4h-4', 'M8 20H4v-4', C(12, 12, 3.5)],
    photo: ['M4 5h16v14H4z', 'M4 15.5l4.5-4.5 4 4 3-3 4.5 4.5', '!' + C(15.5, 9, 1.5)],
    // ---------- role ----------
    wrench: ['M15 3.5a5 5 0 0 0-4.6 6.9L3.5 17.3a2.1 2.1 0 0 0 3 3l6.9-6.9A5 5 0 0 0 20.5 9l-3.2 1.2-2.3-2.3L16.2 4.7z'],
    radar: [C(12, 12, 9), C(12, 12, 5), 'M12 12l6.4-6.4', '!' + C(15.5, 9.5, 1.3)],
    drone: ['M3 6h7', 'M14 6h7', 'M6.5 6v4', 'M17.5 6v4', 'M7 10h10v4a3 3 0 0 1-3 3h-4a3 3 0 0 1-3-3z', 'M12 17v3'],
    lighthouse: ['M10 21l1-11h2l1 11z', 'M8 21h8', 'M9 10h6l-1-4h-4z', 'M12 6V3', 'M5.5 7.5 3 6.5', 'M18.5 7.5 21 6.5', 'M5.5 11H3', 'M18.5 11H21'],
    microbe: [C(12, 12, 5), 'M12 7V4', 'M12 20v-3', 'M7 12H4', 'M20 12h-3', 'M8.5 8.5 6.4 6.4', 'M15.5 15.5l2.1 2.1', 'M15.5 8.5l2.1-2.1', 'M8.5 15.5l-2.1 2.1', '!' + C(10.5, 11, 1.2), '!' + C(13.5, 13.5, 1)],
    squid: ['M12 3c-3 0-5 3-5 7 0 2 .8 3 2 4l-2 7', 'M12 3c3 0 5 3 5 7 0 2-.8 3-2 4l2 7', 'M10.3 14.5 9.5 21', 'M13.7 14.5l.8 6.5', '!' + C(10, 9.5, 1.1), '!' + C(14, 9.5, 1.1)],
    twins: [C(9, 8, 3), 'M3 20c0-3 2.7-5 6-5s6 2 6 5', 'M15.5 5a3 3 0 0 1 0 6', 'M17.5 15c2 .6 3.5 2.3 3.5 5'],
    shell: ['M12 20c-4.8 0-8-3.7-8-7.5C6 7 9.5 4 12 4s6 3 8 8.5c0 3.8-3.2 7.5-8 7.5z', 'M12 4v16', 'M8.5 5.6 10 20', 'M15.5 5.6 14 20'],
    // ---------- nálepky robotů ----------
    star: ['!M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z'],
    dot: ['!' + C(12, 12, 6)],
    triangle: ['!M12 4l9 16H3z'],
    diamond: ['!M12 3l8 9-8 9-8-9z'],
    anchor: [C(12, 5.5, 2.3), 'M12 8v13', 'M8 12h8', 'M5 14c0 4 3 7 7 7s7-3 7-7'],
    heart: ['!M12 20.5S3.5 15 3.5 9A4.6 4.6 0 0 1 12 6.4 4.6 4.6 0 0 1 20.5 9c0 6-8.5 11.5-8.5 11.5z'],
    note: ['M9 18.5V5.5l10-2v12.5', '!' + C(6.8, 18.5, 2.4), '!' + C(16.8, 16, 2.4)],
    sun: [C(12, 12, 4), 'M12 2.5v2.5', 'M12 19v2.5', 'M2.5 12H5', 'M19 12h2.5', 'M5.3 5.3l1.8 1.8', 'M16.9 16.9l1.8 1.8', 'M5.3 18.7l1.8-1.8', 'M16.9 7.1l1.8-1.8'],
    fish: ['M3 12c3-5 9-6.5 13-3.2L21 6v12l-5-2.8C12 18.5 6 17 3 12z', '!' + C(8, 11, 1.2)],
    crab: ['M6.5 14a5.5 3.6 0 1 0 11 0 5.5 3.6 0 0 0-11 0z', 'M7 12.5 4 9.5', 'M4 9.5l-1.2-3.3 3.2 1', 'M17 12.5l3-3', 'M20 9.5l1.2-3.3-3.2 1', 'M8 17l-3 3', 'M16 17l3 3', 'M10 11V8.5', 'M14 11V8.5'],
    octopus: ['M6 11a6 6 0 0 1 12 0c0 2-.8 3-2 4l2 5', 'M6 11c0 2 .8 3 2 4l-2 5', 'M10.3 15.5 9.5 20.5', 'M13.7 15.5l.8 5', '!' + C(10, 10.5, 1.1), '!' + C(14, 10.5, 1.1)],
    // ---------- minihry ----------
    sprout: ['M12 21v-8', 'M12 13c0-4-3-6-7-6 0 4 3 6 7 6z', 'M12 11c0-3 2-5 6-5 0 3-2 5-6 5z'],
    plant: ['M12 21V9', 'M12 9c0-3-2-6-6-6 0 3 2 6 6 6z', 'M12 9c0-3 2-6 6-6 0 3-2 6-6 6z', 'M12 15c-3 0-5-2-6-4.5 3 0 5 1.5 6 4.5z', 'M12 15c3 0 5-2 6-4.5-3 0-5 1.5-6 4.5z'],
    nut: ['M12 3l8 4.5v9L12 21l-8-4.5v-9z', C(12, 12, 3)],
  };

  const NS = 'http://www.w3.org/2000/svg';
  // <svg> s ikonou. Barvu bere z CSS (currentColor).
  H9.icon = function (name, cls) {
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('class', 'ic' + (cls ? ' ' + cls : ''));
    svg.setAttribute('aria-hidden', 'true');
    for (const part of (Object.hasOwn(ICONS, name) ? ICONS[name] : ICONS.info)) {
      const p = document.createElementNS(NS, 'path'), fill = part[0] === '!';
      p.setAttribute('d', fill ? part.slice(1) : part);
      if (fill) { p.setAttribute('fill', 'currentColor'); p.setAttribute('stroke', 'none'); }
      svg.append(p);
    }
    return svg;
  };
  // Prvek s ikonou a textem vedle (tlačítka, štítky)
  H9.iconText = function (tag, name, text, cls) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    n.append(H9.icon(name), document.createTextNode(text));
    return n;
  };
  // Nakreslí ikonu na plátno: střed (x, y), velikost v pixelech
  const cache = new Map();
  H9.drawIcon = function (g, name, x, y, size, color) {
    g.save();
    g.translate(x - size / 2, y - size / 2);
    g.scale(size / 24, size / 24);
    g.strokeStyle = g.fillStyle = color;
    g.lineWidth = 2.2; g.lineCap = 'round'; g.lineJoin = 'round';
    for (const part of (Object.hasOwn(ICONS, name) ? ICONS[name] : ICONS.info)) {
      const fill = part[0] === '!', d = fill ? part.slice(1) : part;
      if (!cache.has(d)) cache.set(d, new Path2D(d));
      if (fill) g.fill(cache.get(d)); else g.stroke(cache.get(d));
    }
    g.restore();
  };
  H9.ICONS = ICONS;
  // Ikony napsané přímo v index.html jako <i data-ic="jméno">
  document.querySelectorAll('[data-ic]').forEach((n) => n.replaceWith(H9.icon(n.dataset.ic)));
})();
