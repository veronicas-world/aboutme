"use client";

import { useEffect, useRef } from "react";

/* A pixel-art koi pond for the bottom of every page: water with drifting ripple cells,
   lily pads, and koi that wander around under them. It is drawn 80 pixels tall and
   scaled up with crisp pixels; the width follows the window. */

const ROWS = 80;
const FPS = 20;
const SPINE = 18;
const TAIL = 8;
const SEG = 2.4;
const BODY = (SPINE - 1) * SEG;
const CELL = 24;
const MAX_BEND = 0.15;

// ImageData stores bytes as RGBA, which a little-endian Uint32 reads back as ABGR.
function rgba(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  return (0xff000000 | ((n & 0xff) << 16) | (n & 0xff00) | (n >>> 16)) >>> 0;
}

function mix(a: number, b: number, t: number) {
  const u = 255 - t;
  const r = ((a & 0xff) * u + (b & 0xff) * t) / 255;
  const g = (((a >>> 8) & 0xff) * u + ((b >>> 8) & 0xff) * t) / 255;
  const bl = (((a >>> 16) & 0xff) * u + ((b >>> 16) & 0xff) * t) / 255;
  return (0xff000000 | ((bl | 0) << 16) | ((g | 0) << 8) | (r | 0)) >>> 0;
}

const WATER = ["#4b6991", "#556991", "#5f7da5", "#5f7da5", "#5f7da5", "#5a78a0", "#6987af"].map(rgba);
const LIGHT_WATER = rgba("#6987af");
const RIPPLE = rgba("#6f93c4");
const RIPPLE_BRIGHT = rgba("#7ea2d2");
const RIPPLE_SHADE = rgba("#506d96");
const GLINT = rgba("#a5b9cd");
const SPECK = rgba("#91a5c3");
const DEEP = rgba("#4b6991");
const SHADOW = rgba("#2c3f60");
const RIM = rgba("#91a5c3");
const RIM_LIGHT = rgba("#a5b9cd");
const BLOOM = rgba("#e1e1a5");
const BLOOM_PALE = rgba("#e6f1c7");
const BLOOM_SHADE = rgba("#aec78e");
const EYE = rgba("#141414");

const LILY_COLOURS: Record<string, number | undefined> = {
  A: rgba("#f3d6e5"),
  B: rgba("#e7b5d0"),
  C: rgba("#e096a8"),
  D: rgba("#cf718b"),
  E: rgba("#a95f74"),
  W: rgba("#f4eda2"),
  Y: rgba("#e7cb79"),
  O: rgba("#e3a04f"),
  G: rgba("#b9a862"),
};
const LILY = [
  "........C........",
  "....C..CCC..C....",
  "...CC..CDC..CC...",
  "..CCDC.CDC.CDCC..",
  "B.CCDCCCDCCCDCC.B",
  "BB.CDDCCDCCDDC.BB",
  "BBBCCDCDDDCDCCBBB",
  ".BBBCCBCACBCCBBB.",
  ".ABBBCBBABBCBBBA.",
  "..ABBBCBBBCBBBA..",
  "...AABBCBCBBAA...",
  ".....EEEEEEE.....",
];
const LILY_SMALL = [
  ".....C.....",
  "..C..C..C..",
  "..CDCDCDC..",
  "B.CDCDCDC.B",
  "BBCCDDDCCBB",
  ".BBCBABCBB.",
  "..ABBCBBA..",
  "...EEEEE...",
];
const LILY_YELLOW = [
  "...O...",
  ".O.W.O.",
  ".WOWOW.",
  "WWYWYWW",
  ".WYYYW.",
  "..GGG..",
];
const LILY_BUD = [
  ".A..",
  "ABB.",
  "BCCD",
  ".CD.",
  "..E.",
];
const EYE_RIM = rgba("#3a2a26");

type PadColours = { rim: number; base: number; light: number; vein: number };
const PAD_GREEN: PadColours = {
  rim: rgba("#2a664e"),
  base: rgba("#37735f"),
  light: rgba("#418769"),
  vein: rgba("#2f6b55"),
};
const PAD_DARK: PadColours = {
  rim: rgba("#234f37"),
  base: rgba("#2a5b3d"),
  light: rgba("#3d7050"),
  vein: rgba("#26553a"),
};

type KoiColours = {
  edge: number;
  base: number;
  mid: number;
  light: number;
  spark: number;
  white: number;
  whiteShade: number;
  whiteEdge: number;
  rimLight: number;
  tail: number;
  tailLight: number;
  tailDark: number;
  fin: number;
  finRay: number;
  finEdge: number;
  barbel: number;
  pattern: "kohaku" | "ogon";
};

