import { NextResponse } from 'next/server'
import { stripSpeechMarkers } from '@/lib/utils/formatVoiceTranscript'

export async function POST(req: Request) {
  try {
    const { text } = await req.json()
    if (!text?.trim()) return NextResponse.json({ error: 'No text' }, { status: 400 })

    const apiKey = process.env.ELEVENLABS_API_KEY
    const voiceId = process.env.ELEVENLABS_VOICE_ID

    if (!apiKey || !voiceId) {
      return NextResponse.json({ error: 'ElevenLabs not configured' }, { status: 503 })
    }

    // Strip speech markers like [pause], [exhales] — flash v2.5 can't interpret audio tags and
    // reads them aloud verbatim. (Only eleven_v3 supports tags; revisit if the model changes.)
    // Cap at ElevenLabs flash's 5000-char request limit — the API's ceiling, not a style choice.
    const rawText = stripSpeechMarkers(text as string).slice(0, 5000)

    const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`, {
      method: 'POST',
      headers: {
        'xi-api-key': apiKey,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        text: rawText,
        model_id: 'eleven_flash_v2_5',
        voice_settings: {
          stability: 0.55,
          similarity_boost: 0.75,
          style: 0.40,
          speed: 1.0,
          use_speaker_boost: true,
        },
      }),
    })

    if (!res.ok) {
      const err = await res.text()
      // Log full error server-side only — never expose API internals to the client
      console.error(`ElevenLabs ${res.status}:`, err)
      return NextResponse.json({ error: 'TTS unavailable' }, { status: 502 })
    }

    const audioBuffer = await res.arrayBuffer()
    return new Response(audioBuffer, {
      headers: { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'no-store' },
    })
  } catch (e) {
    console.error('TTS route error:', e)
    return NextResponse.json({ error: 'TTS unavailable' }, { status: 500 })
  }
}
