"use client";

import { useEffect, useRef } from "react";

/* A pixel-art koi pond for the bottom of every page: water with drifting ripple cells,
   lily pads, and koi that wander around under them. It is drawn a few dozen pixels tall
   and scaled up with crisp pixels; the width follows the window. */

const ROWS = 40;
const FPS = 20;
const SPINE = 10;
const SEG = 2;
const CELL = 12;

// ImageData stores bytes as RGBA, which a little-endian Uint32 reads back as ABGR.
function rgba(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  return (0xff000000 | ((n & 0xff) << 16) | (n & 0xff00) | (n >>> 16)) >>> 0;
}

const WATER = ["#4b6991", "#556991", "#5f7da5", "#5f7da5", "#5f7da5", "#6987af"].map(rgba);
const RIPPLE = rgba("#6f93c4");
const RIPPLE_BRIGHT = rgba("#7ea2d2");
const GLINT = rgba("#a5b9cd");
const DEEP = rgba("#4b6991");
const SHADOW = rgba("#435a80");
const RIM = rgba("#91a5c3");
const LILY_RIM = rgba("#2a664e");
const LILY = rgba("#37735f");
const LILY_LIGHT = rgba("#418769");
const BLOOM = rgba("#e1e1a5");
const BLOOM_PALE = rgba("#f3f3cf");
const EYE = rgba("#141414");

type KoiColours = {
  edge: number;
  base: number;
  mid: number;
  light: number;
  white: number;
  whiteEdge: number;
  tail: number;
  fin: number;
  finEdge: number;
  barbel: number;
  pattern: "kohaku" | "ogon";
};

const KOHAKU: KoiColours = {
  edge: rgba("#b9524b"),
  base: rgba("#e17d73"),
  mid: rgba("#d7695f"),
  light: rgba("#f29a96"),
  white: rgba("#f3f1ee"),
  whiteEdge: rgba("#c9d3dd"),
  tail: rgba("#cd6969"),
  fin: rgba("#a5b9cd"),
  finEdge: rgba("#91a5c3"),
  barbel: rgba("#cd6969"),
  pattern: "kohaku",
};

const OGON: KoiColours = {
  edge: rgba("#b8622e"),
  base: rgba("#e18741"),
  mid: rgba("#d77341"),
  light: rgba("#ebba51"),
  white: rgba("#fbffff"),
  whiteEdge: rgba("#e4cab1"),
  tail: rgba("#917369"),
  fin: rgba("#a5b9cd"),
  finEdge: rgba("#91a5c3"),
  barbel: rgba("#c0703a"),
  pattern: "ogon",
};