const KOHAKU: KoiColours = {
  edge: rgba("#b0473f"),
  base: rgba("#de6f64"),
  mid: rgba("#cc5d56"),
  light: rgba("#f19998"),
  spark: rgba("#f8bdb8"),
  white: rgba("#f3fcff"),
  whiteShade: rgba("#d5dfe8"),
  whiteEdge: rgba("#c3cdd8"),
  rimLight: rgba("#f6c9c4"),
  tail: rgba("#d7695f"),
  tailLight: rgba("#e8918a"),
  tailDark: rgba("#b9524b"),
  fin: rgba("#a5b9cd"),
  finRay: rgba("#bccbdc"),
  finEdge: rgba("#d8e2ec"),
  barbel: rgba("#b9524b"),
  pattern: "kohaku",
};

const OGON: KoiColours = {
  edge: rgba("#b8622e"),
  base: rgba("#e18741"),
  mid: rgba("#d77341"),
  light: rgba("#ebba51"),
  spark: rgba("#f5d98a"),
  white: rgba("#fbffff"),
  whiteShade: rgba("#e4cab1"),
  whiteEdge: rgba("#d9bfa6"),
  rimLight: rgba("#d6e0ea"),
  tail: rgba("#917369"),
  tailLight: rgba("#a98d7c"),
  tailDark: rgba("#705e50"),
  fin: rgba("#a5b9cd"),
  finRay: rgba("#88a2c3"),
  finEdge: rgba("#c6d4e2"),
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
  const pts = Array.from({ length: SPINE + TAIL }, (_, i) => ({
    x: x - Math.cos(heading) * SEG * i,
    y: y - Math.sin(heading) * SEG * i,
  }));
  return { pts, heading, speed: 12, speedTarget: 12, turn: 0, turnTarget: 0, wander: 0, phase: seed, colours, seed };
}

