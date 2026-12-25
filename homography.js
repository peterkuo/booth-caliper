'use strict';

// Pure JS DLT Homography solver (Hartley normalization + partial-pivoting Gaussian elimination).
// Maps 4 image pixel corners [TL, TR, BR, BL] <-> real-world card plane (0,0)..(W,H) in millimeters.
(function (root) {
  function polygonArea(pts) {
    let sum = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      sum += a.x * b.y - b.x * a.y;
    }
    return Math.abs(sum) * 0.5;
  }

  function isConvexQuad(pts) {
    if (!Array.isArray(pts) || pts.length !== 4) return false;
    let sign = 0;
    for (let i = 0; i < 4; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % 4];
      const c = pts[(i + 2) % 4];
      if (![a.x, a.y, b.x, b.y, c.x, c.y].every(Number.isFinite)) return false;
      const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
      if (Math.abs(cross) < 1e-3) return false;
      const s = Math.sign(cross);
      if (sign === 0) sign = s;
      else if (s !== sign) return false;
    }
    return true;
  }

  function normalizePoints(pts) {
    let cx = 0;
    let cy = 0;
    for (const p of pts) {
      cx += p.x;
      cy += p.y;
    }
    cx /= pts.length;
    cy /= pts.length;
    let distSum = 0;
    for (const p of pts) distSum += Math.hypot(p.x - cx, p.y - cy);
    const scale = distSum > 1e-9 ? (Math.SQRT2 * pts.length) / distSum : 1;
    const norm = pts.map(p => ({ x: (p.x - cx) * scale, y: (p.y - cy) * scale }));
    const T = [scale, 0, -scale * cx, 0, scale, -scale * cy, 0, 0, 1];
    const Tinv = [1 / scale, 0, cx, 0, 1 / scale, cy, 0, 0, 1];
    return { norm, T, Tinv };
  }

  function mul3(A, B) {
    const out = new Array(9).fill(0);
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        out[r * 3 + c] =
          A[r * 3] * B[c] +
          A[r * 3 + 1] * B[3 + c] +
          A[r * 3 + 2] * B[6 + c];
      }
    }
    return out;
  }

  function inv3(M) {
    const [a, b, c, d, e, f, g, h, i] = M;
    const A = e * i - f * h;
    const B = -(d * i - f * g);
    const C = d * h - e * g;
    const D = -(b * i - c * h);
    const E = a * i - c * g;
    const F = -(a * h - b * g);
    const G = b * f - c * e;
    const H = -(a * f - c * d);
    const I = a * e - b * d;
    const det = a * A + b * B + c * C;
    if (!Number.isFinite(det) || Math.abs(det) < 1e-12) return null;
    const inv = 1 / det;
    return [A * inv, D * inv, G * inv, B * inv, E * inv, H * inv, C * inv, F * inv, I * inv];
  }

  function solveLinear8(A, b) {
    const n = 8;
    const M = A.map((row, idx) => [...row, b[idx]]);
    for (let col = 0; col < n; col++) {
      let pivot = col;
      let maxAbs = Math.abs(M[col][col]);
      for (let row = col + 1; row < n; row++) {
        const val = Math.abs(M[row][col]);
        if (val > maxAbs) {
          maxAbs = val;
          pivot = row;
        }
      }
      if (maxAbs < 1e-11) return null;
      if (pivot !== col) {
        const tmp = M[col];
        M[col] = M[pivot];
        M[pivot] = tmp;
      }
      const div = M[col][col];
      for (let j = col; j <= n; j++) M[col][j] /= div;
      for (let row = 0; row < n; row++) {
        if (row === col) continue;
        const factor = M[row][col];
        for (let j = col; j <= n; j++) M[row][j] -= factor * M[col][j];
      }
    }
    return M.map(row => row[n]);
  }

  // Solve 3x3 projective homography H such that H * src[i] ~ dst[i].
  function solveHomography(srcPts, dstPts) {
    if (srcPts.length !== 4 || dstPts.length !== 4) return null;
    const s = normalizePoints(srcPts);
    const d = normalizePoints(dstPts);
    const A = [];
    const b = [];
    for (let i = 0; i < 4; i++) {
      const { x: u, y: v } = s.norm[i];
      const { x, y } = d.norm[i];
      A.push([u, v, 1, 0, 0, 0, -x * u, -x * v]);
      b.push(x);
      A.push([0, 0, 0, u, v, 1, -y * u, -y * v]);
      b.push(y);
    }
    const h = solveLinear8(A, b);
    if (!h) return null;
    const Hn = [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
    const H = mul3(d.Tinv, mul3(Hn, s.T));
    const scale = Math.abs(H[8]) > 1e-9 ? H[8] : 1;
    return H.map(v => v / scale);
  }

  function applyHomography(H, pt) {
    const w = H[6] * pt.x + H[7] * pt.y + H[8];
    if (!Number.isFinite(w) || Math.abs(w) < 1e-9) return null;
    return {
      x: (H[0] * pt.x + H[1] * pt.y + H[2]) / w,
      y: (H[3] * pt.x + H[4] * pt.y + H[5]) / w,
      w
    };
  }

  function orderCardCorners(pts) {
    if (!Array.isArray(pts) || pts.length !== 4) return pts;
    const cx = pts.reduce((a, p) => a + p.x, 0) / 4;
    const cy = pts.reduce((a, p) => a + p.y, 0) / 4;
    const sorted = [...pts].sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx));
    // Pick top-left as the vertex with smallest x + y.
    let tlIdx = 0;
    let best = Infinity;
    for (let i = 0; i < 4; i++) {
      const score = sorted[i].x + sorted[i].y;
      if (score < best) {
        best = score;
        tlIdx = i;
      }
    }
    return [0, 1, 2, 3].map(k => sorted[(tlIdx + k) % 4]);
  }

  // Build full calibration model from 4 card pixel corners, image dimensions, and card mm size.
  function calibrate(corners, imgW, imgH, cardW, cardH) {
    if (!imgW || !imgH || !cardW || !cardH) return { ok: false, reason: 'missing-dims' };
    if (!isConvexQuad(corners)) return { ok: false, reason: 'invalid-quad' };
    const areaPx = polygonArea(corners);
    const areaRatio = areaPx / (imgW * imgH);
    const dst = [
      { x: 0, y: 0 },
      { x: cardW, y: 0 },
      { x: cardW, y: cardH },
      { x: 0, y: cardH }
    ];
    const imgToMm = solveHomography(corners, dst);
    if (!imgToMm) return { ok: false, reason: 'singular' };
    const mmToImg = inv3(imgToMm);
    if (!mmToImg) return { ok: false, reason: 'singular' };

    // Estimate rough aspect sanity & edge length ratio warning.
    const topPx = Math.hypot(corners[1].x - corners[0].x, corners[1].y - corners[0].y);
    const botPx = Math.hypot(corners[2].x - corners[3].x, corners[2].y - corners[3].y);
    const leftPx = Math.hypot(corners[3].x - corners[0].x, corners[3].y - corners[0].y);
    const rightPx = Math.hypot(corners[2].x - corners[1].x, corners[2].y - corners[1].y);
    const skewRatio = Math.max(
      Math.max(topPx, botPx) / Math.max(1, Math.min(topPx, botPx)),
      Math.max(leftPx, rightPx) / Math.max(1, Math.min(leftPx, rightPx))
    );
    const minAreaOk = areaRatio >= 0.05;
    const minSidePx = Math.min(topPx, botPx, leftPx, rightPx);

    return {
      ok: true,
      areaPx,
      areaRatio,
      minAreaOk,
      skewRatio,
      highSkew: skewRatio > 1.75,
      minSidePx,
      imgToMm,
      mmToImg,
      cardW,
      cardH
    };
  }

  function measureMm(cal, p1, p2) {
    if (!cal?.ok) return null;
    const m1 = applyHomography(cal.imgToMm, p1);
    const m2 = applyHomography(cal.imgToMm, p2);
    if (!m1 || !m2) return null;
    const dx = Math.abs(m2.x - m1.x);
    const dy = Math.abs(m2.y - m1.y);
    return {
      length: Math.hypot(dx, dy),
      dx,
      dy,
      m1,
      m2
    };
  }

  // Bilinear warp from source ImageData using H_mm_to_img onto a target canvas ImageData.
  function warpToPlane(srcData, srcW, srcH, mmToImg, minX, minY, pxPerMm, outW, outH) {
    const out = new Uint8ClampedArray(outW * outH * 4);
    const [h0, h1, h2, h3, h4, h5, h6, h7, h8] = mmToImg;
    for (let oy = 0; oy < outH; oy++) {
      const ym = minY + oy / pxPerMm;
      const rowBase = oy * outW * 4;
      for (let ox = 0; ox < outW; ox++) {
        const xm = minX + ox / pxPerMm;
        const w = h6 * xm + h7 * ym + h8;
        if (w <= 1e-6) continue;
        const sx = (h0 * xm + h1 * ym + h2) / w;
        const sy = (h3 * xm + h4 * ym + h5) / w;
        if (sx < 0 || sy < 0 || sx >= srcW - 1 || sy >= srcH - 1) {
          const oi = rowBase + ox * 4;
          out[oi] = 240; out[oi + 1] = 238; out[oi + 2] = 230; out[oi + 3] = 255;
          continue;
        }
        const x0 = sx | 0;
        const y0 = sy | 0;
        const fx = sx - x0;
        const fy = sy - y0;
        const i00 = (y0 * srcW + x0) * 4;
        const i10 = i00 + 4;
        const i01 = i00 + srcW * 4;
        const i11 = i01 + 4;
        const w00 = (1 - fx) * (1 - fy);
        const w10 = fx * (1 - fy);
        const w01 = (1 - fx) * fy;
        const w11 = fx * fy;
        const oi = rowBase + ox * 4;
        out[oi] = srcData[i00] * w00 + srcData[i10] * w10 + srcData[i01] * w01 + srcData[i11] * w11;
        out[oi + 1] = srcData[i00 + 1] * w00 + srcData[i10 + 1] * w10 + srcData[i01 + 1] * w01 + srcData[i11 + 1] * w11;
        out[oi + 2] = srcData[i00 + 2] * w00 + srcData[i10 + 2] * w10 + srcData[i01 + 2] * w01 + srcData[i11 + 2] * w11;
        out[oi + 3] = 255;
      }
    }
    return out;
  }

  // Compute safe rectified viewport bounds in mm covering the card + image interior + measurement points.
  function computePlaneBounds(cal, imgW, imgH, extraMmPts = [], maxOutSide = 960) {
    const pad = 18;
    let minX = -pad;
    let minY = -pad;
    let maxX = cal.cardW + pad;
    let maxY = cal.cardH + pad;
    const probe = [];
    for (let i = 0; i <= 4; i++) {
      const tx = (i / 4) * imgW;
      const ty = (i / 4) * imgH;
      probe.push({ x: tx, y: 0 }, { x: tx, y: imgH }, { x: 0, y: ty }, { x: imgW, y: ty });
    }
    const maxSpan = Math.max(cal.cardW, cal.cardH) * 5.2;
    const cx = cal.cardW / 2;
    const cy = cal.cardH / 2;
    for (const p of probe) {
      const m = applyHomography(cal.imgToMm, p);
      if (!m || m.w <= 0.15) continue;
      if (Math.abs(m.x - cx) < maxSpan && Math.abs(m.y - cy) < maxSpan) {
        if (m.x < minX) minX = m.x;
        if (m.y < minY) minY = m.y;
        if (m.x > maxX) maxX = m.x;
        if (m.y > maxY) maxY = m.y;
      }
    }
    for (const m of extraMmPts) {
      if (!m) continue;
      minX = Math.min(minX, m.x - 16);
      minY = Math.min(minY, m.y - 16);
      maxX = Math.max(maxX, m.x + 16);
      maxY = Math.max(maxY, m.y + 16);
    }
    const spanX = Math.max(cal.cardW + 20, maxX - minX);
    const spanY = Math.max(cal.cardH + 20, maxY - minY);
    const pxPerMm = Math.min(maxOutSide / spanX, maxOutSide / spanY, 7);
    const outW = Math.max(64, Math.round(spanX * pxPerMm));
    const outH = Math.max(64, Math.round(spanY * pxPerMm));
    return { minX, minY, maxX, maxY, spanX, spanY, pxPerMm, outW, outH };
  }

  const api = {
    polygonArea,
    isConvexQuad,
    solveHomography,
    inv3,
    applyHomography,
    orderCardCorners,
    calibrate,
    measureMm,
    warpToPlane,
    computePlaneBounds
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.BoothHomography = api;
})(typeof window !== 'undefined' ? window : globalThis);
