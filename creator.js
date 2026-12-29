import { FFMPEG_BIN, getYtDlpBin, getMediaInfo, synthEdgeVoice, ensureYtDlp } from './bins.js'
import fs from 'fs'
import path from 'path'
import { execFile } from 'child_process'
import { promisify } from 'util'
import ytSearch from 'yt-search'
import { normalizeMessageContent, downloadMediaMessage } from 'baileys'

const execFileAsync = promisify(execFile)
const searchYT = ytSearch.default || ytSearch
const activeRiddles = new Map()

export const creatorAliases = [
  'lyrics', 'dl', 'fb', 'ig', 'ytthumb', 'reverb', 'robot',
  'pixel', 'mirror', 'invert', 'walink', 'ship', 'riddle', 'rans', 'fact'
]

const riddles = [
  { q: 'Mata katak naha, eth katha karanawa. Mata kanak naha, eth ahanawa. Mama kawda?', a: 'echo', hint: 'Saddaya apahu ena deyak (E...)' },
  { q: 'Oya mage nama kiyapu gaman mama kadenawa. Mama mokakda?', a: 'silence', hint: 'Nihandathawaya (S...)' },
  { q: 'Mata kakul 4k thiyenawa, eth awidinna baha. Mama mokakda?', a: 'table', hint: 'Mesaya / Putuwa (T...)' },
  { q: 'Mama wadi wenna wadi wenna oyata pena gana adu wenawa. Mama mokakda?', a: 'darkness', hint: 'Andura (D...)' },
  { q: 'What has keys that open no locks?', a: 'piano', hint: 'Musical instrument (P...)' }
]

const facts = [
  '🍯 Honey never spoils! Archaeologists found 3,000-year-old honey in Egyptian tombs that is still edible.',
  '🐙 Octopuses have 3 hearts and blue blood!',
  '⚡ A single bolt of lightning is 5 times hotter than the surface of the Sun!',
  '🍌 Bananas are technically berries, while strawberries are not!',
  '🦈 Sharks existed before trees and dinosaurs on Earth!'
]

function getTargetMsg(content, m, jid) {
  const ctx = content?.extendedTextMessage?.contextInfo
  if (ctx?.quotedMessage) {
    return {
      key: { remoteJid: jid, id: ctx.stanzaId, participant: ctx.participant || undefined },
      message: normalizeMessageContent(ctx.quotedMessage)
    }
  }
  return { key: m.key, message: content }
}

