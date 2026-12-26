'use strict';

// Pure JS exporters for BoothCaliper: RFC vCard 3.0 (.vcf), RFC 5545 iCalendar (.ics),
// and HiDPI Factory Quotation Spec Card PNG renderer.
(function (root) {
  const escVCard = s => String(s ?? '')
    .replaceAll('\\', '\\\\')
    .replaceAll('\r\n', '\\n')
    .replaceAll('\n', '\\n')
    .replaceAll('\r', '\\n')
    .replaceAll(';', '\\;')
    .replaceAll(',', '\\,');

  const escICS = s => String(s ?? '')
    .replaceAll('\\', '\\\\')
    .replaceAll('\r\n', '\\n')
    .replaceAll('\n', '\\n')
    .replaceAll('\r', '\\n')
    .replaceAll(';', '\\;')
    .replaceAll(',', '\\,');

  function safeSlug(s) {
    const clean = String(s || 'sample')
      .trim()
      .toLowerCase()
      .replace(/[^\p{L}\p{N}-]+/gu, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32);
    return clean || 'sample';
  }

  function splitPersonName(full) {
    const clean = String(full || '').trim();
    if (!clean) return { last: '', first: '' };
    const parts = clean.split(/\s+/);
    if (parts.length >= 2) return { first: parts.slice(0, -1).join(' '), last: parts[parts.length - 1] };
    // For single CJK full names (e.g. 林志明), keep family name separate when 2-4 chars.
    if (/^[\p{Script=Han}]{2,4}$/u.test(clean)) return { last: clean[0], first: clean.slice(1) };
    return { last: clean, first: '' };
  }

  function buildVCard(contact, measurements, cardSpec, notesExtra) {
    const fullName = String(contact.name || '').trim() || String(contact.company || '').trim() || 'Booth Contact';
    const { last, first } = splitPersonName(contact.name || fullName);
    const dimSummary = measurements.map((m, i) =>
      `L${i + 1}${m.label ? ' ' + m.label : ''}: ${m.length.toFixed(1)} mm`
    ).join(' | ');
    const noteParts = [
      contact.sampleName ? `Sample: ${contact.sampleName}` : '',
      contact.qty ? `Qty/MOQ: ${contact.qty}` : '',
      contact.dueDate ? `Target Date: ${contact.dueDate}` : '',
      dimSummary ? `Dims (${cardSpec}): ${dimSummary}` : '',
      contact.notes || '',
      notesExtra || ''
    ].filter(Boolean);
    const lines = [
      'BEGIN:VCARD',
      'VERSION:3.0',
      `N:${escVCard(last)};${escVCard(first)};;;`,
      `FN:${escVCard(fullName)}`
    ];
    if (contact.company?.trim()) lines.push(`ORG:${escVCard(contact.company.trim())}`);
    if (contact.title?.trim()) lines.push(`TITLE:${escVCard(contact.title.trim())}`);
    if (contact.phone?.trim()) lines.push(`TEL;TYPE=CELL,VOICE:${escVCard(contact.phone.trim())}`);
    if (contact.email?.trim()) lines.push(`EMAIL;TYPE=WORK,INTERNET:${escVCard(contact.email.trim())}`);
    if (noteParts.length) lines.push(`NOTE:${escVCard(noteParts.join('\n'))}`);
    lines.push('PRODID:-//TaiOne//BoothCaliper//EN');
    lines.push('REV:' + new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z'));
    lines.push('END:VCARD');
    return lines.join('\r\n') + '\r\n';
  }

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function toICSStamp(dateObj) {
    return `${dateObj.getUTCFullYear()}${pad2(dateObj.getUTCMonth() + 1)}${pad2(dateObj.getUTCDate())}T${pad2(dateObj.getUTCHours())}${pad2(dateObj.getUTCMinutes())}${pad2(dateObj.getUTCSeconds())}Z`;
  }

  function foldICS(line) {
    // Simple safe UTF-8 folding around 70 bytes keeps RFC 5545 parsers happy.
    const out = [];
    let cur = '';
    let bytes = 0;
    for (const ch of line) {
      const b = ch.codePointAt(0) <= 0x7f ? 1 : ch.codePointAt(0) <= 0x7ff ? 2 : ch.codePointAt(0) <= 0xffff ? 3 : 4;
      if (bytes + b > 72 && cur) {
        out.push(cur);
        cur = ' ' + ch;
        bytes = 1 + b;
      } else {
        cur += ch;
        bytes += b;
      }
    }
    if (cur) out.push(cur);
    return out.join('\r\n');
  }

  function buildICS(contact, measurements, cardSpec, options = {}) {
    const dueStr = String(contact.dueDate || '').trim();
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dueStr);
    const now = options.now instanceof Date ? options.now : new Date();
    const targetDate = match
      ? new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])))
      : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 3));
    const endDate = new Date(targetDate.getTime() + 86400000);
    const fmtDate = d => `${d.getUTCFullYear()}${pad2(d.getUTCMonth() + 1)}${pad2(d.getUTCDate())}`;
    const sample = String(contact.sampleName || '').trim() || 'Sample Quote';
    const who = [contact.company, contact.name].map(s => String(s || '').trim()).filter(Boolean).join(' · ');
    const summary = options.prefix
      ? `${options.prefix}: ${sample}${who ? ' (' + who + ')' : ''}`
      : `Quote / Delivery Follow-up: ${sample}${who ? ' (' + who + ')' : ''}`;
    const descParts = [
      who ? `Contact: ${who}` : '',
      contact.phone ? `Tel: ${contact.phone}` : '',
      contact.email ? `Email: ${contact.email}` : '',
      contact.qty ? `Qty/MOQ: ${contact.qty}` : '',
      `Card ref: ${cardSpec}`,
      ...measurements.map((m, i) => `L${i + 1}${m.label ? ' ' + m.label : ''}: ${m.length.toFixed(1)} mm (${m.dx.toFixed(1)} x ${m.dy.toFixed(1)} mm)`),
      contact.notes ? `Notes: ${contact.notes}` : ''
    ].filter(Boolean);
    const uid = `booth-caliper-${fmtDate(targetDate)}-${safeSlug(sample)}-${Math.abs(hashStr(summary + descParts.join('|'))).toString(36)}@local`;
    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//TaiOne//BoothCaliper//EN',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      'BEGIN:VEVENT',
      `UID:${uid}`,
      `DTSTAMP:${toICSStamp(now)}`,
      `DTSTART;VALUE=DATE:${fmtDate(targetDate)}`,
      `DTEND;VALUE=DATE:${fmtDate(endDate)}`,
      `SUMMARY:${escICS(summary)}`,
      `DESCRIPTION:${escICS(descParts.join('\n'))}`,
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escICS(summary)}`,
      'TRIGGER:-P1D',
      'END:VALARM',
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escICS(summary)}`,
      'TRIGGER:PT9H',
      'END:VALARM',
      'END:VEVENT',
      'END:VCALENDAR'
    ];
    return lines.map(foldICS).join('\r\n') + '\r\n';
  }

  function hashStr(s) {
    let h = 2166136261;
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    return h >>> 0;
  }

  function drawRoundedRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function wrapTextLines(ctx, text, maxWidth, maxLines = 4) {
    const clean = String(text || '').replace(/\s+/g, ' ').trim();
    if (!clean) return [];
    const lines = [];
    let cur = '';
    for (const ch of clean) {
      const next = cur + ch;
      if (ctx.measureText(next).width > maxWidth && cur) {
        lines.push(cur.trimEnd());
        if (lines.length >= maxLines) {
          lines[maxLines - 1] = lines[maxLines - 1].slice(0, -1) + '…';
          return lines;
        }
        cur = ch === ' ' ? '' : ch;
      } else {
        cur = next;
      }
    }
    if (cur.trim()) lines.push(cur.trimEnd());
    return lines;
  }

  function buildPlainSummary(contact, measurements, cardSpec, labels = {}) {
    const title = String(contact.sampleName || '').trim() || labels.specTitle || 'Sample Quote';
    const lines = [`[${title}]`];
    if (measurements.length) {
      lines.push(`Ref: ${cardSpec}`);
      measurements.forEach((m, i) => {
        const lbl = m.label ? ` (${m.label})` : '';
        lines.push(`- L${i + 1}${lbl}: ${m.length.toFixed(1)} mm (Δ${m.dx.toFixed(1)}×${m.dy.toFixed(1)})`);
      });
    }
    const who = [contact.company, contact.name, contact.title].map(s => String(s || '').trim()).filter(Boolean).join(' · ');
    if (who) lines.push(`${labels.contactHeader || 'Contact'}: ${who}`);
    if (contact.phone?.trim()) lines.push(`${labels.fPhone || 'Tel'}: ${contact.phone.trim()}`);
    if (contact.email?.trim()) lines.push(`${labels.fEmail || 'Email'}: ${contact.email.trim()}`);
    if (contact.qty?.trim()) lines.push(`${labels.fQty || 'MOQ'}: ${contact.qty.trim()}`);
    if (contact.dueDate?.trim()) lines.push(`${labels.fDue || 'Target'}: ${contact.dueDate.trim()}`);
    if (contact.notes?.trim()) lines.push(`${labels.fNotes || 'Note'}: ${contact.notes.trim()}`);
    return lines.join('\n');
  }

  function drawSpecCardCanvas(opts) {
    const {
      annotatedCanvas,
      cardCropCanvas,
      calibration,
      cardLabel,
      measurements,
      contact,
      labels,
      timestampText
    } = opts;
    const W = 1200;
    const pad = 44;
    const contentW = W - pad * 2;
    const imgMaxH = 620;
    const srcW = annotatedCanvas?.width || 960;
    const srcH = annotatedCanvas?.height || 640;
    const scale = Math.min(contentW / srcW, imgMaxH / srcH);
    const drawW = Math.round(srcW * scale);
    const drawH = Math.round(srcH * scale);

    const rowH = 38;
    const tableRows = Math.max(1, measurements.length);
    const tableH = 44 + tableRows * rowH;

    // Pre-measure wrapped right-column lines so long notes never silently truncate
    const leftW = Math.round(contentW * 0.56);
    const rightX = pad + leftW + 24;
    const rightW = contentW - leftW - 24;
    const textMaxW = cardCropCanvas ? rightW - 156 : rightW - 32;
    const probeCanvas = document.createElement('canvas');
    const probeCtx = probeCanvas.getContext('2d');
    probeCtx.font = '400 15px system-ui, -apple-system, sans-serif';
    const fields = [
      [labels.fName, [contact.name, contact.title].filter(Boolean).join(' · '), 2],
      [labels.fPhone, contact.phone, 1],
      [labels.fEmail, contact.email, 2],
      [labels.fQty, contact.qty, 1],
      [labels.fDue, contact.dueDate, 1],
      [labels.fNotes, contact.notes, 5]
    ].filter(([, v]) => String(v || '').trim());
    const wrappedFieldLines = [];
    for (const [k, v, maxL] of fields) {
      const fullLine = `${k}: ${String(v).replace(/\s+/g, ' ')}`;
      wrappedFieldLines.push(...wrapTextLines(probeCtx, fullLine, textMaxW, maxL));
    }
    const lineH = 22;
    const infoH = Math.max(220, 62 + wrappedFieldLines.length * lineH + 16);

    const headerH = 112;
    const footerH = 64;
    const H = headerH + drawH + 28 + Math.max(tableH, infoH) + 28 + footerH;

    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');

    // Muji warm paper background
    ctx.fillStyle = '#f5f3ec';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#fffef9';
    drawRoundedRect(ctx, 20, 20, W - 40, H - 40, 20);
    ctx.fill();
    ctx.strokeStyle = '#deddd2';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Header band
    const title = String(contact.sampleName || '').trim() || labels.specTitle;
    ctx.fillStyle = '#2c382f';
    ctx.font = '700 32px system-ui, -apple-system, sans-serif';
    ctx.textBaseline = 'top';
    ctx.fillText(title.slice(0, 42), pad, 42);

    ctx.fillStyle = '#5c665d';
    ctx.font = '400 18px system-ui, -apple-system, sans-serif';
    ctx.fillText(`${labels.brand} · ${timestampText}`, pad, 84);

    // Calibration badge on right
    const areaPct = calibration?.ok ? (calibration.areaRatio * 100).toFixed(1) : '0.0';
    const isVerified = Boolean(calibration?.ok && calibration.minAreaOk);
    const badgeText = isVerified
      ? `✓ ${cardLabel} · ${areaPct}%`
      : `⚠ ${cardLabel} · ${areaPct}% (<5%)`;
    ctx.font = '600 17px system-ui, -apple-system, sans-serif';
    const bw = ctx.measureText(badgeText).width + 32;
    drawRoundedRect(ctx, W - pad - bw, 46, bw, 40, 20);
    ctx.fillStyle = isVerified ? '#e2f0e9' : '#fbe8dc';
    ctx.fill();
    ctx.strokeStyle = isVerified ? '#2f5d50' : '#b44c1e';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.fillStyle = isVerified ? '#20443a' : '#8c3410';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(badgeText, W - pad - bw / 2, 66);
    ctx.textAlign = 'left';

    // Divider
    ctx.strokeStyle = '#e5e4da';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(pad, headerH);
    ctx.lineTo(W - pad, headerH);
    ctx.stroke();

    // Annotated image box
    const imgBoxY = headerH + 16;
    const imgX = pad + Math.round((contentW - drawW) / 2);
    ctx.fillStyle = '#eae8df';
    drawRoundedRect(ctx, pad, imgBoxY, contentW, drawH, 12);
    ctx.fill();
    if (annotatedCanvas) {
      ctx.save();
      drawRoundedRect(ctx, pad, imgBoxY, contentW, drawH, 12);
      ctx.clip();
      ctx.drawImage(annotatedCanvas, imgX, imgBoxY, drawW, drawH);
      ctx.restore();
    }
    if (!isVerified) {
      ctx.save();
      ctx.fillStyle = 'rgba(180, 76, 30, 0.88)';
      drawRoundedRect(ctx, pad + 16, imgBoxY + 16, 350, 38, 8);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = '700 16px system-ui, -apple-system, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText(labels.lowAccStamp, pad + 30, imgBoxY + 35);
      ctx.restore();
    }

    // Two-column bottom section: Left measurements table, Right contact + mini card
    const botY = imgBoxY + drawH + 24;

    // Measurements Table
    ctx.fillStyle = '#2f5d50';
    drawRoundedRect(ctx, pad, botY, leftW, 38, 8);
    ctx.fill();
    ctx.fillStyle = '#fffef9';
    ctx.font = '600 16px system-ui, -apple-system, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText(labels.colId, pad + 14, botY + 19);
    ctx.fillText(labels.colLabel, pad + 68, botY + 19);
    ctx.textAlign = 'right';
    ctx.fillText(labels.colLen, pad + leftW - 140, botY + 19);
    ctx.fillText('ΔX × ΔY', pad + leftW - 14, botY + 19);
    ctx.textAlign = 'left';

    if (!measurements.length) {
      ctx.fillStyle = '#6f7770';
      ctx.font = '400 16px system-ui, -apple-system, sans-serif';
      ctx.fillText(labels.noDims, pad + 14, botY + 62);
    } else {
      measurements.forEach((m, i) => {
        const ry = botY + 42 + i * rowH;
        if (i % 2 === 1) {
          ctx.fillStyle = '#f2f1e8';
          ctx.fillRect(pad, ry, leftW, rowH);
        }
        ctx.fillStyle = '#2f5d50';
        ctx.font = '700 16px system-ui, -apple-system, sans-serif';
        ctx.fillText(`L${i + 1}`, pad + 14, ry + rowH / 2);
        ctx.fillStyle = '#2c382f';
        ctx.font = '400 16px system-ui, -apple-system, sans-serif';
        ctx.fillText(String(m.label || '—').slice(0, 18), pad + 68, ry + rowH / 2);
        ctx.textAlign = 'right';
        ctx.font = '700 17px system-ui, -apple-system, sans-serif';
        ctx.fillText(`${m.length.toFixed(1)} mm`, pad + leftW - 140, ry + rowH / 2);
        ctx.fillStyle = '#5c665d';
        ctx.font = '400 14px system-ui, -apple-system, sans-serif';
        ctx.fillText(`${m.dx.toFixed(1)} × ${m.dy.toFixed(1)}`, pad + leftW - 14, ry + rowH / 2);
        ctx.textAlign = 'left';
      });
    }

    // Contact / Quote box on right
    const cardBoxH = Math.max(tableH, infoH);
    ctx.fillStyle = '#f5f3ec';
    drawRoundedRect(ctx, rightX, botY, rightW, cardBoxH, 12);
    ctx.fill();
    ctx.strokeStyle = '#deddd2';
    ctx.lineWidth = 1;
    ctx.stroke();

    let cy = botY + 20;
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#2c382f';
    ctx.font = '700 19px system-ui, -apple-system, sans-serif';
    ctx.fillText((contact.company || labels.contactHeader).slice(0, 28), rightX + 16, cy, textMaxW);
    cy += 28;
    ctx.font = '400 15px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#626c63';
    for (const line of wrappedFieldLines) {
      if (cy > botY + cardBoxH - 18) break;
      ctx.fillText(line, rightX + 16, cy, textMaxW);
      cy += lineH;
    }

    if (cardCropCanvas) {
      const tw = 128;
      const th = Math.round(tw * (cardCropCanvas.height / Math.max(1, cardCropCanvas.width)));
      const tx = rightX + rightW - tw - 14;
      const ty = botY + 18;
      ctx.fillStyle = '#fff';
      ctx.fillRect(tx - 2, ty - 2, tw + 4, th + 4);
      ctx.drawImage(cardCropCanvas, tx, ty, tw, th);
      ctx.strokeStyle = '#c8c6ba';
      ctx.lineWidth = 1;
      ctx.strokeRect(tx, ty, tw, th);
    }

    // Footer disclaimer
    const footY = H - 56;
    ctx.strokeStyle = '#e5e4da';
    ctx.beginPath();
    ctx.moveTo(pad, footY - 10);
    ctx.lineTo(W - pad, footY - 10);
    ctx.stroke();
    ctx.fillStyle = '#6f7770';
    ctx.font = '400 14px system-ui, -apple-system, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.fillText(labels.footerNote, pad, footY + 14);
    ctx.textAlign = 'right';
    ctx.fillText('by TaiOne', W - pad, footY + 14);
    ctx.textAlign = 'left';

    return canvas;
  }

  const api = {
    safeSlug,
    buildVCard,
    buildICS,
    buildPlainSummary,
    drawSpecCardCanvas
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.BoothExport = api;
})(typeof window !== 'undefined' ? window : globalThis);
