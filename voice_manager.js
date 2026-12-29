import { FFMPEG_BIN, getYtDlpBin, getMediaInfo, synthEdgeVoice, ensureYtDlp } from './bins.js'
import { clearBannerCache } from './banner_cache.js'
import fs from 'fs'
import path from 'path'
import { execFile } from 'child_process'
import { promisify } from 'util'
import { normalizeMessageContent, downloadMediaMessage } from 'baileys'

const execFileAsync = promisify(execFile)

export const voiceAliases = ['setname', 'setimg', 'addvoice', 'voices', 'delvoice']

function voicesDir(num) {
  const d = path.join('./sessions', num, 'voices')
  fs.mkdirSync(d, { recursive: true })
  return d
}
function loadVoiceMap(num) {
  const f = path.join(voicesDir(num), 'index.json')
  try { if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, 'utf8')) } catch {}
  return {}
}
function saveVoiceMap(num, data) {
  fs.writeFileSync(path.join(voicesDir(num), 'index.json'), JSON.stringify(data, null, 2))
}

function pickNeuralVoice(text) {
  if (/[\u0D80-\u0DFF]/.test(text)) return 'si-LK-SameeraNeural'
  if (/[\u0B80-\u0BFF]/.test(text)) return 'ta-LK-KumarNeural'
  return 'en-US-BrianNeural'
}

export async function handlePendingConfigInput({ sock, m, jid, content, type, curSettings, saveUserSettings, number, logger }) {
  if (type === 'rename') {
    const newName = (content.conversation || content.extendedTextMessage?.text || '').trim().slice(0, 30)
    if (!newName) return false
    curSettings.botName = newName
    saveUserSettings(number, curSettings)
    await sock.sendMessage(jid, { text: `⚡ *CONFIG • UPDATED* ⚡\n\n🔑 *KEY:* BOT_NAME\n🏷️ *Value:* ${newName}` }, { quoted: m })
    return true
  }
  if (type === 'setimg') {
    if (!content.imageMessage) {
      await sock.sendMessage(jid, { text: '❌ Photo ekak ewanna!' }, { quoted: m })
      return false
    }
    const buf = await downloadMediaMessage({ key: m.key, message: content }, 'buffer', {}, { logger, reuploadRequest: sock.updateMediaMessage })
    fs.writeFileSync(path.join('./sessions', number, 'banner.jpg'), buf)
      clearBannerCache(number)
    clearBannerCache(number)
    await sock.sendMessage(jid, { text: `⚡ *CONFIG • UPDATED* ⚡\n\n🔑 *KEY:* BOT_IMAGE\n🏷️ *Value:* saved 🖼️` }, { quoted: m })
    return true
  }
  return false
}