function mulberry32(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
function angDiff(a: number, b: number) {
  let d = (a - b) % (2 * Math.PI);
  if (d > Math.PI) d -= 2 * Math.PI;
  if (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

type Pt = { x: number; y: number };
type Koi = {
  pts: Pt[];
  heading: number;
  speed: number;
  speedTarget: number;
  turn: number;
  turnTarget: number;
  wander: number;
  phase: number;
  colours: KoiColours;
  seed: number;
};

function makeKoi(x: number, y: number, heading: number, colours: KoiColours, seed: number): Koi {
  const pts = Array.from({ length: SPINE }, (_, i) => ({
    x: x - Math.cos(heading) * SEG * i,
    y: y - Math.sin(heading) * SEG * i,
  }));
  return { pts, heading, speed: 6, speedTarget: 6, turn: 0, turnTarget: 0, wander: 0, phase: seed, colours, seed };
}

function swim(k: Koi, all: Koi[], W: number, dt: number, rnd: () => number) {
  k.wander -= dt;
  if (k.wander <= 0) {
    k.turnTarget = (rnd() * 2 - 1) * 0.75;
    k.speedTarget = 4.5 + rnd() * 3.5;
    k.wander = 1.2 + rnd() * 3;
  }
  k.turn += (k.turnTarget - k.turn) * Math.min(1, dt * 1.5);
  const h = k.pts[0];
  let ax = 0;
  let ay = 0;
  const top = 11;
  const bottom = ROWS - 8;
  if (h.y < top) ay += top - h.y;
  if (h.y > bottom) ay -= h.y - bottom;
  if (h.x < 8) ax += (8 - h.x) * 0.5;
  if (h.x > W - 8) ax -= (h.x - (W - 8)) * 0.5;
  for (const o of all) {
    if (o === k) continue;
    for (const p of [o.pts[0], o.pts[6]]) {
      const dx = h.x - p.x;
      const dy = h.y - p.y;
      const d = Math.hypot(dx, dy);
      if (d > 0 && d < 10) {
        ax += (dx / d) * (10 - d) * 0.3;
        ay += (dy / d) * (10 - d) * 0.3;
      }
    }
  }
  let turn = k.turn;
  const push = Math.hypot(ax, ay);
  if (push > 0.01) turn += clamp(angDiff(Math.atan2(ay, ax), k.heading), -1.2, 1.2) * Math.min(2, push * 0.45);
  k.heading += clamp(turn, -1.4, 1.4) * dt;
  k.speed += (k.speedTarget - k.speed) * Math.min(1, dt * 0.8);
  h.x += Math.cos(k.heading) * k.speed * dt;
  h.y += Math.sin(k.heading) * k.speed * dt;
  k.phase += dt * (1.6 + k.speed * 0.35);
  for (let i = 1; i < SPINE; i++) {
    const a = k.pts[i - 1];
    const b = k.pts[i];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const d = Math.hypot(dx, dy) || 1;
    b.x = a.x + (dx / d) * SEG;
    b.y = a.y + (dy / d) * SEG;
  }
}

// The spine as drawn: the swimming wave added on, plus two points for the tail fin.
function bodyPoints(k: Koi): Pt[] {
  const q: Pt[] = [];
  for (let i = 0; i < SPINE; i++) {
    const a = k.pts[Math.max(0, i - 1)];
    const b = k.pts[Math.min(SPINE - 1, i + 1)];
    const tl = Math.hypot(a.x - b.x, a.y - b.y) || 1;
    const tx = (a.x - b.x) / tl;
    const ty = (a.y - b.y) / tl;
    const s = i / (SPINE - 1);
    const w = Math.sin(k.phase * 2 - i * 0.6) * 0.9 * s * s;
    q.push({ x: k.pts[i].x - ty * w, y: k.pts[i].y + tx * w });
  }
  const l = q[SPINE - 1];
  const p = q[SPINE - 2];
  const dl = Math.hypot(l.x - p.x, l.y - p.y) || 1;
  const dx = (l.x - p.x) / dl;
  const dy = (l.y - p.y) / dl;
  const sw = Math.sin(k.phase * 2 - SPINE * 0.6) * 0.5;
  const ex = dx - dy * sw;
  const ey = dy + dx * sw;
  q.push({ x: l.x + ex * SEG, y: l.y + ey * SEG }, { x: l.x + ex * SEG * 2.2, y: l.y + ey * SEG * 2.2 });
  return q;
}

// Koi are plump: a round head, a full body just behind it, then a quick taper to the tail.
function radius(t: number) {
  if (t < 0.12) return 2.6 + (t / 0.12) * 1.3;
  if (t < 0.36) return 3.9 + ((t - 0.12) / 0.24) * 0.4;
  return Math.max(0, 4.3 * Math.pow(Math.max(0, 1 - (t - 0.36) / 0.62), 1.3));
}

function koiPixel(k: Koi, q: Pt[], px: number, py: number): number {
  let best = Infinity;
  let bs = 0;
  let bu = 0;
  let side = 1;
  let past = false;
  for (let s = 0; s < q.length - 1; s++) {
    const a = q[s];
    const b = q[s + 1];
    const abx = b.x - a.x;
    const aby = b.y - a.y;
    const len2 = abx * abx + aby * aby || 1;
    const raw = ((px - a.x) * abx + (py - a.y) * aby) / len2;
    const u = clamp(raw, 0, 1);
    const cx = a.x + abx * u;
    const cy = a.y + aby * u;
    const d2 = (px - cx) * (px - cx) + (py - cy) * (py - cy);
    if (d2 < best) {
      best = d2;
      bs = s;
      bu = u;
      past = s === q.length - 2 && raw > 1;
      side = abx * (py - a.y) - aby * (px - a.x) >= 0 ? 1 : -1;
    }
  }
  if (past) return 0;
  const t = (bs + bu) / (SPINE - 1);
  const ad = Math.sqrt(best);
  const d = ad * side;
  const c = k.colours;
  const r = t < 0.97 ? radius(t) : 0;

  if (ad <= r) {
    const white =
      c.pattern === "kohaku"
        ? t > 0.15 && Math.sin(t * 10.5 + k.seed) + 0.7 * Math.sin(t * 4.3 - d * 0.8 + k.seed * 1.7) > 0.8
        : (t > 0.24 && t < 0.32 && ad > 0.8) || (t > 0.4 && Math.sin(t * 15 + d * 1.2 + k.seed) > 0.92);
    if (r - ad < 0.8) return white ? c.whiteEdge : c.edge;
    if (white) return c.white;
    if (ad < 0.7 && t > 0.06 && t < 0.86) return c.light;
    if (d < -r * 0.45) return c.mid;
    return c.base;
  }
  if (t > 0.78) {
    const fan = (t - 0.78) * 11;
    if (t > 1.12 && ad < (t - 1.12) * 9) return 0;
    if (ad <= fan) return ad < 0.8 ? c.tail : fan - ad < 0.8 ? c.finEdge : c.fin;
    return 0;
  }
  // Pectoral fins sweep back from behind the head; the pelvic fins are smaller.
  const o = ad - r;
  const flap = 2.8 + 0.7 * Math.sin(k.phase * 1.4 + (side > 0 ? 0 : 1.6));
  if (o < flap && t > 0.2 + o * 0.05 && t < 0.3 + o * 0.08) return flap - o < 0.9 ? c.finEdge : c.fin;
  const flap2 = 1.6 + 0.4 * Math.sin(k.phase * 1.4 + 0.8);
  if (o < flap2 && t > 0.56 + o * 0.04 && t < 0.63 + o * 0.06) return c.fin;
  return 0;
}

type Pond = {
  W: number;
  gx: number;
  bx: Float32Array;
  by: Float32Array;
  ph: Float32Array;
  sx: Float32Array;
  sy: Float32Array;
  shade: Uint8Array;
  bright: Uint8Array;
  edge: Uint8Array;
  deep: Uint8Array;
  glint: Uint8Array;
  pads: Uint32Array;
  padShadow: Uint8Array;
};

function makePond(W: number): Pond {
  const rnd = mulberry32(20261215);
  const gx = Math.ceil(W / CELL) + 2;
  const gy = Math.ceil(ROWS / CELL) + 2;
  const n = gx * gy;
  const bx = new Float32Array(n);
  const by = new Float32Array(n);
  const ph = new Float32Array(n);
  const shade = new Uint8Array(n);
  const bright = new Uint8Array(n);
  for (let j = 0; j < gy; j++) {
    for (let i = 0; i < gx; i++) {
      const s = j * gx + i;
      bx[s] = (i - 1 + 0.2 + 0.6 * rnd()) * CELL;
      by[s] = (j - 1 + 0.2 + 0.6 * rnd()) * CELL;
      ph[s] = rnd() * Math.PI * 2;
      shade[s] = Math.floor(rnd() * WATER.length);
      bright[s] = rnd() < 0.55 ? 1 : 0;
    }
  }
  const edge = new Uint8Array(W);
  for (let x = 0; x < W; x++) {
    edge[x] = clamp(Math.round(1.6 + 1.1 * Math.sin(x * 0.19 + 0.4) + 0.7 * Math.sin(x * 0.071 + 2.3)), 0, 4);
  }
  const deep = new Uint8Array(W * ROWS);
  const glint = new Uint8Array(W * ROWS);
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < W; x++) {
      const v = Math.sin(x * 0.05 + 0.7) + Math.sin(x * 0.023 - y * 0.11 + 2.1) + 0.6 * Math.sin(y * 0.3 + x * 0.01);
      deep[y * W + x] = v < -1.2 ? 1 : 0;
      glint[y * W + x] = rnd() < 0.06 ? 1 : 0;
    }
  }

  const pads = new Uint32Array(W * ROWS);
  const padShadow = new Uint8Array(W * ROWS);
  const placed: { x: number; y: number; r: number }[] = [];
  const place = (count: number, rMin: number, rMax: number, bloomChance: number) => {
    for (let tries = 0, made = 0; made < count && tries < count * 40; tries++) {
      const r = rMin + rnd() * (rMax - rMin);
      const cx = -2 + rnd() * (W + 4);
      const cy = 9 + rnd() * (ROWS - 5);
      if (placed.some((p) => Math.hypot(p.x - cx, p.y - cy) < p.r + r + 3)) continue;
      placed.push({ x: cx, y: cy, r });
      made++;
      const notch = rnd() * Math.PI * 2;
      const notchHalf = 0.28 + rnd() * 0.18;
      for (let y = Math.floor(cy - r - 1); y <= Math.ceil(cy + r + 1); y++) {
        for (let x = Math.floor(cx - r - 1); x <= Math.ceil(cx + r + 1); x++) {
          if (x < 0 || x >= W || y < 0 || y >= ROWS || y <= edge[x] + 1) continue;
          const dx = x + 0.5 - cx;
          const dy = y + 0.5 - cy;
          const d = Math.hypot(dx, dy);
          if (d > r) continue;
          if (d > 0.9 && Math.abs(angDiff(Math.atan2(dy, dx), notch)) < notchHalf) continue;
          const i = y * W + x;
          pads[i] = d > r - 1 ? LILY_RIM : -dx * 0.6 - dy * 0.8 > r * 0.3 ? LILY_LIGHT : LILY;
        }
      }
      if (rnd() < bloomChance) {
        // A small pale glint on the pad, like the checkmark highlights in pixel ponds.
        const a = notch + Math.PI;
        const ox = Math.round(cx + Math.cos(a) * r * 0.35);
        const oy = Math.round(cy + Math.sin(a) * r * 0.35);
        const mark: [number, number, number][] = [
          [0, 0, BLOOM],
          [1, 1, BLOOM_PALE],
          [2, 0, BLOOM],
          [3, -1, BLOOM_PALE],
        ];
        for (const [mx, my, col] of mark) {
          const x = ox + mx - 1;
          const y = oy + my;
          if (x >= 0 && x < W && y >= 0 && y < ROWS && pads[y * W + x]) pads[y * W + x] = col;
        }
      }
    }
  };
  place(Math.max(2, Math.round(W / 55)), 4.5, 7.5, 0.6);
  place(Math.round(W / 30), 1.6, 2.8, 0);
  for (let y = 0; y < ROWS - 1; y++) {
    for (let x = 0; x < W - 1; x++) {
      const i = y * W + x;
      if (pads[i] && !pads[i + W + 1]) padShadow[i + W + 1] = 1;
    }
  }
  return { W, gx, bx, by, ph, sx: new Float32Array(n), sy: new Float32Array(n), shade, bright, edge, deep, glint, pads, padShadow };
}

function drawWater(p: Pond, buf: Uint32Array, time: number) {
  const { W, gx, bx, by, ph, sx, sy, shade, bright, edge, deep, glint, padShadow } = p;
  for (let s = 0; s < bx.length; s++) {
    sx[s] = bx[s] + 1.3 * Math.sin(time * 0.45 + ph[s]);
    sy[s] = by[s] + 1.0 * Math.cos(time * 0.35 + ph[s] * 1.7);
  }
  for (let y = 0; y < ROWS; y++) {
    const cj = ((y / CELL) | 0) + 1;
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const e = edge[x];
      if (y < e) {
        buf[i] = 0;
        continue;
      }
      if (y === e) {
        buf[i] = RIM;
        continue;
      }
      if (y === e + 1) {
        buf[i] = RIPPLE_BRIGHT;
        continue;
      }
      const ci = ((x / CELL) | 0) + 1;
      let d1 = Infinity;
      let d2 = Infinity;
      let n1 = 0;
      let n2 = 0;
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          const s = (cj + dj) * gx + ci + di;
          const dx = x + 0.5 - sx[s];
          const dy = y + 0.5 - sy[s];
          const d = dx * dx + dy * dy;
          if (d < d1) {
            d2 = d1;
            n2 = n1;
            d1 = d;
            n1 = s;
          } else if (d < d2) {
            d2 = d;
            n2 = s;
          }
        }
      }
      // Only some cell edges catch the light, so the ripples read as a loose net, not tiles.
      const lit = bright[n1] | bright[n2];
      const border = lit > 0 && (n1 * 7 + n2 * 13) % 3 !== 0 && Math.sqrt(d2) - Math.sqrt(d1) < 1.05;
      let col = border ? (bright[n1] && bright[n2] ? RIPPLE_BRIGHT : RIPPLE) : WATER[shade[n1]];
      if (!border && deep[i]) col = DEEP;
      if (border && bright[n1] && glint[i]) col = GLINT;
      if (padShadow[i]) col = SHADOW;
      buf[i] = col;
    }
  }
}

