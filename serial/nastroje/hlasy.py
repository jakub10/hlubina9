"""Hlubina 9 – ze scénáře udělá hlasy, hudbu, zvuky a časovou osu pro studio.

    python nastroje/hlasy.py dil01

Čte dily/dil01.json, zapíše vystup/dil01/timeline.json, zvuk.wav a scenar.md.
Hlasy jsou nahrávky ze Speko ve složce hlasy/ (jméno = otisk hlasu a textu).
Cesty robotů počítá hra sama (nastroje/cesty.js → js/data.js), takže chodí
po skutečných chodbách a rampách a nikdy se nepřenesou jinam.
Potřebuje: Python 3, numpy, scipy a Node.
Hudba i zvuky se skládají synteticky, žádné cizí nahrávky.
"""
import hashlib
import json
import math
import os
import subprocess
import sys
import wave

import numpy as np
from scipy import signal

SR = 44100
SERIAL = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HLASY = os.path.join(SERIAL, 'hlasy')
NODE = os.environ.get('NODE', 'node')

# Mapa stanice ze hry (data.js): výška pater
BASE = [0, 6, 3]


# ---------------------------------------------------------------- zvuk: pomocné
def read_wav(path):
    with wave.open(path) as w:
        sr, n, ch = w.getframerate(), w.getnframes(), w.getnchannels()
        a = np.frombuffer(w.readframes(n), dtype=np.int16).astype(np.float32) / 32768
    if ch > 1:
        a = a.reshape(-1, ch).mean(1)
    if sr != SR:
        g = math.gcd(sr, SR)
        a = signal.resample_poly(a, SR // g, sr // g).astype(np.float32)
    return a


def delay(a, ms, gain):
    n = int(SR * ms / 1000)
    out = np.zeros(len(a) + n, np.float32)
    out[:len(a)] += a
    out[n:] += a * gain
    return out


def reverb(a, wet=0.25):
    out = np.zeros(len(a) + int(SR * 0.6), np.float32)
    out[:len(a)] += a
    for ms, g in [(43, 0.5), (71, 0.38), (109, 0.3), (163, 0.22), (241, 0.15), (337, 0.1)]:
        n = int(SR * ms / 1000)
        out[n:n + len(a)] += a * g * wet
    return out


def env(n, attack=0.005, decay=3.0):
    t = np.arange(n) / SR
    return np.minimum(1, t / attack) * np.exp(-t * decay)


def tone(freq, dur, kind='sin', to=None):
    n = int(SR * dur)
    f = np.linspace(freq, to if to else freq, n)
    ph = 2 * np.pi * np.cumsum(f) / SR
    if kind == 'sin':
        return np.sin(ph).astype(np.float32)
    if kind == 'sq':
        return np.tanh(3 * np.sin(ph)).astype(np.float32)
    if kind == 'saw':
        return (2 * ((ph / (2 * np.pi)) % 1) - 1).astype(np.float32)


def noise(dur, seed=1):
    return np.random.default_rng(seed).uniform(-1, 1, int(SR * dur)).astype(np.float32)


def lowpass(a, hz):
    b, c = signal.butter(2, hz / (SR / 2))
    return signal.lfilter(b, c, a).astype(np.float32)


def bandpass(a, lo, hi):
    b, c = signal.butter(2, [lo / (SR / 2), hi / (SR / 2)], 'band')
    return signal.lfilter(b, c, a).astype(np.float32)


# ---------------------------------------------------------------- hlasy (Speko)
def clip_key(text, v):
    return hashlib.sha1(('%s|%s|%s' % (v['speko'], v['id'], text)).encode('utf-8')).hexdigest()[:16]


def pitch(a, semis):
    """Posun výšky hlasu (zrychlí ho nebo zpomalí, jako páska)."""
    if not semis:
        return a
    k = 2 ** (semis / 12)
    n = int(len(a) / k)
    return signal.resample(a, n).astype(np.float32)


def voice(text, v, radio=False):
    path = os.path.join(HLASY, clip_key(text, v) + '.wav')
    if not os.path.exists(path):
        raise SystemExit('Chybí nahrávka repliky ze Speko: %s\n  hlas %s (%s), text: %s\n'
                         '  Nahraj ji přes Speko (audio.synthesize) a ulož pod tímto jménem.' % (path, v['jmeno'], v['speko'], text))
    a = read_wav(path)
    # ořezat ticho na začátku a konci
    idx = np.where(np.abs(a) > 0.01)[0]
    if len(idx):
        a = a[max(0, idx[0] - 400): idx[-1] + 2000]
    a = pitch(a, v.get('pitch', 0))
    fx = v.get('fx', 'robot')
    if radio:
        a = bandpass(a, 400, 3000)
        t = np.arange(len(a)) / SR
        a = a * (0.9 + 0.1 * np.sin(2 * np.pi * 70 * t)) + noise(len(a) / SR + 0.01, 4)[:len(a)] * 0.01
        a = reverb(a, 0.1)
    elif fx == 'robot':
        # lehce kovová barva: krátká ozvěna jako z plechové lucerny
        a = delay(a, 6, 0.28)[:len(a)]
        a = reverb(a, 0.14)
    elif fx == 'stanice':
        a = bandpass(delay(a, 4, 0.6)[:len(a)], 350, 3200)
        a = reverb(a, 0.4)
    else:  # vypravěč
        a = reverb(lowpass(a, 7000), 0.2)
    a = a / (np.abs(a).max() + 1e-6) * 0.9
    return a.astype(np.float32)


# ---------------------------------------------------------------- zvukové efekty
def sfx(name):
    if name == 'alarm':
        parts = [tone(f, 0.28, 'sq') * env(int(SR * 0.28), 0.01, 2) for f in [740, 980] * 4]
        return np.concatenate(parts) * 0.35
    if name == 'jiskra':
        n = noise(0.5, 3) * env(int(SR * 0.5), 0.001, 9)
        z = tone(1800, 0.5, 'saw', 120) * env(int(SR * 0.5), 0.001, 6)
        return (bandpass(n, 1500, 8000) * 0.9 + z * 0.35)
    if name == 'vypadek':
        a = tone(420, 1.4, 'saw', 30) * np.linspace(1, 0, int(SR * 1.4))
        return lowpass(a, 1200) * 0.6
    if name == 'zapnuti':
        a = tone(40, 1.0, 'saw', 380) * np.linspace(0.2, 1, int(SR * 1.0)) * env(int(SR * 1.0), 0.01, 0.8)
        return lowpass(a, 1500) * 0.45
    if name == 'zvon':
        n = int(SR * 3.5)
        t = np.arange(n) / SR
        a = sum(np.sin(2 * np.pi * f * t) * g * np.exp(-t * d) for f, g, d in [(392, 1, 1.1), (392 * 2.76, 0.5, 2), (392 * 5.4, 0.25, 3.5), (196, 0.5, 0.9)])
        return (a * np.minimum(1, t / 0.003) * 0.4).astype(np.float32)
    if name == 'uder':
        n = int(SR * 2.5)
        t = np.arange(n) / SR
        a = np.sin(2 * np.pi * 55 * t) * np.exp(-t * 1.5) + np.sin(2 * np.pi * 82.5 * t) * 0.5 * np.exp(-t * 2)
        a += lowpass(noise(2.5, 5), 300) * np.exp(-t * 6) * 0.8
        return (a * 0.7).astype(np.float32)
    if name == 'napeti':
        n = int(SR * 2.2)
        t = np.arange(n) / SR
        a = sum(np.sin(2 * np.pi * f * t) for f in [110, 116.5, 164.8]) / 3
        return (a * np.sin(np.pi * t / 2.2) ** 2 * 0.5).astype(np.float32)
    if name == 'hlas':
        return tone(1320, 0.14) * env(int(SR * 0.14), 0.003, 12) * 0.4
    if name == 'duch':
        n = int(SR * 3)
        t = np.arange(n) / SR
        a = sum(np.sin(2 * np.pi * f * t + np.sin(t * 5 + f)) for f in [880, 1318, 1760]) / 3
        return (a * np.sin(np.pi * t / 3) ** 2 * 0.3).astype(np.float32)
    raise ValueError('neznámý zvuk: ' + name)


# ---------------------------------------------------------------- hudba (kalimba, pentatonika)
NOTE = lambda n: 440 * 2 ** ((n - 69) / 12)
MOODS = {
    # tóny (MIDI), krok v sekundách, šance na tón, basa, hlasitost
    'klid':   dict(notes=[60, 62, 64, 67, 69, 72, 74, 76], step=0.26, p=0.7, bass=[48, 45, 41, 43], vol=0.22),
    'napeti': dict(notes=[45, 48, 50, 52, 55, 57], step=0.5, p=0.4, bass=[33], vol=0.2, drone=33),
    'porada': dict(notes=[62, 65, 67, 69, 72, 74], step=0.4, p=0.35, bass=[38, 41], vol=0.16, tick=True),
    'zahada': dict(notes=[76, 79, 81, 83, 86, 88], step=0.6, p=0.3, bass=[40], vol=0.16, drone=40),
}


def kalimba(freq, dur=1.6):
    n = int(SR * dur)
    t = np.arange(n) / SR
    a = np.sin(2 * np.pi * freq * t) + 0.35 * np.sin(2 * np.pi * freq * 5.4 * t) * np.exp(-t * 18)
    return (a * np.minimum(1, t / 0.003) * np.exp(-t * 3.2)).astype(np.float32)


def music(segments, total):
    out = np.zeros(int(SR * total) + SR * 3, np.float32)
    for i, (t0, t1, mood) in enumerate(segments):
        if mood not in MOODS:
            continue
        m = MOODS[mood]
        rng = np.random.default_rng(7 + i)
        idx = len(m['notes']) // 2
        t, k = t0, 0
        while t < t1:
            if rng.random() < m['p']:
                idx = int(np.clip(idx + rng.integers(-2, 3), 0, len(m['notes']) - 1))
                a = kalimba(NOTE(m['notes'][idx])) * m['vol'] * (0.7 + 0.3 * rng.random())
                s = int(t * SR); out[s:s + len(a)] += a[:len(out) - s]
            if k % 8 == 0:
                b = kalimba(NOTE(m['bass'][(k // 8) % len(m['bass'])]), 2.5) * m['vol'] * 0.9
                s = int(t * SR); out[s:s + len(b)] += b[:len(out) - s]
            if m.get('tick') and k % 2 == 0:
                c = tone(2400, 0.02) * env(int(SR * 0.02), 0.001, 80) * 0.05
                s = int(t * SR); out[s:s + len(c)] += c
            t += m['step']; k += 1
        if m.get('drone'):
            s0, s1 = int(t0 * SR), int(t1 * SR)
            tt = np.arange(s1 - s0) / SR
            f = NOTE(m['drone'])
            dr = (np.sin(2 * np.pi * f * tt) + 0.5 * np.sin(2 * np.pi * f * 1.5 * tt)) * (0.75 + 0.25 * np.sin(tt * 0.9))
            fade = np.minimum(1, np.minimum(tt / 1.5, (tt[-1] - tt) / 1.5 + 1e-6))
            out[s0:s1] += (dr * fade * m['vol'] * 0.35).astype(np.float32)
    return out


def ambience(segments, total):
    """Tiché hučení stanice a bublinky, jen ve stanici."""
    out = np.zeros(int(SR * total) + SR, np.float32)
    rng = np.random.default_rng(11)
    for t0, t1 in segments:
        s0, s1 = int(t0 * SR), int(t1 * SR)
        tt = np.arange(s1 - s0) / SR
        hum = np.sin(2 * np.pi * 50 * tt) * 0.02 + lowpass(noise(t1 - t0 + 0.1, 9)[:s1 - s0], 200) * 0.05
        out[s0:s1] += hum.astype(np.float32)
        t = t0
        while t < t1 - 0.3:
            t += rng.uniform(0.8, 3)
            f = rng.uniform(500, 1100)
            b = tone(f, 0.08, 'sin', f * 1.8) * env(int(SR * 0.08), 0.002, 30) * 0.05
            s = int(t * SR)
            if s + len(b) < len(out):
                out[s:s + len(b)] += b
    return out


# ---------------------------------------------------------------- časová osa (bez střihů scén)
def yaw_to(src, dst):
    return math.atan2(dst[0] - src[0], dst[1] - src[1])


def routes(reqs):
    """Cesty ze hry: [(z, do)] → seznam bodů {x,y,z,L} po půl metru."""
    data = json.dumps([dict(**{'from': dict(level=a[2], x=a[0], z=a[1])}, to=dict(level=b[2], x=b[0], z=b[1])) for a, b in reqs])
    r = subprocess.run([NODE, os.path.join(SERIAL, 'nastroje', 'cesty.js')], input=data.encode(), capture_output=True, check=True)
    return json.loads(r.stdout)


COLORS = [0x4fe3ff, 0xffa23d, 0xff86c8, 0xfff06a, 0xf1f5ff, 0x6f86ff, 0x8dff7a, 0xff6b5c, 0xa56bff, 0x1fb5a0, 0xc9a06a, 0x66798c, 0x23305e, 0xffc94d]


def compile_episode(name):
    ep = json.load(open(os.path.join(SERIAL, 'dily', name + '.json'), encoding='utf-8'))
    out_dir = os.path.join(SERIAL, 'vystup', name)
    os.makedirs(out_dir, exist_ok=True)
    fps = ep.get('fps', 24)
    cast = ep['cast']

    tl = dict(title=ep['title'], w=ep.get('w', 1280), h=ep.get('h', 720), fps=fps, cast={}, zones=[[0, 'station']], places=[],
              blackout=[[0, False]], robots={}, cam=[], focus=[], talk=[], subs=[], cards=[], fades=[], sparks=[], bubbles=[])
    for k, v in cast.items():
        tl['cast'][k] = dict(name=v['name'], color='#cfefff', look=v.get('look'))
        if v.get('robot', True):
            tl['cast'][k]['color'] = '#%06x' % COLORS[v['look'].get('color', 0)]

    sounds, voices = [], []
    music_seg = []          # [začátek, nálada]
    st = {}                 # stav robota: x, z, L, y, yaw, busy (do kdy jde), off
    walk_end = {}

    def rob(rid):
        if rid not in tl['robots']:
            tl['robots'][rid] = dict(keys=[], yaw=[], show=[[0, 1e9]], off=None, ghost=None, emotes=[])
        return tl['robots'][rid]

    def head(rid):
        s = st[rid]
        return (s['x'], s['z'])

    def set_yaw(rid, y, t):
        st[rid]['yaw'] = y
        rob(rid)['yaw'].append(dict(t=round(t, 3), yaw=round(y, 4)))

    def face(rid, target, t):
        s = st[rid]
        if isinstance(target, (int, float)):
            y = target
        elif isinstance(target, str):
            y = yaw_to(head(rid), head(target))
        else:
            y = yaw_to(head(rid), target)
        set_yaw(rid, y, t)

    for rid, (x, z, L, f, *rest) in ep['start'].items():
        st[rid] = dict(x=x, z=z, L=L, y=BASE[L], yaw=0.0, busy=0.0, off=False)
        rob(rid)['keys'].append(dict(t=0, x=x, y=BASE[L], z=z, L=L))
        if 'off' in rest:          # robot je zhaslý už od začátku dílu
            st[rid]['off'] = True
            rob(rid)['off'] = 0
    for rid, (x, z, L, f, *rest) in ep['start'].items():
        face(rid, f, 0)

    def robotAt(r, t):
        # kde robot je v čase t podle klíčů (lineárně mezi nimi)
        k = r['keys']
        prev = k[0]
        for q in k:
            if q['t'] > t:
                if q['t'] == prev['t']:
                    break
                f = (t - prev['t']) / (q['t'] - prev['t'])
                return dict(x=prev['x'] + (q['x'] - prev['x']) * f, y=prev['y'] + (q['y'] - prev['y']) * f,
                            z=prev['z'] + (q['z'] - prev['z']) * f, L=q['L'])
            prev = q
        return dict(x=prev['x'], y=prev['y'], z=prev['z'], L=prev['L'])

    now = 0.0
    cam = {}
    beats = ep['beats']
    for b in beats:
        if 'cam' in b and isinstance(b['cam'], dict):
            spec = b['cam']
            if 'pos' in spec or 'follow' in spec:
                cam = dict(spec)
            else:
                cam = {**cam, **spec}
                cam.pop('cut', None)
            tl['cam'].append(dict(t=round(now, 3), **cam))
            if 'cut' in spec:
                cam.pop('cut', None)
        elif 'say' in b:
            who = b['say']
            v = cast[who]['voice']
            a = voice(b['text'], v, b.get('radio', False))
            dur = len(a) / SR
            voices.append((now, a))
            tl['subs'].append(dict(t0=round(now, 3), t1=round(now + dur + 0.25, 3), who=who, text=b['text'], radio=b.get('radio', False)))
            if who in st and not b.get('radio'):
                hop = SR // fps
                e = [float(np.sqrt(np.mean(a[i:i + hop] ** 2))) for i in range(0, len(a), hop)]
                mx = max(e) or 1
                tl['talk'].append(dict(who=who, t0=round(now, 3), env=[round(min(1, x / mx * 1.3), 3) for x in e]))
                # kdo stojí blízko, otočí se k mluvčímu; mluvčí k posluchačům
                near = [r for r in st if r != who and not st[r]['off'] and st[r]['busy'] <= now and st[r]['L'] == st[who]['L']
                        and math.dist(head(r), head(who)) < 9]
                for r in near:
                    face(r, who, now + 0.15)
                if near and st[who]['busy'] <= now:
                    cx = sum(st[r]['x'] for r in near) / len(near)
                    cz = sum(st[r]['z'] for r in near) / len(near)
                    face(who, (cx, cz), now)
                if b.get('cam') != 'none':
                    tl['focus'].append(dict(t0=round(now, 3), t1=round(now + dur, 3), who=who))
            now += dur + 0.4
        elif 'wait' in b:
            now += b['wait']
        elif 'walk' in b:
            rid = b['walk']
            s = st[rid]
            t = now + b.get('delay', 0)
            tx, tz, tL = b['to']
            pts = routes([((s['x'], s['z'], s['L']), (tx, tz, tL))])[0]
            if not pts:
                raise SystemExit('Robot %s nenajde cestu do %r' % (rid, b['to']))
            r = rob(rid)
            r['keys'].append(dict(t=round(t, 3), x=s['x'], y=s['y'], z=s['z'], L=s['L']))
            sp = b.get('speed', 2.4)
            prev = pts[0]
            last_dir = s['yaw']
            for q in pts[1:]:
                dist = math.dist((prev['x'], prev['y'], prev['z']), (q['x'], q['y'], q['z']))
                if dist < 1e-4:
                    continue
                t += dist / sp
                r['keys'].append(dict(t=round(t, 3), x=q['x'], y=q['y'], z=q['z'], L=q['L']))
                last_dir = yaw_to((prev['x'], prev['z']), (q['x'], q['z']))
                prev = q
            s.update(x=prev['x'], z=prev['z'], y=prev['y'], L=prev['L'], busy=t)
            set_yaw(rid, last_dir, t)
            walk_end[rid] = t
        elif 'until' in b:
            now = max(now, walk_end.get(b['until'], now) - b.get('before', 0))
        elif 'face' in b:
            face(b['face'], b['to'], now)
        elif 'sfx' in b:
            sounds.append((now, sfx(b['sfx'])))
        elif 'music' in b:
            music_seg.append([now, b['music']])
        elif 'place' in b:
            tl['places'].append([round(now, 3), b['place']])
        elif 'blackout' in b:
            tl['blackout'].append([round(now, 3), b['blackout']])
        elif 'off' in b:
            rid = b['off']
            rob(rid)['off'] = round(now, 3)
            st[rid]['off'] = True
            tl['sparks'].append([round(now, 3), st[rid]['x'], st[rid]['y'] + 1.5, st[rid]['z']])
        elif 'signal' in b:
            # světlo zhaslého robota se vrací jako přelud (nový model, tělo zůstává ležet)
            src = b['signal']
            rid = src + '_signal'
            x, z, L = b['at']
            tl['cast'][rid] = dict(tl['cast'][src])
            st[rid] = dict(x=x, z=z, L=L, y=BASE[L], yaw=0.0, busy=0.0, off=False)
            r = rob(rid)
            r['show'] = [[round(now, 3), 1e9]]
            r['ghost'] = round(now, 3)
            r['keys'].append(dict(t=round(now, 3), x=x, y=BASE[L], z=z, L=L))
            face(rid, 'sroubek', now)
            tl['bubbles'].append([round(now, 3), x, BASE[L] + 1.0, z, 2.5])
        elif 'hide' in b:
            # robot zmizí (třeba odpluje ponorkou), na jeho místě vyletí bublinky
            rid = b['hide']
            rob(rid)['show'] = [[a, min(c, round(now, 3))] for a, c in rob(rid)['show']]
            st[rid]['off'] = True
            bx, by, bz = b.get('bubbles', [st[rid]['x'], st[rid]['y'] + 1, st[rid]['z']])
            tl['bubbles'].append([round(now, 3), bx, by, bz, 3])
        elif 'emote' in b:
            rob(b['emote'])['emotes'].append([round(now, 3), round(now + b.get('dur', 1.5), 3), b['e']])
        elif 'card' in b:
            tl['cards'].append(dict(t0=round(now, 3), t1=round(now + b.get('dur', 3), 3), big=b['card'], small=b.get('small', ''),
                                    dim=b.get('dim', False), size=b.get('size', 84)))
            now += b.get('dur', 3)
        elif 'jump' in b:
            # přesun ve tmě: robot je rovnou na novém místě (rozdělaná chůze se zruší)
            rid = b['jump']
            s = st[rid]
            r = rob(rid)
            pos = robotAt(r, now)
            r['keys'] = [k for k in r['keys'] if k['t'] < now] + [dict(t=round(now, 3), **pos)]
            tx, tz, tL = b['to']
            r['keys'].append(dict(t=round(now + 0.01, 3), x=tx, y=BASE[tL], z=tz, L=tL))
            s.update(x=tx, z=tz, L=tL, y=BASE[tL], busy=now)
            walk_end[rid] = now
            if 'look' in b:
                face(rid, b['look'], now + 0.01)
        elif 'on' in b:
            # opravená lucerna se znovu rozsvítí
            rid = b['on']
            rob(rid)['on'] = round(now, 3)
            st[rid]['off'] = False
            tl['sparks'].append([round(now, 3), st[rid]['x'], st[rid]['y'] + 1.2, st[rid]['z']])
        elif 'fade' in b:
            dd = b.get('dur', 1)
            if b['fade'] == 'in':
                # konec tmy po předchozím zatmění
                tl['fades'] = [[a, (round(now, 3) if (m == 'black' and c > now) else c), m] for a, c, m in tl['fades']]
            tl['fades'].append([round(now, 3), round(now + dd, 3), b['fade']])
            if b['fade'] == 'out':
                now += dd
                tl['fades'].append([round(now, 3), 1e9, 'black'])
        else:
            raise ValueError('neznámý krok scénáře: %r' % b)

    total = max(now, max(walk_end.values() or [0])) + 0.6
    tl['duration'] = round(total, 2)
    # ostatní roboti, kteří zrovna nikam nejdou, zůstávají stát (poslední klíč platí dál)

    # ---- míchání zvuku
    n = int(SR * total) + SR * 4
    vo = np.zeros(n, np.float32)
    for t, a in voices:
        s = int(t * SR)
        vo[s:s + len(a)] += a[:n - s]
    fx = np.zeros(n, np.float32)
    for t, a in sounds:
        s = int(t * SR)
        fx[s:s + len(a)] += a[:n - s]
    segs = [(m[0], (music_seg[i + 1][0] if i + 1 < len(music_seg) else total), m[1]) for i, m in enumerate(music_seg)]
    mu = music(segs, total)[:n]
    mu = np.pad(mu, (0, n - len(mu)))
    am = ambience([(0, total)], total)[:n]
    am = np.pad(am, (0, n - len(am)))
    # hudba se ztiší, když někdo mluví
    duck = np.convolve((np.abs(vo) > 0.02).astype(np.float32), np.ones(SR // 5) / (SR // 5), 'same')
    duck = 1 - 0.55 * np.clip(duck * 4, 0, 1)
    mix = vo * 0.9 + fx * 0.75 + mu * duck + am
    end = int(total * SR)
    mix = mix[:end]
    fo = int(0.8 * SR)
    mix[end - fo:end] *= np.linspace(1, 0, fo)
    mix = mix / (np.abs(mix).max() + 1e-6) * 0.92
    stereo = np.stack([mix, mix], 1)
    with wave.open(os.path.join(out_dir, 'zvuk.wav'), 'wb') as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes((stereo * 32767).astype(np.int16).tobytes())
    json.dump(tl, open(os.path.join(out_dir, 'timeline.json'), 'w', encoding='utf-8'), ensure_ascii=False)
    write_script(ep, os.path.join(out_dir, 'scenar.md'))
    print('Hotovo: %s, délka %.1f s, %d replik' % (name, total, len(voices)))


PLACES = {'Můstek', 'Sonar', 'Skleněný tunel', 'Skleník', 'Generátor'}


def write_script(ep, path):
    """Scénář ke čtení (jako ve filmu): místo, kdo mluví, co se děje."""
    names = {k: v['name'] for k, v in ep['cast'].items()}
    names['ploutev_signal'] = 'Světlo Ploutve'
    where = {(-21, -12): 'do skleníku', (22, 11): 'ke generátoru', (0, 9): 'na můstek'}
    names_where = lambda x, z, lv: ('ke generátoru' if lv == 0 and x > 15 else 'na můstek' if lv == 1 and z > 6 and abs(x) < 6 else 'do doku' if lv == 1 and x > 15 and z < -2 else None)
    L = ['# ' + ep['title'], '', '*Venku, u stanice v hlubině.*', '']
    for b in ep['beats']:
        if 'say' in b:
            L.append('**%s:** %s' % (names[b['say']].upper(), b['text']) + (' *(vysílačkou)*' if b.get('radio') else ''))
        elif 'place' in b:
            L += ['', '## ' + b['place']]
        elif 'walk' in b:
            x, z, lv = b['to']
            kam = where.get((round(x), round(z))) or names_where(x, z, lv)
            if not kam:
                kam = 'do tunelu' if lv == 0 and abs(z - 9) < 2 and abs(x) < 14 else ('k sonaru' if z < -10 and abs(x) < 4 else 'dál')
            L.append('*%s jde %s.*' % (names[b['walk']], kam))
        elif 'blackout' in b:
            L.append('*Zhasnou světla.*' if b['blackout'] else '*Světla se rozsvítí.*')
        elif 'off' in b:
            L.append('*Jiskra! Lucerna robota %s zhasne.*' % names[b['off']])
        elif 'hide' in b:
            L.append('*%s odplouvá ponorkou na hladinu.*' % names[b['hide']])
        elif 'on' in b:
            L.append('*Jiskra! Lucerna robota %s se znovu rozsvítí.*' % names[b['on']])
        elif b.get('fade') == 'out':
            L.append('*(Obraz se ztmaví.)*')
        elif 'signal' in b:
            L.append('*Ve tmě se rozsvítí světlo Ploutve, jako přelud.*')
        elif 'card' in b:
            L.append('> **%s** %s' % (b['card'].replace(chr(10), ' '), b.get('small', '').replace(chr(10), ' · ')))
        elif b.get('sfx') in ('alarm', 'zvon'):
            L.append('*(%s)*' % ('Houká alarm.' if b['sfx'] == 'alarm' else 'Zazní zvon porady.'))
        else:
            continue
        L.append('')
    open(path, 'w', encoding='utf-8').write('\n'.join(L))


if __name__ == '__main__':
    compile_episode(sys.argv[1] if len(sys.argv) > 1 else 'dil01')
