// Building meshes in code: boxes, tubes, balls and flat shapes out of coloured triangles.
export const rgb = (h) => [((h >> 16) & 255) / 255, ((h >> 8) & 255) / 255, (h & 255) / 255];

export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** Mesh builder: every primitive is oriented automatically (faces point away from its centre). */
export class MB {
  constructor() {
    this.v = [];
  }
  // a,b,c: positions. ctr: shape centre (orient outwards). hint: forced normal (flat decals). nrm: [na,nb,nc] smooth.
  tri(a, b, c, col, ctr, hint, nrm) {
    let n = norm(cross(sub(b, a), sub(c, a)));
    let flip = false;
    if (hint) flip = dot(n, hint) < 0;
    else if (ctr)
      flip = dot(n, sub([(a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3], ctr)) < 0;
    if (flip) {
      [b, c] = [c, b];
      if (nrm) nrm = [nrm[0], nrm[2], nrm[1]];
      n = [-n[0], -n[1], -n[2]];
    }
    const nn = hint ? norm(hint) : n;
    const ns = nrm || [nn, nn, nn];
    this.v.push({ p: a, n: ns[0], c: col }, { p: b, n: ns[1], c: col }, { p: c, n: ns[2], c: col });
    return this;
  }
  quad(a, b, c, d, col, ctr, hint) {
    this.tri(a, b, c, col, ctr, hint);
    this.tri(a, c, d, col, ctr, hint);
    return this;
  }
  /** frustum/box: base at y0, height h, base half-extents (wb,db), top half-extents (wt,dt), top shifted by tz. */
  box(cx, y0, cz, wb, h, db, col, wt = wb, dt = db, tz = 0) {
    const c = (sx, sz, top) => (top ? [cx + sx * wt, y0 + h, cz + tz + sz * dt] : [cx + sx * wb, y0, cz + sz * db]);
    const ctr = [cx, y0 + h / 2, cz + tz / 2];
    const B = [c(-1, -1, 0), c(1, -1, 0), c(1, 1, 0), c(-1, 1, 0)],
      T = [c(-1, -1, 1), c(1, -1, 1), c(1, 1, 1), c(-1, 1, 1)];
    this.quad(B[0], B[1], B[2], B[3], col, ctr);
    this.quad(T[0], T[1], T[2], T[3], col, ctr);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      this.quad(B[i], B[j], T[j], T[i], col, ctr);
    }
    return this;
  }
  cyl(cx, cy, cz, r, len, col, axis = "y", rTop = r, seg = 8) {
    const P = (u, v, w) =>
      axis === "y" ? [cx + u, cy + w, cz + v] : axis === "x" ? [cx + w, cy + u, cz + v] : [cx + u, cy + v, cz + w];
    const ctr = [cx, cy, cz];
    for (let i = 0; i < seg; i++) {
      const a0 = (i / seg) * Math.PI * 2,
        a1 = ((i + 1) / seg) * Math.PI * 2;
      const c0 = Math.cos(a0),
        s0 = Math.sin(a0),
        c1 = Math.cos(a1),
        s1 = Math.sin(a1);
      const p00 = P(c0 * r, s0 * r, -len / 2),
        p10 = P(c1 * r, s1 * r, -len / 2),
        p01 = P(c0 * rTop, s0 * rTop, len / 2),
        p11 = P(c1 * rTop, s1 * rTop, len / 2);
      const n0 = norm(sub(P(c0, s0, 0), ctr)),
        n1 = norm(sub(P(c1, s1, 0), ctr));
      const n0s = n0.map((x, k) => x),
        n1s = n1.map((x, k) => x);
      this.tri(p00, p10, p11, col, ctr, null, [n0s, n1s, n1s]);
      this.tri(p00, p11, p01, col, ctr, null, [n0s, n1s, n0s]);
      this.tri(P(0, 0, -len / 2), p00, p10, col, ctr);
      if (rTop > 0) this.tri(P(0, 0, len / 2), p01, p11, col, ctr);
    }
    return this;
  }
  sphere(cx, cy, cz, rx, ry, rz, col, lon = 8, lat = 5) {
    const ctr = [cx, cy, cz];
    const P = (i, j) => {
      const th = (j / lat) * Math.PI,
        ph = (i / lon) * Math.PI * 2;
      return [cx + Math.sin(th) * Math.cos(ph) * rx, cy + Math.cos(th) * ry, cz + Math.sin(th) * Math.sin(ph) * rz];
    };
    const N = (p) => norm([(p[0] - cx) / rx, (p[1] - cy) / ry, (p[2] - cz) / rz]);
    for (let j = 0; j < lat; j++)
      for (let i = 0; i < lon; i++) {
        const a = P(i, j),
          b = P(i + 1, j),
          c = P(i + 1, j + 1),
          d = P(i, j + 1);
        if (j > 0) this.tri(a, b, c, col, ctr, null, [N(a), N(b), N(c)]);
        if (j < lat - 1) this.tri(a, c, d, col, ctr, null, [N(a), N(c), N(d)]);
      }
    return this;
  }
  /** flat horizontal decal (no outline use), y fixed, normal override ny */
  flat(cx, y, cz, w, d, col, ny = 1) {
    return this.quad([cx - w, y, cz - d], [cx + w, y, cz - d], [cx + w, y, cz + d], [cx - w, y, cz + d], col, null, [
      0,
      ny,
      0,
    ]);
  }
  disc(cx, y, cz, rx, rz, col, seg = 10, ny = 1) {
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * 6.2832,
        b = ((i + 1) / seg) * 6.2832;
      this.tri(
        [cx, y, cz],
        [cx + Math.cos(a) * rx, y, cz + Math.sin(a) * rz],
        [cx + Math.cos(b) * rx, y, cz + Math.sin(b) * rz],
        col,
        null,
        [0, 1, 0],
        ny < 0
          ? [
              [0, -1, 0],
              [0, -1, 0],
              [0, -1, 0],
            ]
          : null,
      );
    }
    return this;
  }
  ring(cx, y, cz, r0, r1, col, seg = 16) {
    for (let i = 0; i < seg; i++) {
      const a = (i / seg) * 6.2832,
        b = ((i + 1) / seg) * 6.2832;
      this.quad(
        [cx + Math.cos(a) * r0, y, cz + Math.sin(a) * r0],
        [cx + Math.cos(a) * r1, y, cz + Math.sin(a) * r1],
        [cx + Math.cos(b) * r1, y, cz + Math.sin(b) * r1],
        [cx + Math.cos(b) * r0, y, cz + Math.sin(b) * r0],
        col,
        null,
        [0, 1, 0],
      );
    }
    return this;
  }
  /** vertical textured/plain quad facing +z */
  wall(cx, cy, cz, w, h, col) {
    return this.quad(
      [cx - w, cy - h, cz],
      [cx + w, cy - h, cz],
      [cx + w, cy + h, cz],
      [cx - w, cy + h, cz],
      col,
      null,
      [0, 0, 1],
    );
  }
}
