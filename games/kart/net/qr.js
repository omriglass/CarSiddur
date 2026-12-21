// A QR code of up to 106 characters (version 5, 37 × 37, lowest correction, mask 0), drawn on a canvas.
export function qrMatrix(text) {
  const N = 37,
    data = new TextEncoder().encode(text),
    bits = [],
    put = (v, n) => {
      for (let i = n - 1; i >= 0; i--) bits.push((v >> i) & 1);
    };
  if (data.length > 106) throw new Error("too long for this QR");
  put(4, 4);
  put(data.length, 8);
  data.forEach((b) => put(b, 8));
  put(0, 4);
  while (bits.length % 8) bits.push(0);
  const cw = [];
  for (let i = 0; i < bits.length; i += 8) cw.push(parseInt(bits.slice(i, i + 8).join(""), 2));
  cw.length = Math.min(cw.length, 108);
  for (let p = 0xec; cw.length < 108; p ^= 0xec ^ 0x11) cw.push(p);
  const exp = [],
    log = [];
  for (let i = 0, x = 1; i < 255; i++) {
    exp[i] = exp[i + 255] = x;
    log[x] = i;
    x <<= 1;
    if (x & 256) x ^= 285;
  }
  const mul = (a, b) => (a && b ? exp[log[a] + log[b]] : 0);
  let gen = [1];
  for (let i = 0; i < 26; i++) {
    const g = Array(gen.length + 1).fill(0);
    gen.forEach((c, j) => {
      g[j] ^= c;
      g[j + 1] ^= mul(c, exp[i]);
    });
    gen = g;
  }
  const ec = Array(26).fill(0);
  for (const d of cw) {
    const f = d ^ ec.shift();
    ec.push(0);
    for (let i = 0; i < 26; i++) ec[i] ^= mul(gen[i + 1], f);
  }
  const M = Array.from({ length: N }, () => Array(N).fill(null)),
    box = (r0, c0, n, f) => {
      for (let r = 0; r < n; r++)
        for (let c = 0; c < n; c++) if (M[r0 + r]?.[c0 + c] !== undefined) M[r0 + r][c0 + c] = f(r, c) ? 1 : 0;
    };
  for (const [r, c] of [
    [0, 0],
    [0, N - 7],
    [N - 7, 0],
  ])
    box(r - 1, c - 1, 9, (y, x) => {
      const a = Math.max(Math.abs(y - 4), Math.abs(x - 4));
      return a === 3 || a <= 1;
    });
  box(28, 28, 5, (y, x) => Math.max(Math.abs(y - 2), Math.abs(x - 2)) !== 1);
  for (let i = 8; i < N - 8; i++) M[6][i] = M[i][6] = i % 2 ? 0 : 1;
  M[N - 8][8] = 1;
  const F = [1, 1, 1, 0, 1, 1, 1, 1, 1, 0, 0, 0, 1, 0, 0],
    A = [
      [8, 0],
      [8, 1],
      [8, 2],
      [8, 3],
      [8, 4],
      [8, 5],
      [8, 7],
      [8, 8],
      [7, 8],
      [5, 8],
      [4, 8],
      [3, 8],
      [2, 8],
      [1, 8],
      [0, 8],
    ];
  F.forEach((b, i) => {
    M[A[i][0]][A[i][1]] = b;
    if (i < 7) M[N - 1 - i][8] = b;
    else M[8][N - 15 + i] = b;
  });
  const all = [...cw, ...ec].flatMap((b) => Array.from({ length: 8 }, (_, i) => (b >> (7 - i)) & 1));
  let k = 0,
    up = true;
  for (let c = N - 1; c > 0; c -= 2) {
    if (c === 6) c--;
    for (let i = 0; i < N; i++) {
      const r = up ? N - 1 - i : i;
      for (const x of [c, c - 1]) if (M[r][x] === null) M[r][x] = (all[k++] || 0) ^ ((r + x) % 2 ? 0 : 1);
    }
    up = !up;
  }
  return M;
}
export function drawQr(canvas, text, px = 10) {
  const M = qrMatrix(text),
    n = M.length + 6,
    g = canvas.getContext("2d");
  canvas.width = canvas.height = n * px;
  g.fillStyle = "#fff";
  g.fillRect(0, 0, n * px, n * px);
  g.fillStyle = "#111";
  M.forEach((row, r) => row.forEach((v, c) => v && g.fillRect((c + 3) * px, (r + 3) * px, px, px)));
}
