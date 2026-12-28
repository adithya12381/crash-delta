import fs from 'fs'
import path from 'path'
import { execFile } from 'child_process'
import { promisify } from 'util'
import { normalizeMessageContent, downloadMediaMessage } from 'baileys'

const execFileAsync = promisify(execFile)

export const adAliases = ['ad', 'advoice', 'adf', 'admusic', 'admusicf', 'voice']

function pickVoice(text, isFemale) {
  if (/[\u0D80-\u0DFF]/.test(text)) {
    return isFemale ? 'si-LK-ThiliniNeural' : 'si-LK-SameeraNeural'
  }
  if (/[\u0B80-\u0BFF]/.test(text)) {
    return isFemale ? 'ta-LK-SaranyaNeural' : 'ta-LK-KumarNeural'
  }
  return isFemale ? 'en-US-AvaNeural' : 'en-US-BrianNeural'
}

export async function handleAdCommand(ctx) {
  const { sock, m, jid, content, cmd, fullArg, prefix, TMP_DIR, logger } = ctx
  const reply = (text) => sock.sendMessage(jid, { text }, { quoted: m })
  const p = prefix
  const ts = Date.now()

  if (!fullArg) {
    return reply(
      `🎙️ *AD VOICE STUDIO*\n\n` +
      `• *${p}ad <text>* - Male Studio Ad Voice\n` +
      `• *${p}adf <text>* - Female Studio Ad Voice\n` +
      `• *${p}admusic <text>* - Beat ekakata reply karala full Radio Ad hadanna\n` +
      `• *${p}voice <text>* - Natural narration voice\n\n` +
      `💡 _Sinhala voice ona nam Sinhala akuren type karanna!_`
    )
  }

  const text = fullArg.slice(0, 1000)
  const isFemale = cmd === 'adf' || cmd === 'admusicf'
  const isMusicMix = cmd === 'admusic' || cmd === 'admusicf'
  const voiceName = pickVoice(text, isFemale)
  const rate = cmd === 'voice' ? '+0%' : '+4%'

  const rawVox = path.join(TMP_DIR, `advox_${ts}.mp3`)
  const bgFile = path.join(TMP_DIR, `adbg_${ts}.mp3`)
  const finalOut = path.join(TMP_DIR, `adout_${ts}.mp3`)

  try {
    let bgTarget = null
    if (isMusicMix) {
      const ctxInfo = content?.extendedTextMessage?.contextInfo
      const qContent = ctxInfo?.quotedMessage ? normalizeMessageContent(ctxInfo.quotedMessage) : null
      if (!qContent?.audioMessage && !qContent?.videoMessage) {
        return reply(`🎶 Background music/audio ekakata reply karala *${p}${cmd} <text>* gahanna.`)
      }
      bgTarget = {
        key: { remoteJid: jid, id: ctxInfo.stanzaId, participant: ctxInfo.participant || undefined },
        message: qContent
      }
    }

    await reply(`🎙️ *Generating Human Ad Voice...* ⏳\n🗣️ Voice: _${voiceName}_`)

    await execFileAsync('python', [
      '-m', 'edge_tts',
      '--voice', voiceName,
      '--rate', rate,
      '--text', text,
      '--write-media', rawVox
    ], { timeout: 60000 })

    if (!fs.existsSync(rawVox)) throw new Error('Voice generate karanna bari una.')

    const broadcastEq = 'highpass=f=85,acompressor=threshold=-18dB:ratio=3:attack=5:release=50,equalizer=f=120:width_type=h:width=100:g=3,equalizer=f=4500:width_type=h:width=1000:g=2.5'

    if (isMusicMix && bgTarget) {
      const bgBuf = await downloadMediaMessage(bgBufMsg(bgTarget), 'buffer', {}, { logger, reuploadRequest: sock.updateMediaMessage })
      fs.writeFileSync(bgFile, bgBuf)
      await execFileAsync('ffmpeg', [
        '-y', '-i', rawVox, '-i', bgFile,
        '-filter_complex',
        `[0:a]${broadcastEq},adelay=500|500,aresample=44100,aformat=channel_layouts=stereo,volume=1.45[v];[1:a]aresample=44100,aformat=channel_layouts=stereo,volume=0.22[b];[v][b]amix=inputs=2:duration=first:dropout_transition=2`,
        '-b:a', '192k', finalOut
      ], { timeout: 90000 })
    } else if (cmd === 'voice') {
      fs.copyFileSync(rawVox, finalOut)
    } else {
      await execFileAsync('ffmpeg', [
        '-y', '-i', rawVox, '-af', `${broadcastEq},volume=1.25`, '-b:a', '192k', finalOut
      ], { timeout: 45000 })
    }

    return await sock.sendMessage(
      jid,
      {
        audio: fs.readFileSync(finalOut),
        mimetype: 'audio/mpeg',
        fileName: `CrashDelta_Ad_${ts}.mp3`
      },
      { quoted: m }
    )
  } catch (e) {
    return reply(`❌ Voice fail: ${e.message}`)
  } finally {
    try { fs.unlinkSync(rawVox) } catch {}
    try { fs.unlinkSync(bgFile) } catch {}
    try { fs.unlinkSync(finalOut) } catch {}
  }
}

function bgBufMsg(x) { return x }