// Rasterises one koi into a list of pixels; the first `body` entries cast a shadow.
function koiPixels(k: Koi, W: number) {
  const q = bodyPoints(k);
  const idx: number[] = [];
  const col: number[] = [];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of q) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minY = Math.min(minY, p.y);
    maxY = Math.max(maxY, p.y);
  }
  const x0 = Math.max(0, Math.floor(minX - 7));
  const x1 = Math.min(W - 1, Math.ceil(maxX + 7));
  const y0 = Math.max(0, Math.floor(minY - 7));
  const y1 = Math.min(ROWS - 1, Math.ceil(maxY + 7));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const c = koiPixel(k, q, x + 0.5, y + 0.5);
      if (c) {
        idx.push(y * W + x);
        col.push(c);
      }
    }
  }
  const body = idx.length;
  const set = (x: number, y: number, c: number) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    if (xi >= 0 && xi < W && yi >= 0 && yi < ROWS) {
      idx.push(yi * W + xi);
      col.push(c);
    }
  };
  const fl = Math.hypot(q[0].x - q[1].x, q[0].y - q[1].y) || 1;
  const fx = (q[0].x - q[1].x) / fl;
  const fy = (q[0].y - q[1].y) / fl;
  const steps = k.colours.pattern === "ogon" ? 4 : 3;
  for (const s of [1, -1]) {
    set(q[0].x - fx * 0.4 - fy * s * 2.2, q[0].y - fy * 0.4 + fx * s * 2.2, EYE);
    let bx = q[0].x + fx * 2.2 - fy * s * 0.9;
    let by = q[0].y + fy * 2.2 + fx * s * 0.9;
    let a = Math.atan2(fy, fx) + s * (1.3 + 0.25 * Math.sin(k.phase * 1.7 + s));
    for (let j = 0; j < steps; j++) {
      bx += Math.cos(a) * 0.6;
      by += Math.sin(a) * 0.6;
      a += s * 0.12;
      set(bx, by, k.colours.barbel);
    }
  }
  return { idx, col, body };
}

