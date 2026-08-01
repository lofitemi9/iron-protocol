/**
 * Iron Protocol — https://github.com/lofitemi9/iron-protocol
 * Copyright (c) 2026 Temiloluwa Shokunbi. Licensed under CC BY-NC 4.0.
 * Noncommercial use with attribution. Commercial use requires permission.
 */
/**
 * Reject steady-state ambient noise (AC, fan, vacuum) and sustained music before wake STT.
 * Speech has dynamic peaks with natural silence gaps; noise is flat; music is continuous.
 */

export type WakeClipQualityResult = {
  ok: boolean
  reason?: string
}

const MIN_FRAMES = 8
const FRAME_MS = 0.02 // 20 ms frames

export function isLikelyWakeSpeech(
  audio: Float32Array,
  sampleRate = 16000,
): WakeClipQualityResult {
  if (audio.length < sampleRate * 0.3) {
    return { ok: false, reason: 'too_short' }
  }

  const frameSize = Math.max(160, Math.floor(sampleRate * FRAME_MS))
  const hop = Math.floor(frameSize / 2)
  const rmsValues: number[] = []

  for (let i = 0; i + frameSize <= audio.length; i += hop) {
    let sum = 0
    for (let j = 0; j < frameSize; j++) {
      const v = audio[i + j]!
      sum += v * v
    }
    rmsValues.push(Math.sqrt(sum / frameSize))
  }

  if (rmsValues.length < MIN_FRAMES) {
    return { ok: false, reason: 'too_few_frames' }
  }

  const maxRms = Math.max(...rmsValues)
  const minRms = Math.min(...rmsValues)
  const meanRms = rmsValues.reduce((a, b) => a + b, 0) / rmsValues.length

  if (meanRms < 0.002) {
    return { ok: false, reason: 'too_quiet' }
  }

  const dynamicRangeDb =
    maxRms > 0 && minRms > 0
      ? 20 * Math.log10(maxRms / Math.max(minRms, 1e-9))
      : 0

  const crestFactor = meanRms > 0 ? maxRms / meanRms : 0

  // Steady noise: low dynamic range and low crest factor (speech typically > 6 dB range, crest > 2.5)
  if (dynamicRangeDb < 6 && crestFactor < 2.5) {
    return { ok: false, reason: 'steady_noise' }
  }

  if (maxRms > 0 && (maxRms - minRms) / maxRms < 0.15) {
    return { ok: false, reason: 'flat_envelope' }
  }

  // Music has almost no silence — its floor stays high relative to its ceiling.
  // Speech has true silence frames (word gaps + VAD padding) that drag the floor down.
  // Compare the 20th-percentile RMS (floor) against the 90th-percentile (ceiling):
  //   speech in quiet room:  p20 ≈ 0.001, p90 ≈ 0.07 → ratio ≈ 0.01 → PASS
  //   speech with background music: p20 ≈ 0.03, p90 ≈ 0.09 → ratio ≈ 0.33 → PASS
  //   music alone (jazz/vocals): p20 ≈ 0.03, p90 ≈ 0.07 → ratio ≈ 0.45+ → REJECT
  // Using p90 instead of maxRms avoids being fooled by occasional loud drum hits.
  if (rmsValues.length > 20) {
    const sorted = [...rmsValues].sort((a, b) => a - b)
    const p20 = sorted[Math.floor(sorted.length * 0.20)]!
    const p90 = sorted[Math.floor(sorted.length * 0.90)]!
    if (p90 > 0 && p20 / p90 > 0.45) {
      return { ok: false, reason: 'sustained_music' }
    }
  }

  return { ok: true }
}
