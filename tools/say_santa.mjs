// Santa's words, spoken by an open voice model: Kokoro-82M (Apache-2.0). Fetches the model once, about 330 MB.
// Usage: npm install --no-save kokoro-js@1.2.1 && RAW_DIR=/path/to/raw node tools/say_santa.mjs
import { mkdirSync, writeFileSync } from 'node:fs'
import { KokoroTTS } from 'kokoro-js'
const out = `${process.env.RAW_DIR || 'raw'}/sound/santa`, tts = await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', { dtype: 'fp32', device: 'cpu' }), a = await tts.generate('Ho, ho, ho! Merry Christmas!', { voice: 'am_santa', speed: .7 })
mkdirSync(out, { recursive: true }); writeFileSync(`${out}/src.wav`, Buffer.from(a.toWav())); console.log((a.audio.length / a.sampling_rate).toFixed(2), 's')
