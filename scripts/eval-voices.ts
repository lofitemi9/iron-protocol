/**
 * Voice candidate evaluator — runs the same Alfred line through multiple ElevenLabs voices
 * and saves .mp3 files to public/voice-samples/ for side-by-side comparison.
 *
 * Usage:  npx tsx scripts/eval-voices.ts
 * Requires: ELEVENLABS_API_KEY in .env
 */

import * as fs from 'fs'
import * as path from 'path'
import * as https from 'https'
import * as http from 'http'

const API_KEY = process.env.ELEVENLABS_API_KEY
if (!API_KEY) {
  console.error('ELEVENLABS_API_KEY not set in environment')
  process.exit(1)
}

// Alfred test line — captures JARVIS cadence + Pennyworth restraint
const TEST_LINE =
  "Three tasks pending, sir. Protein at forty-two grams past midday, and you haven't trained in four days. At current trajectory, the week closes below every baseline. I'd recommend a brief session before 20:00."

// ElevenLabs voice candidates — deep British male voices
const CANDIDATES = [
  { id: 'onwK4e9ZLuTAKqWW03F9', name: 'daniel',    label: 'Daniel (current default)' },
  { id: 'N2lVS1w4EtoT3dr4eOWO', name: 'callum',    label: 'Callum' },
  { id: 'IKne3meq5aSn9XLyUdCD', name: 'charlie',   label: 'Charlie' },
  { id: 'XB0fDUnXU5powFXDhCwa', name: 'charlotte', label: 'Charlotte' },
  { id: 'nPczCjzI2devNBz1zQrb', name: 'brian',     label: 'Brian' },
]

const OUTPUT_DIR = path.join(process.cwd(), 'public', 'voice-samples')
fs.mkdirSync(OUTPUT_DIR, { recursive: true })

async function synthesize(voiceId: string, name: string): Promise<void> {
  const url = `https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`
  const body = JSON.stringify({
    text: TEST_LINE,
    model_id: 'eleven_multilingual_v2',
    voice_settings: { stability: 0.55, similarity_boost: 0.75, style: 0.35, speed: 1.1, use_speaker_boost: true },
  })

  return new Promise((resolve, reject) => {
    const req = https.request(
      url,
      {
        method: 'POST',
        headers: {
          'xi-api-key': API_KEY!,
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(body),
        },
      },
      (res: http.IncomingMessage) => {
        if (res.statusCode !== 200) {
          let err = ''
          res.on('data', (chunk: Buffer) => { err += chunk.toString() })
          res.on('end', () => reject(new Error(`ElevenLabs ${res.statusCode}: ${err.slice(0, 200)}`)))
          return
        }
        const outPath = path.join(OUTPUT_DIR, `${name}.mp3`)
        const ws = fs.createWriteStream(outPath)
        res.pipe(ws)
        ws.on('finish', () => { console.log(`  Saved → ${outPath}`); resolve() })
        ws.on('error', reject)
      }
    )
    req.on('error', reject)
    req.write(body)
    req.end()
  })
}

async function main() {
  console.log('\nAlfred voice evaluator')
  console.log('Test line:', TEST_LINE)
  console.log(`Synthesizing ${CANDIDATES.length} candidates...\n`)

  for (const c of CANDIDATES) {
    process.stdout.write(`  ${c.label}...`)
    try {
      await synthesize(c.id, c.name)
    } catch (e) {
      console.error(`  FAILED: ${e instanceof Error ? e.message : String(e)}`)
    }
  }

  const manifest = CANDIDATES.map(c => ({
    id: c.id,
    name: c.name,
    label: c.label,
    file: `/voice-samples/${c.name}.mp3`,
  }))
  fs.writeFileSync(
    path.join(OUTPUT_DIR, 'manifest.json'),
    JSON.stringify(manifest, null, 2)
  )
  console.log('\nManifest written to public/voice-samples/manifest.json')
  console.log('Open /settings to compare via the Voice A/B player.\n')
}

main().catch(e => { console.error(e); process.exit(1) })
