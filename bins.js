import fs from 'fs'
import path from 'path'
import { execFileSync, execFile } from 'child_process'
import { promisify } from 'util'
import ffmpegStatic from 'ffmpeg-static'
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts'

const execFileAsync = promisify(execFile)
function hasCmd(cmd) {
  try { execFileSync(cmd, ['--version'], { stdio: 'ignore' }); return true } catch { return false }
}

export const FFMPEG_BIN = hasCmd('ffmpeg') ? 'ffmpeg' : (ffmpegStatic || 'ffmpeg')
const localYt = path.resolve('./bin/yt-dlp')

export function getYtDlpBin() {
  if (hasCmd('yt-dlp')) return 'yt-dlp'
  if (fs.existsSync(localYt)) return localYt
  return 'yt-dlp'
}

export async function ensureYtDlp() {
  if (hasCmd('yt-dlp') || fs.existsSync(localYt)) return
  try {
    fs.mkdirSync('./bin', { recursive: true })
    console.log('⬇️ Downloading yt-dlp_linux for Cloud...')
    const res = await fetch('https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_linux')
    if (res.ok) {
      fs.writeFileSync(localYt, Buffer.from(await res.arrayBuffer()))
      fs.chmodSync(localYt, 0o755)
      console.log('✅ yt-dlp_linux ready!')
    }
  } catch (e) { console.log('⚠️ yt-dlp download skipped:', e.message) }
}

export async function getMediaInfo(filePath) {
  try { await execFileAsync(FFMPEG_BIN, ['-i', filePath]) } catch (e) {
    const out = String(e.stderr || '')
    const m = out.match(/Duration:\s*(\d+):(\d+):([\d.]+)/)
    const dur = m ? (+m[1] * 3600 + +m[2] * 60 + parseFloat(m[3])) : 0
    return { dur, hasAudio: /Audio:/i.test(out) }
  }
  return { dur: 0, hasAudio: false }
}

export async function synthEdgeVoice(voiceName, text, outFile) {
  const tts = new MsEdgeTTS()
  await tts.setMetadata(voiceName, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3)
  const { audioStream } = tts.toStream(text)
  const chunks = []
  for await (const ch of audioStream) chunks.push(ch)
  fs.writeFileSync(outFile, Buffer.concat(chunks))
}
