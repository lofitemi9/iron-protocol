// Generates public/icons/icon-192.png and icon-512.png
// Pure Node.js — no external dependencies needed
const zlib = require('zlib')
const fs   = require('fs')
const path = require('path')

// ── PNG encoder ──────────────────────────────────────────────────────────────
const CRC_T = new Uint32Array(256)
for (let n = 0; n < 256; n++) {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1)
  CRC_T[n] = c
}
function crc32(buf) {
  let c = 0xFFFFFFFF
  for (const b of buf) c = CRC_T[(c ^ b) & 0xFF] ^ (c >>> 8)
  return (c ^ 0xFFFFFFFF) >>> 0
}
function pngChunk(type, data) {
  const t = Buffer.from(type)
  const l = Buffer.alloc(4); l.writeUInt32BE(data.length)
  const c = Buffer.alloc(4); c.writeUInt32BE(crc32(Buffer.concat([t, data])))
  return Buffer.concat([l, t, data, c])
}
function buildPNG(size, getPixel) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8; ihdr[9] = 2   // 8-bit RGB
  const rowBytes = 1 + size * 3
  const rows = Buffer.alloc(size * rowBytes)
  for (let y = 0; y < size; y++) {
    rows[y * rowBytes] = 0   // filter: None
    for (let x = 0; x < size; x++) {
      const [r, g, b] = getPixel(x, y, size)
      const off = y * rowBytes + 1 + x * 3
      rows[off] = r; rows[off + 1] = g; rows[off + 2] = b
    }
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(rows, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ])
}

// ── Geometry ─────────────────────────────────────────────────────────────────
function distSeg(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay
  if (dx === 0 && dy === 0) return Math.hypot(px - ax, py - ay)
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
  return Math.hypot(px - ax - t * dx, py - ay - t * dy)
}

// ── Icon pixel function ───────────────────────────────────────────────────────
// Design: near-black background (#080102), two concentric amber HUD rings,
//         amber "A" letterform centered — matches Iron Protocol / Alfred aesthetic
function ironPixel(x, y, s) {
  const BG    = [8, 1, 2]        // #080102 — Gotham black
  const AMBER = [200, 160, 72]   // #C8A048 — iron amber
  const RING1 = [80, 64, 28]     // dim amber — outer ring
  const RING2 = [44, 35, 15]     // very dim  — inner ring

  const cx = s / 2
  const cy = s / 2
  const r  = Math.hypot(x - cx, y - cy)

  // Two concentric HUD rings
  if (r >= s * 0.455 && r <= s * 0.475) return RING1
  if (r >= s * 0.405 && r <= s * 0.418) return RING2

  // "A" letterform — three strokes
  const sw  = s * 0.082    // stroke radius

  const apx = cx,        apy = s * 0.165   // apex (top-center)
  const blx = s * 0.170, bly = s * 0.830   // base left
  const brx = s * 0.830, bry = s * 0.830   // base right

  const dL = distSeg(x, y, apx, apy, blx, bly)  // left diagonal
  const dR = distSeg(x, y, apx, apy, brx, bry)  // right diagonal

  // Crossbar — horizontal, at 54% height, spans between inner edges of legs
  const crossY = s * 0.540
  const tL   = (crossY - apy) / (bly - apy)
  const tR   = (crossY - apy) / (bry - apy)
  const cLx  = apx + tL * (blx - apx) + sw * 0.65   // inner edge of left leg
  const cRx  = apx + tR * (brx - apx) - sw * 0.65   // inner edge of right leg
  const onCross = Math.abs(y - crossY) < sw * 0.45 && x >= cLx && x <= cRx

  if (dL < sw || dR < sw || onCross) return AMBER
  return BG
}

// ── Generate ─────────────────────────────────────────────────────────────────
const outDir = path.join(__dirname, '..', 'public', 'icons')
fs.mkdirSync(outDir, { recursive: true })

const sizes = [192, 512]
for (const size of sizes) {
  const out = path.join(outDir, `icon-${size}.png`)
  fs.writeFileSync(out, buildPNG(size, ironPixel))
  console.log(`✓ ${out} (${size}x${size})`)
}
console.log('Done.')
