/* Draws the app icons (a barbell) as PNGs with no dependencies. Run with: npm run icons */
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';

const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = b => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };

function icon(size, pad) {
  const px = Buffer.alloc(size * (size * 4 + 1)), u = size * (1 - 2 * pad) / 100, o = size * pad;
  const bg = [18, 18, 17], fg = [57, 135, 229], steel = [240, 239, 236];
  // rectangles in a 100x100 design grid: [x, y, w, h, colour]
  const R = [[8, 47, 84, 6, steel], [20, 26, 9, 48, fg], [31, 34, 7, 32, fg], [71, 26, 9, 48, fg], [62, 34, 7, 32, fg]];
  for (let y = 0; y < size; y++) {
    px[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      let c = bg; for (const [rx, ry, rw, rh, col] of R) if (x >= o + rx * u && x < o + (rx + rw) * u && y >= o + ry * u && y < o + (ry + rh) * u) c = col;
      px.set([...c, 255], y * (size * 4 + 1) + 1 + x * 4);
    }
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(px)), chunk('IEND', Buffer.alloc(0))]);
}
writeFileSync('public/icon-192.png', icon(192, 0.04));
writeFileSync('public/icon-512.png', icon(512, 0.04));
writeFileSync('public/icon-maskable.png', icon(512, 0.16));
console.log('icons written');