export async function checkAutoVoice({ sock, m, jid, body, isGroup, isOwner, isSelfChat, curSettings, number }) {
  const mode = curSettings.autoVoice || 'off'
  if (mode === 'off' || (isOwner && !isSelfChat)) return false
  if (mode === 'inbox' && isGroup) return false
  if (mode === 'groups' && !isGroup) return false

  const vMap = loadVoiceMap(number)
  const low = body.toLowerCase().trim()
  const hitKey = Object.keys(vMap).find(k => low === k || new RegExp(`\\b${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(low))
  if (!hitKey) return false

  const filePath = path.join(voicesDir(number), vMap[hitKey])
  if (!fs.existsSync(filePath)) return false

  const isOgg = filePath.endsWith('.ogg')
  await sock.sendMessage(
    jid,
    { audio: fs.readFileSync(filePath), mimetype: isOgg ? 'audio/ogg; codecs=opus' : 'audio/mpeg', ptt: true },
    { quoted: m }
  )
  return true
}

export async function handleVoiceCommand(ctx) {
  const { sock, m, jid, content, cmd, args, fullArg, prefix, isOwner, curSettings, saveUserSettings, number, TMP_DIR, logger } = ctx
  if (!isOwner) return
  const reply = (text) => sock.sendMessage(jid, { text }, { quoted: m })
  const p = prefix
  const ts = Date.now()

  if (cmd === 'setname') {
    if (!fullArg) return reply(`Usage: *${p}setname Hunter Bot*`)
    curSettings.botName = fullArg.slice(0, 30)
    saveUserSettings(number, curSettings)
    return reply(`⚡ *CONFIG • UPDATED* ⚡\n\n🔑 *KEY:* BOT_NAME\n🏷️ *Value:* ${curSettings.botName}`)
  }

  if (cmd === 'setimg') {
    const ctxInfo = content?.extendedTextMessage?.contextInfo
    const target = ctxInfo?.quotedMessage
      ? { key: { remoteJid: jid, id: ctxInfo.stanzaId, participant: ctxInfo.participant }, message: normalizeMessageContent(ctxInfo.quotedMessage) }
      : { key: m.key, message: content }
    if (!target.message?.imageMessage) return reply(`🖼️ Photo ekakata reply karala *${p}setimg* gahanna.`)
    try {
      const buf = await downloadMediaMessage(target, 'buffer', {}, { logger, reuploadRequest: sock.updateMediaMessage })
      fs.writeFileSync(path.join('./sessions', number, 'banner.jpg'), buf)
      return reply(`⚡ *CONFIG • UPDATED* ⚡\n\n🔑 *KEY:* BOT_IMAGE\n🏷️ *Value:* saved 🖼️`)
    } catch (e) { return reply(`❌ Image save fail: ${e.message}`) }
  }

  if (cmd === 'voices') {
    const vMap = loadVoiceMap(number)
    const keys = Object.keys(vMap)
    return reply(keys.length ? `🎙️ *AUTO VOICE KEYWORDS:*\n` + keys.map(k => `• *${k}*`).join('\n') : `🎙️ Thama voices add karala naha.\nUdaharanayak: *${p}addvoice hi | හලෝ කොහොමද?*`)
  }

  if (cmd === 'delvoice') {
    const k = (args[0] || '').toLowerCase()
    const vMap = loadVoiceMap(number)
    if (!k || !vMap[k]) return reply(`❌ "${k}" kiyala voice ekak naha.`)
    try { fs.unlinkSync(path.join(voicesDir(number), vMap[k])) } catch {}
    delete vMap[k]; saveVoiceMap(number, vMap)
    return reply(`🗑️ Voice keyword *"${k}"* deleted!`)
  }

  if (cmd === 'addvoice') {
    const [rawKey, rawText] = fullArg.split('|').map(x => x.trim())
    const key = (rawKey || '').toLowerCase()
    if (!key) return reply(`🎙️ Usage:\n• Voice ekakata reply karala: *${p}addvoice hi*\n• Text ekakin hadanna: *${p}addvoice hi | හලෝ කොහොමද?*`)

    const fileName = `v_${ts}.ogg`
    const outOgg = path.join(voicesDir(number), fileName)
    const tmpIn = path.join(TMP_DIR, `vin_${ts}.mp3`)

    try {
      if (rawText) {
        await reply('🎙️ *Creating Human Auto-Voice...* ⏳')
        await synthEdgeVoice(pickNeuralVoice(rawText), rawText.slice(0, 400), tmpIn)
      } else {
        const ctxInfo = content?.extendedTextMessage?.contextInfo
        const qContent = ctxInfo?.quotedMessage ? normalizeMessageContent(ctxInfo.quotedMessage) : null
        if (!qContent?.audioMessage && !qContent?.videoMessage) return reply(`🎙️ Voice note ekakata reply karala *${p}addvoice ${key}* gahanna (ho *| text* danna).`)
        const buf = await downloadMediaMessage(
          { key: { remoteJid: jid, id: ctxInfo.stanzaId, participant: ctxInfo.participant }, message: qContent },
          'buffer', {}, { logger, reuploadRequest: sock.updateMediaMessage }
        )
        fs.writeFileSync(tmpIn, buf)
      }
      await execFileAsync(FFMPEG_BIN, ['-y', '-i', tmpIn, '-vn', '-c:a', 'libopus', '-b:a', '48k', outOgg], { timeout: 45000 })
      const vMap = loadVoiceMap(number)
      if (vMap[key]) try { fs.unlinkSync(path.join(voicesDir(number), vMap[key])) } catch {}
      vMap[key] = fileName
      saveVoiceMap(number, vMap)
      return reply(`✅ Auto-Voice *"${key}"* saved! 🎙️\n_(Configure > Auto Voice ON karanna!)_`)
    } catch (e) {
      return reply(`❌ Add voice fail: ${e.message}`)
    } finally {
      try { fs.unlinkSync(tmpIn) } catch {}
    }
  }
}
