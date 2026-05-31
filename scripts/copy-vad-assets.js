const fs   = require('fs')
const path = require('path')

const vadDist = path.join(__dirname, '../node_modules/@ricky0123/vad-web/dist')
const ortDist = path.join(__dirname, '../node_modules/onnxruntime-web/dist')
const destDir = path.join(__dirname, '../public/vad')

fs.mkdirSync(destDir, { recursive: true })

// AudioWorklet bundle and Silero model (legacy = smaller, faster)
fs.copyFileSync(path.join(vadDist, 'vad.worklet.bundle.min.js'), path.join(destDir, 'vad.worklet.bundle.min.js'))
fs.copyFileSync(path.join(vadDist, 'silero_vad_legacy.onnx'),    path.join(destDir, 'silero_vad_legacy.onnx'))

// ONNX runtime WASM — .wasm binaries + .mjs ESM glue files the browser fetches dynamically
const wasmFiles = [
  'ort-wasm-simd-threaded.wasm',
  'ort-wasm-simd-threaded.mjs',
  'ort-wasm-simd-threaded.asyncify.wasm',
  'ort-wasm-simd-threaded.asyncify.mjs',
]
for (const f of wasmFiles) {
  const src = path.join(ortDist, f)
  if (fs.existsSync(src)) {
    fs.copyFileSync(src, path.join(destDir, f))
  }
}

console.log('[postinstall] VAD assets → public/vad/')
