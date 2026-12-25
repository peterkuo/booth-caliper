// Original BoothCaliper icon: minimalist business card + precision caliper ticks.
import { deflateSync, crc32 } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

function u32(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
}
function chunk(type, data) {
  const input = Buffer.concat([Buffer.from(type), data]);
  return Buffer.concat([u32(data.length), input, u32(crc32(input))]);
}
function insideRoundRect(x, y, rx, ry, rw, rh, rad) {
  const cx = Math.max(rx + rad, Math.min(x, rx + rw - rad));
  const cy = Math.max(ry + rad, Math.min(y, ry + rh - rad));
  return Math.hypot(x - cx, y - cy) <= rad;
}

mkdirSync('icons', { recursive: true });
for (const n of [180, 192, 512]) {
  const data = Buffer.alloc((n * 3 + 1) * n);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const u = (x + 0.5) / n;
      const v = (y + 0.5) / n;
      let col = 0x2f5d50; // Muji deep slate-pine
      // Card body (90:54 ratio -> 0.56 x 0.34 centered slightly high)
      if (insideRoundRect(u, v, 0.22, 0.24, 0.56, 0.34, 0.04)) {
        col = 0xf5f3ec;
        // Accent left stripe on card
        if (u < 0.265) col = 0xc88a2e;
        // Card text-hint bars
        if (u > 0.32 && u < 0.62 && v > 0.33 && v < 0.365) col = 0x2f5d50;
        if (u > 0.32 && u < 0.54 && v > 0.415 && v < 0.44) col = 0x7b8980;
        if (u > 0.32 && u < 0.68 && v > 0.475 && v < 0.495) col = 0xb5b8ad;
      }
      // Corner registration brackets (amber L-corners)
      const inBracket =
        (u > 0.16 && u < 0.26 && v > 0.18 && v < 0.205) ||
        (u > 0.16 && u < 0.185 && v > 0.18 && v < 0.28) ||
        (u > 0.74 && u < 0.84 && v > 0.18 && v < 0.205) ||
        (u > 0.815 && u < 0.84 && v > 0.18 && v < 0.28);
      if (inBracket) col = 0xe8b45c;
      // Caliper ruler bar below the card
      if (u > 0.18 && u < 0.82 && v > 0.69 && v < 0.73) col = 0xf5f3ec;
      // Caliper tick marks along bottom edge
      if (v > 0.65 && v < 0.76) {
        const ticks = [0.19, 0.28, 0.37, 0.46, 0.55, 0.64, 0.73, 0.81];
        for (let i = 0; i < ticks.length; i++) {
          const longTick = i === 0 || i === ticks.length - 1 || i === 3;
          const topY = longTick ? 0.65 : 0.69;
          const botY = longTick ? 0.78 : 0.75;
          if (Math.abs(u - ticks[i]) < 0.014 && v > topY && v < botY) {
            col = longTick ? 0xe8b45c : 0xf5f3ec;
          }
        }
      }
      data.writeUIntBE(col, y * (n * 3 + 1) + 1 + x * 3, 3);
    }
  }
  const png = Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([u32(n), u32(n), Buffer.from([8, 2, 0, 0, 0])])),
    chunk('IDAT', deflateSync(data)),
    chunk('IEND', Buffer.alloc(0))
  ]);
  writeFileSync('icons/app-' + n + '.png', png);
}
console.log('Generated icons/app-180.png, app-192.png, app-512.png');
