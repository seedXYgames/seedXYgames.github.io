// Smoother shapes for close-ups, taken from the game's scripts/portraits.ts.
import { Geo, mixHex, type V3 } from '@game/client/geo';
import { aged } from '@game/shared/finish';

export type Kind = 'metal' | 'gem' | 'pearl' | 'matte' | 'leather';
/** Stesse forme del gioco, ma tornite: anelli continui, spigoli smussati, molti più lati. */
export class FineGeo extends Geo {
  kinds: Kind[] = []; hexes: number[] = [];
  constructor(seed: number, private kindOf: (hex: number) => Kind) {
    super(seed);
    Object.defineProperty(this, 'jit', { get: () => 0, set: () => { /* la materia viene dalle fotografie */ } });
    const own = this as any, base = own.poly.bind(this), color = own.c3.bind(this);
    let kind: Kind = 'metal', shade = 0;
    own.c3 = (hex: number) => { kind = this.kindOf(hex); shade = hex; return color(hex); };
    own.poly = (pts: V3[], c: V3, hint?: V3) => { const n = this.idx.length; base(pts, c, hint); for (let i = n; i < this.idx.length; i += 3) { this.kinds.push(kind); this.hexes.push(shade); } };
  }
  override cyl(cx: number, cy: number, cz: number, r0: number, r1: number, h: number, hex: number, axis: 'x' | 'y' | 'z' = 'y', segs = this.segs, caps = true): this {
    const from = this.mark, many = segs === 8 || segs >= 16 ? 72 : segs;
    super.cyl(cx, cy, cz, r0, r1, h, hex, axis, many, caps);
    return many === 72 ? this.soften(from) : this;
  }
  override sphere(cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, hex: number): this {
    const from = this.mark; super.sphere(cx, cy, cz, rx, ry, rz, hex, 40, 26); return this.soften(from, 0.4);
  }
  override ring(cx: number, cy: number, cz: number, r: number, th: number, hex: number, n = 10, from = 0, to = Math.PI * 2): this {
    const start = this.mark, whole = Math.abs(to - from) > 6.28, m = n <= 8 ? n : Math.ceil((112 * Math.abs(to - from)) / 6.283), k = 18, q = th * 0.56;
    const at = (i: number, j: number): V3 => { const a = from + ((to - from) * i) / m, b = (j / k) * Math.PI * 2, d = r + Math.cos(b) * q; return [cx + Math.cos(a) * d, cy + Math.sin(a) * d, cz + Math.sin(b) * q]; };
    for (let i = 0; i < m; i++) for (let j = 0; j < k; j++) {
      const a = from + ((to - from) * (i + 0.5)) / m, b = ((j + 0.5) / k) * Math.PI * 2;
      this.quad(at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1), hex, [Math.cos(a) * Math.cos(b), Math.sin(a) * Math.cos(b), Math.sin(b)]);
    }
    if (!whole) for (const i of [0, m]) { const p = at(i, 0), o = at(i, k / 2); super.sphere((p[0] + o[0]) / 2, (p[1] + o[1]) / 2, cz, q, q, q, hex, 20, 12); }
    return this.soften(start, 0.5);
  }
  /** Scatola con gli spigoli smussati: è lì che il metallo prende la luce. */
  override box(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, hex: number): this {
    const S = [sx / 2, sy / 2, sz / 2], b = Math.min(sx, sy, sz) * 0.2, C = [cx, cy, cz];
    const v = (s: number[], axis: number): V3 => C.map((c, i) => c + s[i] * (S[i] - (i === axis ? 0 : b))) as V3;
    for (let a = 0; a < 3; a++) {
      const u = (a + 1) % 3, w = (a + 2) % 3;
      for (const d of [-1, 1]) {
        const c = (p: number, q: number) => { const s = [0, 0, 0]; s[a] = d; s[u] = p; s[w] = q; return s; }, n: V3 = [0, 0, 0]; n[a] = d;
        this.quad(v(c(-1, -1), a), v(c(1, -1), a), v(c(1, 1), a), v(c(-1, 1), a), hex, n);
        for (const e of [-1, 1]) { const m: V3 = [0, 0, 0]; m[a] = d; m[u] = e; this.quad(v(c(e, -1), a), v(c(e, 1), a), v(c(e, 1), u), v(c(e, -1), u), hex, m); }
      }
    }
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) this.tri(v([x, y, z], 0), v([x, y, z], 1), v([x, y, z], 2), hex, [x, y, z]);
    return this;
  }
}

const GEMS = new Set([0xe32240, 0x0cc48b, 0x9155ef, 0x11d8ee, 0xff8c16, 0x039997, 0xdf274b, 0x296adf, 0x8c4de0, 0x0b9471, 0x234262]);
/** Il colore dice la materia: il metallo del pezzo e le sue sfumature, le gemme, il resto. */
export function matter(tint: number, grade: number): (hex: number) => Kind {
  const c = aged(tint, grade);
  const metal = [c, mixHex(c, 0xfff5cf, [0.15, 0.26, 0.42, 0.61][grade]), mixHex(c, 0x241d2c, 0.67), mixHex(c, 0xffffff, 0.3), 0xffc33e], facets = [...GEMS].map((g) => mixHex(g, 0xffffff, 0.26));
  return (hex) => metal.includes(hex) ? 'metal' : GEMS.has(hex) || facets.includes(hex) ? 'gem' : hex === 0xf4efe2 ? 'pearl' : 'matte';
}
const DULL = new Set([0x1d6b70, 0x24343a, 0x1b2a30, 0xf7ecd2, 0xc7383a, 0x92613c]), SKIN = new Set([0xb5612d, 0x8a4420]);
export const gearMatter = (hex: number): Kind => (SKIN.has(hex) ? 'leather' : GEMS.has(hex) ? 'gem' : DULL.has(hex) ? 'matte' : 'metal');