function swim(k: Koi, all: Koi[], W: number, dt: number, rnd: () => number) {
  k.wander -= dt;
  if (k.wander <= 0) {
    k.turnTarget = (rnd() * 2 - 1) * 0.75;
    k.speedTarget = 9 + rnd() * 7;
    k.wander = 1.2 + rnd() * 3;
  }
  k.turn += (k.turnTarget - k.turn) * Math.min(1, dt * 1.5);
  const h = k.pts[0];
  let ax = 0;
  let ay = 0;
  const top = 22;
  const bottom = ROWS - 16;
  if (h.y < top) ay += (top - h.y) * 0.5;
  if (h.y > bottom) ay -= (h.y - bottom) * 0.5;
  if (h.x < 16) ax += (16 - h.x) * 0.25;
  if (h.x > W - 16) ax -= (h.x - (W - 16)) * 0.25;
  for (const o of all) {
    if (o === k) continue;
    for (const p of [o.pts[0], o.pts[9]]) {
      const dx = h.x - p.x;
      const dy = h.y - p.y;
      const d = Math.hypot(dx, dy);
      if (d > 0 && d < 20) {
        ax += (dx / d) * (20 - d) * 0.15;
        ay += (dy / d) * (20 - d) * 0.15;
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
  k.phase += dt * (1.6 + k.speed * 0.175);
  // Each joint can only bend so far, so in a tight turn the body sweeps wide instead of
  // folding the tail back against the head.
  let prev = k.heading + Math.PI;
  for (let i = 1; i < k.pts.length; i++) {
    const a = k.pts[i - 1];
    const b = k.pts[i];
    let ang = Math.atan2(b.y - a.y, b.x - a.x);
    ang = prev + clamp(angDiff(ang, prev), -MAX_BEND, MAX_BEND);
    b.x = a.x + Math.cos(ang) * SEG;
    b.y = a.y + Math.sin(ang) * SEG;
    prev = ang;
  }
}

// The spine as drawn, with the swimming wave added on. The tail trails the body's path,
// so it curls as the koi turns.
function bodyPoints(k: Koi): Pt[] {
  const n = k.pts.length;
  const q: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const a = k.pts[Math.max(0, i - 1)];
    const b = k.pts[Math.min(n - 1, i + 1)];
    const tl = Math.hypot(a.x - b.x, a.y - b.y) || 1;
    const tx = (a.x - b.x) / tl;
    const ty = (a.y - b.y) / tl;
    const s = Math.min(1.5, i / (SPINE - 1));
    const w = Math.sin(k.phase * 2 - i * 0.32) * 1.8 * s * s;
    q.push({ x: k.pts[i].x - ty * w, y: k.pts[i].y + tx * w });
  }
  return q;
}

// Koi are plump: a round head, a full body just behind it, then a taper to a narrow tail root.
function radius(t: number) {
  if (t < 0.12) return 4.6 + (t / 0.12) * 1.8;
  if (t < 0.34) return 6.4 + ((t - 0.12) / 0.22) * 0.5;
  return 1.1 + 5.8 * Math.pow(Math.max(0, 1 - (t - 0.34) / 0.66), 1.2);
}

// koiPixel returns a colour and leaves its opacity here, plus whether it is a fin.
let alphaOut = 255;
let finOut = false;
// Fin beats for the koi being drawn, worked out once per frame rather than per pixel.
let flapRight = 0;
let flapLeft = 0;
let flap2Right = 0;
let flap2Left = 0;
let sweepRight: [number, number] = [0, 1];
let sweepLeft: [number, number] = [0, 1];
const SWEEP2: [number, number] = [Math.sin(0.7), Math.cos(0.7)];
function setFins(k: Koi) {
  flapRight = Math.sin(k.phase * 1.4);
  flapLeft = Math.sin(k.phase * 1.4 + 1.6);
  flap2Right = Math.sin(k.phase * 1.4 + 0.8);
  flap2Left = Math.sin(k.phase * 1.4 + 2);
  const sr = 0.6 + 0.15 * flapRight;
  const sl = 0.6 + 0.15 * flapLeft;
  sweepRight = [Math.sin(sr), Math.cos(sr)];
  sweepLeft = [Math.sin(sl), Math.cos(sl)];
}

// Colours one pixel, given the nearest point on the spine: si is how far along it (in
// spine points), (bcx, bcy) where it is, and side which side of the spine the pixel is on.
function koiPixel(k: Koi, px: number, py: number, si: number, best: number, bcx: number, bcy: number, side: number): number {
  alphaOut = 255;
  finOut = false;
  const c = k.colours;
  const sPx = si * SEG;
  const ad = Math.sqrt(best);

  if (si >= SPINE - 1) {
    // The tail: a fan of streaky rays that splits into two lobes at the end.
    const tt = (si - (SPINE - 1)) / TAIL;
    const wT = 1.2 + 5.8 * Math.pow(Math.min(1, tt / 0.75), 0.8);
    if (ad > wT) return 0;
    if (tt > 0.72 && ad < (tt - 0.72) * 9) return 0;
    alphaOut = Math.round(245 - 80 * tt);
    finOut = true;
    if (wT - ad < 0.9) return c.tailLight;
    if (ad < 0.9 && tt < 0.45) return c.tailDark;
    return ((ad / 2) | 0) % 3 === 1 ? c.tailLight : c.tail;
  }

  const t = si / (SPINE - 1);
  const r = radius(t);
  if (ad <= r) {
    const n = (ad / r) * side;
    const lit = ad > 0.01 ? (-((px - bcx) * 0.6 + (py - bcy) * 0.8) / ad) * (ad / r) : 0;
    let white: boolean;
    if (c.pattern === "kohaku") {
      const f =
        Math.sin(t * 9 + k.seed) + 0.6 * Math.sin(t * 4.3 - n * 2.2 + k.seed * 1.7) + 0.3 * Math.sin(n * 4 + t * 17);
      white = t > 0.06 && t < 0.92 && f > 0.4;
    } else {
      const w = 0.02 * Math.sin(n * 7 + k.seed);
      const flank = k.seed > 5 ? 1 : -1;
      white =
        (t > 0.26 + w && t < 0.34 - w) ||
        (t > 0.5 + w && t < 0.6 - w && n * flank > 0.3) ||
        (t > 0.72 && t < 0.77 + w && n * flank < -0.45);
    }
    if (r - ad < 1) return white ? c.whiteEdge : lit > 0.35 ? c.rimLight : c.edge;
    if (white) return lit < -0.45 ? c.whiteShade : c.white;
    // The gill line, curving back across the head.
    if (Math.abs(sPx - (0.19 * BODY + 1.8 * n * n)) < 0.55 && Math.abs(n) < 0.8) return c.mid;
    if (c.pattern === "ogon") {
      const sw = 0.16 + 0.06 * Math.sin(t * 14 + k.seed);
      if (t > 0.08 && t < 0.88 && Math.abs(n) < sw) return Math.sin(sPx * 1.3 + k.seed) > 0.75 ? c.spark : c.light;
    } else if (t > 0.05 && t < 0.85 && lit > 0.25 && lit < 0.62) {
      return Math.sin(sPx * 1.1 + k.seed) > 0.85 ? c.spark : c.light;
    }
    if (lit < -0.45) return c.mid;
    if (t < 0.05 && lit < 0.1) return c.mid;
    return c.base;
  }

  // Pectoral fins are big translucent leaves that sweep back from behind the head;
  // the pelvic fins further back are smaller.
  const o = ad - r;
  const a = sPx - 0.2 * BODY;
  if (a > -2 && a < 14) {
    const flap = side > 0 ? flapRight : flapLeft;
    const fin = finLeaf(a, o, 5.4 + 1 * flap, 3, side > 0 ? sweepRight : sweepLeft);
    if (fin) {
      alphaOut = 200;
      finOut = true;
      return fin === 2 ? c.finEdge : fin === 3 ? c.finRay : c.fin;
    }
  }
  const a2 = sPx - 0.56 * BODY;
  if (a2 < -2 || a2 > 9) return 0;
  const flap2 = side > 0 ? flap2Right : flap2Left;
  const fin2 = finLeaf(a2, o, 3.2 + 0.5 * flap2, 1.8, SWEEP2);
  if (fin2) {
    alphaOut = 175;
    finOut = true;
    return fin2 === 2 ? c.finEdge : c.fin;
  }
  return 0;
}

// A leaf-shaped fin in body coordinates: a is distance back from the fin root, o is distance
// out from the body. Returns 0 outside, 1 fin, 2 edge, 3 a darker ray.
function finLeaf(a: number, o: number, len: number, wide: number, sweep: [number, number]) {
  const [ux, uy] = sweep;
  const ca = a - ux * (len - 0.6);
  const co = o - uy * (len - 0.6);
  const along = (ca * ux + co * uy) / len;
  const across = (co * ux - ca * uy) / wide;
  const v = along * along + across * across;
  if (v > 1) return 0;
  if (v > 0.62) return 2;
  return ((across + 1) * 1.6) % 2 < 1 ? 3 : 1;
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
  jit: Float32Array;
  deep: Uint8Array;
  glint: Uint8Array;
  speck: Float32Array;
  blot: Float32Array;
  colWave: Float32Array;
  rowWave: Float32Array;
  pads: Uint32Array;
  padList: Uint32Array;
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
    edge[x] = clamp(Math.round(3.2 + 2.2 * Math.sin(x * 0.095 + 0.4) + 1.4 * Math.sin(x * 0.0355 + 2.3)), 0, 8);
  }
  // Nudging each 2x2 block a little makes the cell borders step like hand-placed pixels.
  const jit = new Float32Array(W * ROWS * 2);
  const bw = (W >> 1) + 1;
  const blocks = new Float32Array(bw * ((ROWS >> 1) + 1) * 2).map(() => (rnd() - 0.5) * 1.3);
  const deep = new Uint8Array(W * ROWS);
  const glint = new Uint8Array(W * ROWS);
  const speck = new Float32Array(W * ROWS);
  const blot = new Float32Array(W * ROWS);
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const b = ((y >> 1) * bw + (x >> 1)) * 2;
      jit[i * 2] = blocks[b];
      jit[i * 2 + 1] = blocks[b + 1];
      blot[i] = 0.5 * Math.sin((x + blocks[b]) * 0.045 - (y + blocks[b + 1]) * 0.08) + 0.25 * Math.sin(x * 0.13 + y * 0.21);
      const v = Math.sin(x * 0.025 + 0.7) + Math.sin(x * 0.0115 - y * 0.055 + 2.1) + 0.6 * Math.sin(y * 0.15 + x * 0.005);
      deep[i] = v < -1.2 ? 1 : 0;
      glint[i] = rnd() < 0.05 ? 1 : 0;
      if (x > 0 && speck[i - 1] === 0 && rnd() < 0.003) {
        const p = 1 + rnd() * 6;
        speck[i] = p;
        if (x + 1 < W) speck[i + 1] = p;
      }
    }
  }

  const pads = new Uint32Array(W * ROWS);
  const padShadow = new Uint8Array(W * ROWS);
  const put = (x: number, y: number, col: number) => {
    if (x >= 0 && x < W && y >= 0 && y < ROWS && pads[y * W + x]) pads[y * W + x] = col;
  };
  // size: 0 small, 1 medium, 2 big.
  const drawPad = (cx: number, cy: number, r: number, size: number) => {
    const big = size === 2;
    const pal = size > 0 && rnd() < 0.3 ? PAD_DARK : PAD_GREEN;
    const notch = rnd() * Math.PI * 2;
    const notchHalf = 0.22 + rnd() * 0.14;
    const a1 = rnd() * 6.3;
    const a2 = rnd() * 6.3;
    const a3 = rnd() * 6.3;
    const lobe = [0.5, 0.75, 1][size];
    // Big pads often grow a second, smaller lobe, which makes them read as clumps.
    const extra = big
      ? Array.from({ length: rnd() < 0.5 ? 1 + Math.floor(rnd() * 2) : 0 }, () => {
          const ang = notch + Math.PI + (rnd() - 0.5) * 2.6;
          return { x: cx + Math.cos(ang) * r * 0.75, y: cy + Math.sin(ang) * r * 0.75, r: r * (0.45 + rnd() * 0.2) };
        })
      : [];
    const reach = Math.ceil(r * 1.6 + 2);
    for (let y = Math.floor(cy - reach); y <= Math.ceil(cy + reach); y++) {
      for (let x = Math.floor(cx - reach); x <= Math.ceil(cx + reach); x++) {
        if (x < 0 || x >= W || y < 0 || y >= ROWS || y <= edge[x] + 3) continue;
        const dx = x + 0.5 - cx;
        const dy = y + 0.5 - cy;
        const d = Math.hypot(dx, dy);
        const th = Math.atan2(dy, dx);
        const rr = r * (1 + lobe * (0.09 * Math.sin(3 * th + a1) + 0.06 * Math.sin(5 * th + a2) + 0.04 * Math.sin(9 * th + a3)));
        const off = Math.abs(angDiff(th, notch));
        const cut = notchHalf * (0.35 + (0.65 * d) / rr);
        // Distance in from the pad's edge, across the main pad and any extra lobes.
        let inside = d > 1.2 && off < cut ? -1 : Math.min(rr - d, d > 1.2 ? (off - cut) * d : Infinity);
        for (const e of extra) {
          const ed = Math.hypot(x + 0.5 - e.x, y + 0.5 - e.y);
          const er = e.r * (1 + 0.1 * Math.sin(4 * Math.atan2(y - e.y, x - e.x) + a2));
          inside = Math.max(inside, er - ed);
        }
        if (inside <= 0) continue;
        const lit = (-dx * 0.6 - dy * 0.8) / rr;
        let col = pal.base;
        if (inside < 1.2) col = pal.rim;
        else if (inside < 2.6 && lit < -0.2) col = pal.vein;
        else if (lit > 0.35) col = pal.light;
        else if (size > 0 && Math.sin(x * 0.38 + a1) * Math.sin(y * 0.44 + a2) + 0.4 * Math.sin(x * 0.9 - y * 0.7 + a3) > 0.7) col = pal.vein;
        pads[y * W + x] = col;
      }
    }
    if (big && rnd() < 0.55) {
      // A pale squiggle where light catches the pad: yellow on top, greener underneath.
      const ang = notch + Math.PI + (rnd() - 0.5) * 0.8;
      const ox = Math.round(cx + Math.cos(ang) * r * 0.35) - 3;
      const oy = Math.round(cy + Math.sin(ang) * r * 0.35);
      const marks: [number, number, number][] = [
        [0, 1, BLOOM_SHADE], [1, 1, BLOOM_PALE], [2, 1, BLOOM_PALE], [3, 1, BLOOM_SHADE],
        [2, 0, BLOOM], [3, 0, BLOOM], [4, 0, BLOOM], [5, -1, BLOOM], [6, -1, BLOOM_PALE],
        [4, 1, BLOOM_SHADE], [5, 0, BLOOM_PALE],
      ];
      for (const [mx, my, col] of marks) put(ox + mx, oy + my, col);
    } else if (size === 0 && rnd() < 0.4) {
      const ox = Math.round(cx - r * 0.3);
      const oy = Math.round(cy - r * 0.3);
      put(ox, oy, BLOOM_SHADE);
      put(ox + 1, oy, BLOOM);
    }
  };

  // Pads grow in loose clumps (one big pad with smaller ones around it), with open water
  // between clumps and the odd stray pad. One clump always sits in the upper middle and one
  // in the bottom left, and the rest are spread across the width so they never all bunch
  // up in one corner.
  const placed: { x: number; y: number; r: number; size: number; bloom?: boolean }[] = [];
  const fits = (x: number, y: number, r: number, own: number) =>
    placed.every((p, i) => Math.hypot(p.x - x, p.y - y) >= (i >= own ? (p.r + r) * 0.85 : p.r + r + 8));
  const clumps = Math.max(3, Math.round(W / 100));
  const gap = W / clumps / 2;
  const midX = W * (0.46 + rnd() * 0.08);
  const leftX = Math.max(14, W * (0.08 + rnd() * 0.08));
  addClump(midX, 26 + rnd() * 6, 10 + rnd() * 3, true);
  addClump(leftX, ROWS - 20 + rnd() * 5, 10 + rnd() * 3, false);
  for (let c = 0; c < clumps; c++) {
    const sx = (c + 0.5) * (W / clumps);
    if (Math.abs(sx - midX) <= gap || Math.abs(sx - leftX) <= gap) continue;
    for (let tries = 0; tries < 30; tries++) {
      const cx = sx + (rnd() - 0.5) * (W / clumps) * 0.45;
      const cy = 24 + rnd() * (ROWS - 26);
      const r = 9 + rnd() * 5;
      if (!fits(cx, cy, r + 6, placed.length)) continue;
      addClump(cx, cy, r, false);
      break;
    }
  }
  function addClump(cx: number, cy: number, r: number, bloom: boolean) {
    const own = placed.length;
    placed.push({ x: cx, y: cy, r, size: 2, bloom });
    const members = 2 + Math.floor(rnd() * 4);
    for (let m = 0, mt = 0; m < members && mt < 40; mt++) {
      const small = rnd() < 0.4;
      const mr = small ? 3 + rnd() * 1.8 : 5.5 + rnd() * 3.5;
      const ang = rnd() * Math.PI * 2;
      const dist = r + mr * (0.8 + rnd() * 0.9) + rnd() * 6;
      const mx = cx + Math.cos(ang) * dist * 1.2;
      const my = cy + Math.sin(ang) * dist * 0.85;
      if (my < 14 || !fits(mx, my, mr, own)) continue;
      placed.push({ x: mx, y: my, r: mr, size: small ? 0 : 1 });
      m++;
    }
  }
  for (let s = 0, tries = 0; s < Math.round(W / 140) && tries < 60; tries++) {
    const r = 3 + rnd() * 2;
    const x = rnd() * W;
    const y = 16 + rnd() * (ROWS - 14);
    if (!fits(x, y, r + 4, placed.length)) continue;
    placed.push({ x, y, r, size: 0 });
    s++;
  }
  for (const p of placed) drawPad(p.x, p.y, p.r, p.size);

  // Water lilies sit on some of the pads: open pink flowers on big pads, smaller flowers and
  // buds on the others.
  const sprite = (rows: string[], x0: number, y0: number, flip: boolean) => {
    for (let j = 0; j < rows.length; j++) {
      const row = rows[j];
      for (let i = 0; i < row.length; i++) {
        const col = LILY_COLOURS[row[flip ? row.length - 1 - i : i]];
        const x = x0 + i;
        const y = y0 + j;
        if (col && x >= 0 && x < W && y >= 0 && y < ROWS && y > edge[x] + 2) pads[y * W + x] = col;
      }
    }
  };
  let flowers = 0;
  placed.forEach((p, n) => {
    const roll = rnd();
    const flip = rnd() < 0.5;
    const jx = Math.round((rnd() - 0.5) * p.r * 0.5);
    let rows: string[] | null = null;
    if (p.size === 2 && (roll < 0.55 || p.bloom || (flowers === 0 && n === placed.length - 1))) rows = LILY;
    else if (p.size === 1 && roll < 0.3) rows = roll < 0.1 || p.r < 6.5 ? LILY_YELLOW : LILY_SMALL;
    else if (p.size === 0 && roll < 0.2) rows = LILY_BUD;
    if (!rows) return;
    flowers++;
    const w = rows[0].length;
    const h = rows.length;
    sprite(rows, Math.round(p.x - w / 2) + jx, Math.round(p.y - h * 0.8), flip);
  });
  for (let y = 0; y < ROWS - 3; y++) {
    for (let x = 0; x < W - 2; x++) {
      const i = y * W + x;
      if (pads[i] && !pads[i + 3 * W + 2]) padShadow[i + 3 * W + 2] = 1;
    }
  }
  let padCount = 0;
  for (let i = 0; i < pads.length; i++) if (pads[i]) padCount++;
  const padList = new Uint32Array(padCount);
  for (let i = 0, j = 0; i < pads.length; i++) if (pads[i]) padList[j++] = i;
  return {
    W, gx, bx, by, ph,
    sx: new Float32Array(n), sy: new Float32Array(n),
    shade, bright, edge, jit, deep, glint, speck, blot,
    colWave: new Float32Array(W), rowWave: new Float32Array(ROWS),
    pads, padList, padShadow,
  };
}

