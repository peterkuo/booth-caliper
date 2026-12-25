'use strict';

// Generates a realistic, perspective-warped trade-show desk photo (1280x900)
// using an exact projective transform so users can immediately verify Homography
// unwarping and millimeter accuracy (card 90x54 mm + CNC aluminum bracket 62x38 mm).
(function (root) {
  function createDemoScene() {
    const W = 1280;
    const H = 900;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    // Warm matte booth tabletop surface (subtle gradient + fine grain)
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, '#c8bfa9');
    grad.addColorStop(0.55, '#b8ae96');
    grad.addColorStop(1, '#a59b83');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Subtle tabletop cutting-mat style grid lines
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1;
    for (let x = 0; x < W; x += 64) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke();
    }
    for (let y = 0; y < H; y += 64) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }

    // Plane coordinate system:
    // Business card sits at mm (0,0) .. (90,54).
    // Brushed aluminum flange bracket sits beside it at mm (108,-6) .. (170,54)
    // Wait: let's place bracket cleanly at mm (108, 4) .. (170, 42) => exact 62.0 x 38.0 mm!
    // Perspective target corners of the card (occupying ~14.5% of image area -> passes >=5% gate!)
    const cardCorners = [
      { x: 168, y: 274 }, // TL (0,0)
      { x: 602, y: 232 }, // TR (90,0)
      { x: 632, y: 516 }, // BR (90,54)
      { x: 142, y: 544 }  // BL (0,54)
    ];
    const srcMm = [
      { x: 0, y: 0 },
      { x: 90, y: 0 },
      { x: 90, y: 54 },
      { x: 0, y: 54 }
    ];
    const mmToImg = root.BoothHomography.solveHomography(srcMm, cardCorners);
    const map = (xm, ym) => root.BoothHomography.applyHomography(mmToImg, { x: xm, y: ym });

    function poly(pts) {
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
      ctx.closePath();
    }

    // Soft cast shadows on table
    ctx.save();
    ctx.fillStyle = 'rgba(42, 36, 26, 0.24)';
    ctx.filter = 'blur(8px)';
    poly(cardCorners.map(p => ({ x: p.x + 8, y: p.y + 10 })));
    ctx.fill();
    const bShadow = [
      map(108, 4), map(170, 4), map(170, 42), map(108, 42)
    ].map(p => ({ x: p.x + 14, y: p.y + 18 }));
    poly(bShadow);
    ctx.fill();
    ctx.restore();

    // Render high-res flat business card texture, then warp via triangle strips or per-pixel homography.
    const texW = 900;
    const texH = 540;
    const cardTex = document.createElement('canvas');
    cardTex.width = texW;
    cardTex.height = texH;
    const c = cardTex.getContext('2d');
    c.fillStyle = '#fcfbf6';
    c.fillRect(0, 0, texW, texH);
    // Accent left stripe
    c.fillStyle = '#2f5d50';
    c.fillRect(0, 0, 26, texH);
    c.fillStyle = '#c88a2e';
    c.fillRect(26, 0, 6, texH);
    // Card border hairline
    c.strokeStyle = '#d4d2c7';
    c.lineWidth = 4;
    c.strokeRect(2, 2, texW - 4, texH - 4);
    // Brand mark
    c.fillStyle = '#2f5d50';
    c.font = '700 38px system-ui, -apple-system, sans-serif';
    c.fillText('達峰精密工業', 74, 96);
    c.fillStyle = '#5c6a62';
    c.font = '600 22px system-ui, -apple-system, sans-serif';
    c.fillText('APEX PRECISION CO., LTD.', 74, 134);
    // Divider
    c.strokeStyle = '#deddd2';
    c.lineWidth = 2;
    c.beginPath(); c.moveTo(74, 174); c.lineTo(830, 174); c.stroke();
    // Person
    c.fillStyle = '#1f2822';
    c.font = '700 44px system-ui, -apple-system, sans-serif';
    c.fillText('林志明  Kevin Lin', 74, 248);
    c.fillStyle = '#2f5d50';
    c.font = '600 24px system-ui, -apple-system, sans-serif';
    c.fillText('業務經理 · Sales Manager', 74, 294);
    // Details
    c.fillStyle = '#3a443c';
    c.font = '500 24px system-ui, -apple-system, sans-serif';
    c.fillText('TEL   +886-2-2790-5588', 74, 376);
    c.fillText('MAIL  kevin@apex-precision.example', 74, 418);
    c.fillText('ADDR  台北市內湖區瑞光路 188 號 5F', 74, 460);
    // Small geometric emblem top-right
    c.strokeStyle = '#2f5d50';
    c.lineWidth = 8;
    c.strokeRect(752, 68, 72, 72);
    c.fillStyle = '#c88a2e';
    c.beginPath(); c.arc(788, 104, 14, 0, Math.PI * 2); c.fill();

    // Warp card texture onto tabletop accurately using Homography pixel sampling.
    const cardData = c.getImageData(0, 0, texW, texH).data;
    const imgToMm = root.BoothHomography.inv3(mmToImg);
    const minU = Math.floor(Math.min(...cardCorners.map(p => p.x))) - 2;
    const maxU = Math.ceil(Math.max(...cardCorners.map(p => p.x))) + 2;
    const minV = Math.floor(Math.min(...cardCorners.map(p => p.y))) - 2;
    const maxV = Math.ceil(Math.max(...cardCorners.map(p => p.y))) + 2;
    const frame = ctx.getImageData(minU, minV, maxU - minU, maxV - minV);
    const fd = frame.data;
    const fw = frame.width;
    for (let y = 0; y < frame.height; y++) {
      const py = minV + y;
      for (let x = 0; x < fw; x++) {
        const px = minU + x;
        const m = root.BoothHomography.applyHomography(imgToMm, { x: px, y: py });
        if (!m || m.x < 0 || m.y < 0 || m.x >= 90 || m.y >= 54) continue;
        const tx = Math.min(texW - 1, Math.max(0, Math.round((m.x / 90) * (texW - 1))));
        const ty = Math.min(texH - 1, Math.max(0, Math.round((m.y / 54) * (texH - 1))));
        const ti = (ty * texW + tx) * 4;
        const fi = (y * fw + x) * 4;
        // Slight paper shading across card plane for realism
        const shade = 0.96 + 0.05 * (1 - m.x / 90);
        fd[fi] = Math.min(255, cardData[ti] * shade);
        fd[fi + 1] = Math.min(255, cardData[ti + 1] * shade);
        fd[fi + 2] = Math.min(255, cardData[ti + 2] * shade);
        fd[fi + 3] = 255;
      }
    }
    ctx.putImageData(frame, minU, minV);

    // Draw realistic machined CNC aluminum mounting bracket on the SAME flat plane!
    // Exact true dimensions: X in [108, 170] (62.0 mm wide), Y in [4, 42] (38.0 mm tall).
    // Two Ø8mm mounting holes centered at (117, 23) and (161, 23) -> pitch = 44.0 mm!
    // One center bore Ø14mm centered at (139, 23).
    const bTexW = 620;
    const bTexH = 380;
    const bCanvas = document.createElement('canvas');
    bCanvas.width = bTexW;
    bCanvas.height = bTexH;
    const bc = bCanvas.getContext('2d');
    const bg = bc.createLinearGradient(0, 0, bTexW, bTexH);
    bg.addColorStop(0, '#cfd5d8');
    bg.addColorStop(0.35, '#e8ecef');
    bg.addColorStop(0.65, '#bfc7cc');
    bg.addColorStop(1, '#d9dfe2');
    bc.fillStyle = bg;
    bc.fillRect(0, 0, bTexW, bTexH);
    // Brushed metal horizontal lines
    bc.strokeStyle = 'rgba(255,255,255,0.22)';
    for (let y = 0; y < bTexH; y += 3) {
      bc.beginPath(); bc.moveTo(0, y); bc.lineTo(bTexW, y); bc.stroke();
    }
    // Chamfered edge
    bc.strokeStyle = '#7b858b';
    bc.lineWidth = 8;
    bc.strokeRect(4, 4, bTexW - 8, bTexH - 8);
    bc.strokeStyle = '#f8fafb';
    bc.lineWidth = 3;
    bc.strokeRect(10, 10, bTexW - 20, bTexH - 20);
    // Holes punched transparently via destination-out? Paint dark tabletop color + machined bevel instead!
    const holes = [
      { x: 90, y: 190, r: 40 },  // left Ø8.0mm -> mm (117,23)
      { x: 530, y: 190, r: 40 }, // right Ø8.0mm -> mm (161,23)
      { x: 310, y: 190, r: 70 }  // center Ø14.0mm -> mm (139,23)
    ];
    for (const h of holes) {
      bc.fillStyle = '#8b9499';
      bc.beginPath(); bc.arc(h.x, h.y, h.r + 7, 0, Math.PI * 2); bc.fill();
      bc.fillStyle = '#998f79';
      bc.beginPath(); bc.arc(h.x, h.y, h.r, 0, Math.PI * 2); bc.fill();
      bc.strokeStyle = 'rgba(40,34,24,0.45)';
      bc.lineWidth = 5;
      bc.beginPath(); bc.arc(h.x + 2, h.y + 3, h.r - 2, Math.PI * 0.9, Math.PI * 1.9); bc.stroke();
    }
    // Engraved part number
    bc.fillStyle = '#535e63';
    bc.font = '600 18px monospace';
    bc.fillText('AL6061 · REV-B', 228, 344);

    // Subtle 2mm machined plate thickness edge illusion along bottom/right sides
    const edgeCorners = [
      map(170, 4), map(170, 42), map(108, 42)
    ];
    ctx.fillStyle = '#6f797f';
    poly([
      edgeCorners[1], edgeCorners[2],
      { x: edgeCorners[2].x + 2, y: edgeCorners[2].y + 8 },
      { x: edgeCorners[1].x + 3, y: edgeCorners[1].y + 8 }
    ]);
    ctx.fill();
    poly([
      edgeCorners[0], edgeCorners[1],
      { x: edgeCorners[1].x + 3, y: edgeCorners[1].y + 8 },
      { x: edgeCorners[0].x + 3, y: edgeCorners[0].y + 7 }
    ]);
    ctx.fill();

    // Warp bracket texture onto exact mm rect [108..170] x [4..42]
    const bData = bc.getImageData(0, 0, bTexW, bTexH).data;
    const bPts = [map(108, 4), map(170, 4), map(170, 42), map(108, 42)];
    const bu0 = Math.floor(Math.min(...bPts.map(p => p.x))) - 2;
    const bu1 = Math.ceil(Math.max(...bPts.map(p => p.x))) + 2;
    const bv0 = Math.floor(Math.min(...bPts.map(p => p.y))) - 2;
    const bv1 = Math.ceil(Math.max(...bPts.map(p => p.y))) + 2;
    const bf = ctx.getImageData(bu0, bv0, bu1 - bu0, bv1 - bv0);
    const bd = bf.data;
    for (let y = 0; y < bf.height; y++) {
      const py = bv0 + y;
      for (let x = 0; x < bf.width; x++) {
        const px = bu0 + x;
        const m = root.BoothHomography.applyHomography(imgToMm, { x: px, y: py });
        if (!m || m.x < 108 || m.x > 170 || m.y < 4 || m.y > 42) continue;
        const tx = Math.min(bTexW - 1, Math.max(0, Math.round(((m.x - 108) / 62) * (bTexW - 1))));
        const ty = Math.min(bTexH - 1, Math.max(0, Math.round(((m.y - 4) / 38) * (bTexH - 1))));
        const ti = (ty * bTexW + tx) * 4;
        const fi = (y * bf.width + x) * 4;
        bd[fi] = bData[ti];
        bd[fi + 1] = bData[ti + 1];
        bd[fi + 2] = bData[ti + 2];
        bd[fi + 3] = 255;
      }
    }
    ctx.putImageData(bf, bu0, bv0);

    // Return ground truth measurements & sample contact so demo works in 2 clicks.
    const demoMeasurements = [
      {
        id: 'm-demo-1',
        label: 'Outer Width',
        p1: map(108, 4),
        p2: map(170, 4)
      },
      {
        id: 'm-demo-2',
        label: 'Hole Pitch',
        p1: map(117, 23),
        p2: map(161, 23)
      }
    ];
    const demoContact = {
      sampleName: 'AL6061 Flange Bracket (Demo)',
      company: '達峰精密工業 / Apex Precision Co.',
      name: '林志明 Kevin Lin',
      title: 'Sales Manager',
      phone: '+886-2-2790-5588',
      email: 'kevin@apex-precision.example',
      qty: 'MOQ 500 pcs',
      dueDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
      notes: 'Anodized matte silver. Confirm hole tolerance ±0.1mm before CNC tooling.'
    };
    return {
      canvas,
      width: W,
      height: H,
      corners: cardCorners,
      cardW: 90,
      cardH: 54,
      measurements: demoMeasurements,
      contact: demoContact
    };
  }

  const api = { createDemoScene };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.BoothDemo = api;
})(typeof window !== 'undefined' ? window : globalThis);