const KOI_LOOKS: [KoiColours, number][] = [
  [KOHAKU, 1.3],
  [OGON, 4.1],
  [KOHAKU, 2.6],
  [OGON, 5.7],
];

export default function KoiPond() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!wrap || !canvas || !ctx) return;

    const rnd = mulberry32(7);
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let pond: Pond | null = null;
    let img: ImageData | null = null;
    let buf: Uint32Array | null = null;
    let water: Uint32Array | null = null;
    let waterAt = -Infinity;
    let koi: Koi[] = [];
    let time = 0;
    let visible = false;
    let raf = 0;
    let last = 0;

    const draw = () => {
      if (!pond || !img || !buf || !water) return;
      // The ripples drift slowly, so they only need redrawing a few times a second.
      if (time - waterAt >= 0.2) {
        drawWater(pond, water, time);
        waterAt = time;
      }
      buf.set(water);
      const W = pond.W;
      const drawn = koi.map((k) => koiPixels(k, W));
      // Shadows first, one pixel right and two down, so no koi's shadow lands on another koi.
      for (const { idx, body } of drawn) {
        for (let j = 0; j < body; j++) {
          const i = idx[j];
          const t = i + 2 * W + 1;
          if (t < buf.length && (i % W) + 1 < W && buf[t]) buf[t] = SHADOW;
        }
      }
      for (const { idx, col } of drawn) for (let j = 0; j < idx.length; j++) buf[idx[j]] = col[j];
      const { pads } = pond;
      for (let i = 0; i < pads.length; i++) if (pads[i]) buf[i] = pads[i];
      ctx.putImageData(img, 0, 0);
      wrap.dataset.ready = "";
    };

    const step = (dt: number) => {
      if (!pond) return;
      time += dt;
      for (const k of koi) swim(k, koi, pond.W, dt, rnd);
    };

    const resize = () => {
      const { width, height } = wrap.getBoundingClientRect();
      if (!width || !height) return;
      const W = Math.max(40, Math.ceil(width / (height / ROWS)));
      if (pond?.W === W) return;
      pond = makePond(W);
      canvas.width = W;
      canvas.height = ROWS;
      img = ctx.createImageData(W, ROWS);
      buf = new Uint32Array(img.data.buffer);
      water = new Uint32Array(W * ROWS);
      waterAt = -Infinity;
      const count = W > 380 ? 4 : W > 220 ? 3 : 2;
      const fresh = koi.length === 0;
      koi = koi.slice(0, count);
      for (let i = koi.length; i < count; i++) {
        const [colours, seed] = KOI_LOOKS[i];
        koi.push(makeKoi(W * ((i + 0.5) / count), 18 + (i % 2) * 12, i % 2 ? Math.PI : 0, colours, seed));
      }
      for (const k of koi) {
        if (k.pts[0].x > W + 4) {
          const shift = k.pts[0].x - (W - 10);
          for (const p of k.pts) p.x -= shift;
        }
      }
      // Let new koi swim for a moment so they start mid-stroke instead of ruler-straight.
      if (fresh) for (let i = 0; i < 60; i++) step(0.05);
      draw();
    };

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (now - last < 1000 / FPS) return;
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      step(dt);
      draw();
    };

    const sync = () => {
      const run = visible && !document.hidden && !motion.matches;
      if (run && !raf) {
        last = performance.now();
        raf = requestAnimationFrame(frame);
      } else if (!run && raf) {
        cancelAnimationFrame(raf);
        raf = 0;
      }
    };

    const ro = new ResizeObserver(resize);
    ro.observe(wrap);
    const io = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      sync();
    });
    io.observe(wrap);
    document.addEventListener("visibilitychange", sync);
    motion.addEventListener("change", sync);
    resize();

    return () => {
      ro.disconnect();
      io.disconnect();
      document.removeEventListener("visibilitychange", sync);
      motion.removeEventListener("change", sync);
      cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <div ref={wrapRef} className="koi-pond" aria-hidden="true">
      <canvas ref={canvasRef} />
    </div>
  );
}