function drawWater(p: Pond, buf: Uint32Array, time: number) {
  const { W, gx, bx, by, ph, sx, sy, shade, bright, edge, jit, deep, glint, speck, blot, colWave, rowWave, padShadow } = p;
  for (let x = 0; x < W; x++) colWave[x] = Math.sin(x * 0.11 + time * 0.2);
  for (let y = 0; y < ROWS; y++) rowWave[y] = Math.sin(y * 0.17 + time * 0.13);
  for (let s = 0; s < bx.length; s++) {
    sx[s] = bx[s] + 2.6 * Math.sin(time * 0.45 + ph[s]);
    sy[s] = by[s] + 2.0 * Math.cos(time * 0.35 + ph[s] * 1.7);
  }
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const e = edge[x];
      if (y < e) {
        buf[i] = 0;
        continue;
      }
      if (y === e) {
        buf[i] = RIM_LIGHT;
        continue;
      }
      if (y === e + 1) {
        buf[i] = RIM;
        continue;
      }
      if (y === e + 2) {
        buf[i] = RIPPLE_BRIGHT;
        continue;
      }
      const fx = x + 0.5 + jit[i * 2];
      const fy = y + 0.5 + jit[i * 2 + 1];
      const ci = clamp(((fx / CELL) | 0) + 1, 1, gx - 2);
      const cj = clamp(((fy / CELL) | 0) + 1, 1, Math.floor(bx.length / gx) - 2);
      let d1 = Infinity;
      let d2 = Infinity;
      let n1 = 0;
      let n2 = 0;
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          const s = (cj + dj) * gx + ci + di;
          const dx = fx - sx[s];
          const dy = fy - sy[s];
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
      const gap = Math.sqrt(d2) - Math.sqrt(d1);
      // Only some cell edges catch the light, so the ripples read as a loose net, not tiles.
      const h = Math.imul(n1 ^ n2, 0x9e3779b1) >>> 28;
      const lit = (bright[n1] | bright[n2]) > 0 && h < 7;
      const v = colWave[x] * rowWave[y] + blot[i];
      let col = deep[i] || v < -1.05 ? DEEP : v > 1.05 ? LIGHT_WATER : WATER[shade[n1]];
      if (lit) {
        // Each lit ripple is a bright crest with a soft glow below it and a shaded trough above.
        const below = sy[n1] > sy[n2];
        if (gap < 1.3) col = bright[n1] && bright[n2] ? (glint[i] ? GLINT : RIPPLE_BRIGHT) : RIPPLE;
        else if (gap < 2.8 && below) col = h < 3 ? RIPPLE : LIGHT_WATER;
        else if (gap < 3 && !below && h < 4) col = RIPPLE_SHADE;
      }
      const sp = speck[i];
      if (sp && Math.sin(time * 0.9 + sp) > 0.2) col = SPECK;
      if (padShadow[i]) col = mix(col, SHADOW, 110);
      buf[i] = col;
    }
  }
}