export async function handleCreatorCommand(ctx) {
  const { sock, m, jid, content, cmd, args, fullArg, prefix, TMP_DIR, logger } = ctx
  const reply = (text, extra = {}) => sock.sendMessage(jid, { text, ...extra }, { quoted: m })
  const p = prefix
  const ts = Date.now()

  if (cmd === 'lyrics') {
    if (!fullArg) return reply(`🎶 Usage: *${p}lyrics shape of you*`)
    try {
      const res = await fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(fullArg)}`)
      const list = await res.json()
      const hit = list?.find(x => x.plainLyrics) || list?.[0]
      if (!hit?.plainLyrics) return reply('❌ Lyrics hambune naha.')
      return reply(`🎶 *${hit.trackName} - ${hit.artistName}*\n\n${hit.plainLyrics.slice(0, 3500)}`)
    } catch { return reply('❌ Lyrics ganna bari una.') }
  }

  if (cmd === 'dl' || cmd === 'fb' || cmd === 'ig') {
    if (!fullArg || !/^https?:\/\//i.test(fullArg)) return reply(`📥 Usage: *${p}${cmd} <Public Video Link>*`)
    const outFile = path.join(TMP_DIR, `dl_${ts}.mp4`)
    try {
      await reply('📥 *Downloading Video...* ⏳')
      await execFileAsync(getYtDlpBin(), [
        '--no-playlist', '--force-ipv4', '-f', 'best[ext=mp4]/best', '--merge-output-format', 'mp4', '-o', outFile, fullArg
      ], { timeout: 120000 })
      if (!fs.existsSync(outFile)) throw new Error('Video ganna bari una (Private wenna athi).')
      if (fs.statSync(outFile).size > 55 * 1024 * 1024) throw new Error('File > 55MB.')
      return await sock.sendMessage(jid, { video: fs.readFileSync(outFile), caption: '📥 *Crash Delta Downloader*' }, { quoted: m })
    } catch (e) { return reply(`❌ Download fail: ${e.message}`) }
    finally { try { fs.unlinkSync(outFile) } catch {} }
  }

  if (cmd === 'ytthumb') {
    if (!fullArg) return reply(`🖼️ Usage: *${p}ytthumb lelena*`)
    try {
      const res = await searchYT(fullArg)
      const v = res?.videos?.[0]
      if (!v?.thumbnail) return reply('❌ Thumbnail hambune naha.')
      return sock.sendMessage(jid, { image: { url: v.thumbnail }, caption: `🖼️ *${v.title}*\n🔗 ${v.url}` }, { quoted: m })
    } catch { return reply('❌ Thumbnail error.') }
  }

  if (cmd === 'reverb' || cmd === 'robot') {
    const tMsg = getTargetMsg(content, m, jid)
    if (!tMsg.message?.audioMessage && !tMsg.message?.videoMessage) return reply(`🔊 Audio/Voice ekakata reply karala *${p}${cmd}* gahanna.`)
    const inFile = path.join(TMP_DIR, `cr_in_${ts}.mp4`)
    const outFile = path.join(TMP_DIR, `cr_out_${ts}.mp3`)
    const af = cmd === 'reverb'
      ? 'aecho=0.8:0.9:500|1000:0.4|0.25'
      : 'asetrate=44100*0.8,aresample=44100,aecho=0.8:0.88:40:0.4'
    try {
      const buf = await downloadMediaMessage(tMsg, 'buffer', {}, { logger, reuploadRequest: sock.updateMediaMessage })
      fs.writeFileSync(inFile, buf)
      await execFileAsync(FFMPEG_BIN, ['-y', '-i', inFile, '-vn', '-af', af, '-b:a', '128k', outFile], { timeout: 60000 })
      return await sock.sendMessage(jid, { audio: fs.readFileSync(outFile), mimetype: 'audio/mpeg', ptt: cmd === 'robot' }, { quoted: m })
    } catch (e) { return reply(`❌ Audio fail: ${e.message}`) }
    finally { try { fs.unlinkSync(inFile) } catch {} try { fs.unlinkSync(outFile) } catch {} }
  }

  if (cmd === 'pixel' || cmd === 'mirror' || cmd === 'invert') {
    const tMsg = getTargetMsg(content, m, jid)
    if (!tMsg.message?.imageMessage) return reply(`🖼️ Photo ekakata reply karala *${p}${cmd}* gahanna.`)
    const inFile = path.join(TMP_DIR, `px_in_${ts}.jpg`)
    const outFile = path.join(TMP_DIR, `px_out_${ts}.jpg`)
    const vf = cmd === 'pixel'
      ? 'scale=iw*0.06:-1,scale=iw*16:-1:flags=neighbor'
      : cmd === 'mirror' ? 'hflip' : 'negate'
    try {
      const buf = await downloadMediaMessage(tMsg, 'buffer', {}, { logger, reuploadRequest: sock.updateMediaMessage })
      fs.writeFileSync(inFile, buf)
      await execFileAsync(FFMPEG_BIN, ['-y', '-i', inFile, '-vf', vf, outFile], { timeout: 30000 })
      return await sock.sendMessage(jid, { image: fs.readFileSync(outFile), caption: `✨ *Crash Delta ${cmd.toUpperCase()}*` }, { quoted: m })
    } catch (e) { return reply(`❌ Photo fail: ${e.message}`) }
    finally { try { fs.unlinkSync(inFile) } catch {} try { fs.unlinkSync(outFile) } catch {} }
  }

  if (cmd === 'walink') {
    const num = (args[0] || '').replace(/[^0-9]/g, '')
    if (num.length < 9) return reply(`💬 Usage: *${p}walink 94771234567 Hi bro*`)
    const msg = args.slice(1).join(' ').trim()
    const link = `https://wa.me/${num}${msg ? `?text=${encodeURIComponent(msg)}` : ''}`
    return reply(`🔗 *Direct WhatsApp Link:*\n${link}`)
  }

  if (cmd === 'ship') {
    const ctxInfo = content?.extendedTextMessage?.contextInfo
    const ments = ctxInfo?.mentionedJid || []
    let label = fullArg
    if (ments.length >= 2) label = `@${ments[0].split('@')[0]} ❤️ @${ments[1].split('@')[0]}`
    if (!label) return reply(`💘 Usage: *${p}ship Name1 & Name2* (ho dennekwa mention karanna)`)
    const pct = Math.floor(Math.random() * 101)
    const msg = pct > 75 ? '🔥 Made for each other!' : pct > 45 ? '✨ Cute match!' : '😅 Just good friends!'
    return reply(`💘 *SHIP METER*\n${label}\n\n❤️ *Score:* *${pct}%* — ${msg}`, { mentions: ments })
  }

  if (cmd === 'riddle') {
    const r = riddles[Math.floor(Math.random() * riddles.length)]
    activeRiddles.set(jid, r)
    return reply(`🧩 *RIDDLE TIME!*\n\n${r.q}\n\n👉 Uththare denna: *${p}rans <word>* (Udauwakata: *${p}rans hint*)`)
  }

  if (cmd === 'rans') {
    const r = activeRiddles.get(jid)
    if (!r) return reply(`❌ Danata riddle ekak naha. *${p}riddle* gahanna!`)
    if (!fullArg) return reply(`Usage: *${p}rans your_answer*`)
    if (fullArg.toLowerCase() === 'hint') return reply(`💡 *Hint:* ${r.hint}`)
    if (fullArg.toLowerCase().includes(r.a)) {
      activeRiddles.delete(jid)
      return reply(`🎉 *HARIYATAMA HARI!* Uththare: *${r.a.toUpperCase()}* 👏🔥`)
    }
    return reply('❌ Waradi! Nawatha try karanna.')
  }

  if (cmd === 'fact') {
    return reply(`🧠 *Did You Know?*\n\n${facts[Math.floor(Math.random() * facts.length)]}`)
  }
}