// How far from the spine any part of a koi (fins included) can reach, in pixels.
const KOI_REACH = 17;

function makeNear(n: number) {
  return {
    best: new Float32Array(n),
    si: new Float32Array(n),
    cx: new Float32Array(n),
    cy: new Float32Array(n),
    side: new Int8Array(n),
  };
}
let near = makeNear(0);

type Drawn = { idx: number[]; col: number[]; alpha: number[]; fin: boolean[]; body: number };

// Rasterises one koi into a list of pixels; the first `body` entries cast a shadow.
function koiPixels(k: Koi, W: number): Drawn {
  const q = bodyPoints(k);
  const idx: number[] = [];
  const col: number[] = [];
  const alpha: number[] = [];
  const fin: boolean[] = [];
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
  const m = KOI_REACH;
  const x0 = Math.max(0, Math.floor(minX - m));
  const x1 = Math.min(W - 1, Math.ceil(maxX + m));
  const y0 = Math.max(0, Math.floor(minY - m));
  const y1 = Math.min(ROWS - 1, Math.ceil(maxY + m));
  const bw = x1 - x0 + 1;
  const n = Math.max(0, bw * (y1 - y0 + 1));
  if (near.best.length < n) near = makeNear(n);
  const { best, si, cx: ncx, cy: ncy, side: nside } = near;
  best.fill(m * m, 0, n);
  // Each segment only needs testing against pixels within reach of it, which is far fewer
  // than testing every segment against the whole box.
  const last = q.length - 2;
  for (let s = 0; s <= last; s++) {
    const a = q[s];
    const b = q[s + 1];
    const abx = b.x - a.x;
    const aby = b.y - a.y;
    const len2 = abx * abx + aby * aby || 1;
    const sx0 = Math.max(x0, Math.floor(Math.min(a.x, b.x) - m));
    const sx1 = Math.min(x1, Math.ceil(Math.max(a.x, b.x) + m));
    const sy0 = Math.max(y0, Math.floor(Math.min(a.y, b.y) - m));
    const sy1 = Math.min(y1, Math.ceil(Math.max(a.y, b.y) + m));
    for (let y = sy0; y <= sy1; y++) {
      const py = y + 0.5;
      let j = (y - y0) * bw + sx0 - x0;
      for (let x = sx0; x <= sx1; x++, j++) {
        const px = x + 0.5;
        const raw = ((px - a.x) * abx + (py - a.y) * aby) / len2;
        const u = raw < 0 ? 0 : raw > 1 ? 1 : raw;
        const cx = a.x + abx * u;
        const cy = a.y + aby * u;
        const d2 = (px - cx) * (px - cx) + (py - cy) * (py - cy);
        if (d2 < best[j]) {
          best[j] = d2;
          // Pixels beyond the tail tip are marked with a negative position and skipped.
          si[j] = s === last && raw > 1 ? -1 : s + u;
          ncx[j] = cx;
          ncy[j] = cy;
          nside[j] = abx * (py - a.y) - aby * (px - a.x) >= 0 ? 1 : -1;
        }
      }
    }
  }
  setFins(k);
  for (let y = y0, j = 0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++, j++) {
      if (best[j] >= m * m || si[j] < 0) continue;
      const c = koiPixel(k, x + 0.5, y + 0.5, si[j], best[j], ncx[j], ncy[j], nside[j]);
      if (c) {
        idx.push(y * W + x);
        col.push(c);
        alpha.push(alphaOut);
        fin.push(finOut);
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
      alpha.push(255);
      fin.push(false);
    }
  };
  const fl = Math.hypot(q[0].x - q[1].x, q[0].y - q[1].y) || 1;
  const fx = (q[0].x - q[1].x) / fl;
  const fy = (q[0].y - q[1].y) / fl;
  for (const s of [1, -1]) {
    const ex = q[0].x + fx * 1.4 - fy * s * 3.5;
    const ey = q[0].y + fy * 1.4 + fx * s * 3.5;
    set(ex - fx * 1.1, ey - fy * 1.1, EYE_RIM);
    set(ex, ey, EYE);
    // Two barbels a side: a long one that curls and trails, and a short one.
    for (const [len, start, spread, curl] of [
      [12, 1.4, 1.45, 0.09],
      [4, 2.4, 1.9, 0.1],
    ]) {
      let bx = q[0].x + fx * 4.4 - fy * s * start;
      let by = q[0].y + fy * 4.4 + fx * s * start;
      let a = Math.atan2(fy, fx) + s * (spread + 0.2 * Math.sin(k.phase * 1.1 + s));
      for (let j = 0; j < len; j++) {
        bx += Math.cos(a) * 0.8;
        by += Math.sin(a) * 0.8;
        a += s * (curl + 0.16 * Math.sin(k.phase * 0.9 + j * 0.7));
        set(bx, by, k.colours.barbel);
      }
    }
  }
  return { idx, col, alpha, fin, body };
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
      // Shadows first, three pixels right and five down, so no koi's shadow lands on another koi.
      const shift = 5 * W + 3;
      for (const { idx, fin, body } of drawn) {
        for (let j = 0; j < body; j++) {
          const i = idx[j];
          const t = i + shift;
          if (t < buf.length && (i % W) + 3 < W && buf[t]) buf[t] = mix(buf[t], SHADOW, fin[j] ? 50 : 120);
        }
      }
      for (const { idx, col, alpha } of drawn) {
        for (let j = 0; j < idx.length; j++) {
          const i = idx[j];
          if (buf[i]) buf[i] = alpha[j] === 255 ? col[j] : mix(buf[i], col[j], alpha[j]);
        }
      }
      const { pads, padList } = pond;
      for (let j = 0; j < padList.length; j++) buf[padList[j]] = pads[padList[j]];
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
      const W = Math.max(80, Math.ceil(width / (height / ROWS)));
      if (pond?.W === W) return;
      pond = makePond(W);
      canvas.width = W;
      canvas.height = ROWS;
      img = ctx.createImageData(W, ROWS);
      buf = new Uint32Array(img.data.buffer);
      water = new Uint32Array(W * ROWS);
      waterAt = -Infinity;
      const count = W > 760 ? 4 : W > 440 ? 3 : 2;
      const fresh = koi.length === 0;
      koi = koi.slice(0, count);
      for (let i = koi.length; i < count; i++) {
        const [colours, seed] = KOI_LOOKS[i];
        koi.push(makeKoi(W * ((i + 0.5) / count), 36 + (i % 2) * 24, i % 2 ? Math.PI : 0, colours, seed));
      }
      for (const k of koi) {
        if (k.pts[0].x > W + 8) {
          const shift = k.pts[0].x - (W - 20);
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
