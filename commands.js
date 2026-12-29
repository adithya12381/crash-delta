import { FFMPEG_BIN, getYtDlpBin, getMediaInfo, synthEdgeVoice, ensureYtDlp } from './bins.js'
import { otherAliases, handleOtherCommand } from './other.js'
import { voiceAliases, handleVoiceCommand } from './voice_manager.js'
import { sendSettingsPanel } from './config_panel.js'
import { proAliases, handleProCommand } from './pro_tools.js'
import { adAliases, handleAdCommand } from './advoice.js'
import { ultraAliases, handleUltraCommand } from './ultra.js'
import { creatorAliases, handleCreatorCommand } from './creator.js'
import { gmAliases, handleGMCommand } from './games_media.js'
import { specialAliases, handleSpecialCommand } from './special.js'
import { extraAliases, handleExtraCommand } from './extra.js'
import { menuAliases, handleMenuCommand } from './menu.js'
import fs from 'fs'
import path from 'path'
import { execFile } from 'child_process'
import { promisify } from 'util'
import ytSearch from 'yt-search'
import { normalizeMessageContent, downloadMediaMessage } from 'baileys'

const execFileAsync = promisify(execFile)
const searchYT = ytSearch.default || ytSearch

const jokes = [
  'Why do programmers prefer dark mode? Because light attracts bugs! 🐛',
  'I told my computer I needed a break, and now it won’t stop sending me Kit-Kat ads. 🍫',
  'Why was the JavaScript developer sad? Because he didn’t Node how to Express himself! 😂',
  '404: Joke not found... Just kidding! Have a great day! 😄'
]

const quotes = [
  '“Small steps every day lead to big results.” 🚀',
  '“Don’t stop when you’re tired. Stop when you’re done.” 🔥',
  '“Every expert was once a beginner.” 🌟',
  '“Dream big, start small, act now.” ⚡'
]

const eightBall = [
  '🎱 Yes, definitely!', '🎱 Without a doubt!', '🎱 Ask again later...',
  '🎱 Cannot predict now.', '🎱 Don’t count on it.', '🎱 My sources say no.'
]

function fmtTime(ms) {
  const s = Math.floor(ms / 1000)
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600)
  const m = Math.floor((s % 3600) / 60), sec = s % 60
  return `${d > 0 ? d + 'd ' : ''}${h}h ${m}m ${sec}s`
}

function getQuoted(content, m, jid) {
  const ctx = content?.extendedTextMessage?.contextInfo
  if (!ctx?.quotedMessage) return null
  return {
    ctx,
    msg: {
      key: { remoteJid: jid, id: ctx.stanzaId, participant: ctx.participant || undefined },
      message: normalizeMessageContent(ctx.quotedMessage)
    }
  }
}

async function isAdminOrOwner(sock, jid, m, isOwner) {
  if (isOwner) return true
  const meta = await sock.groupMetadata(jid)
  const sender = m.key.participant || jid
  return Boolean(meta.participants.find(p => p.id === sender)?.admin)
}

export async function handleCommand(ctx) {
  const {
    sock, m, jid, content, cmd, args, fullArg, prefix,
    isOwner, isGroup, curSettings, saveUserSettings,
    number, botState, activeBots, TMP_DIR, logger
  } = ctx

  const reply = (text) => sock.sendMessage(jid, { text }, { quoted: m })
  const p = prefix

  if (menuAliases.includes(cmd)) {
    return handleMenuCommand(ctx)
  }

  if (extraAliases.includes(cmd)) return handleExtraCommand(ctx)

  if (specialAliases.includes(cmd)) return handleSpecialCommand(ctx)

  if (gmAliases.includes(cmd)) return handleGMCommand(ctx)

  if (creatorAliases.includes(cmd)) return handleCreatorCommand(ctx)

  if (ultraAliases.includes(cmd)) return handleUltraCommand(ctx)

  if (adAliases.includes(cmd)) return handleAdCommand(ctx)

  if (proAliases.includes(cmd)) return handleProCommand(ctx)

  if (voiceAliases.includes(cmd)) return handleVoiceCommand(ctx)

  if (otherAliases.includes(cmd)) return handleOtherCommand(ctx)

  // --- SYSTEM ---
  if (cmd === 'ping') {
    const t0 = Date.now()
    await sock.presenceSubscribe(jid).catch(() => {})
    return reply(`⚡ *${curSettings.botName}* Turbo Online!\n🚀 Ping: *${Math.max(1, Date.now() - t0)} ms*`)
  }
  if (cmd === 'alive') {
    const ram = (process.memoryUsage().rss / 1024 / 1024).toFixed(1)
    return reply(`🤖 *${curSettings.botName} ALIVE!*\n⏱️ Uptime: ${fmtTime(Date.now() - botState.startTime)}\n💾 RAM: ${ram} MB\n🌐 Active Bots: ${activeBots.size}`)
  }
  if (cmd === 'uptime') return reply(`⏱️ *Uptime:* ${fmtTime(Date.now() - botState.startTime)}`)
  if (cmd === 'time') return reply(`🕒 *Sri Lanka Time:* ${new Date().toLocaleTimeString('en-US', { timeZone: 'Asia/Colombo' })}`)
  if (cmd === 'date') return reply(`📅 *Date:* ${new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Colombo' })}`)
  if (cmd === 'id') return reply(`🆔 *Chat ID:* \`${jid}\`\n👤 *Your ID:* \`${m.key.participant || jid}\``)
  if (cmd === 'botname') return reply(`🤖 *Bot Name:* ${curSettings.botName}`)
  if (cmd === 'owner') return reply(`👑 *Bot Owner:* +${number}`)

  // --- TEXT ---
  if (cmd === 'echo') return reply(fullArg || `Usage: ${p}echo hello`)
  if (cmd === 'reverse') return reply(fullArg ? [...fullArg].reverse().join('') : `Usage: ${p}reverse hello`)
  if (cmd === 'upper') return reply(fullArg ? fullArg.toUpperCase() : `Usage: ${p}upper hello`)
  if (cmd === 'lower') return reply(fullArg ? fullArg.toLowerCase() : `Usage: ${p}lower HELLO`)
  if (cmd === 'count') {
    if (!fullArg) return reply(`Usage: ${p}count your text`)
    const words = fullArg.trim().split(/\s+/).length
    return reply(`📊 *Characters:* ${fullArg.length}\n📝 *Words:* ${words}`)
  }
  if (cmd === 'mock') return reply(fullArg ? [...fullArg].map((c, i) => i % 2 ? c.toUpperCase() : c.toLowerCase()).join('') : `Usage: ${p}mock hello`)
  if (cmd === 'space') return reply(fullArg ? [...fullArg].join(' ') : `Usage: ${p}space hello`)
  if (cmd === 'repeat') {
    const n = Math.min(20, Math.max(1, parseInt(args[0]) || 0))
    const txt = args.slice(1).join(' ')
    if (!n || !txt) return reply(`Usage: ${p}repeat 3 hello`)
    return reply(Array(n).fill(txt).join('\n'))
  }
  if (cmd === 'vowels') {
    if (!fullArg) return reply(`Usage: ${p}vowels crash delta`)
    const mV = fullArg.match(/[aeiou]/gi)
    return reply(`🔤 *Vowels count:* ${mV ? mV.length : 0}`)
  }
  if (cmd === 'palindrome') {
    if (!fullArg) return reply(`Usage: ${p}palindrome madam`)
    const clean = fullArg.toLowerCase().replace(/[^a-z0-9]/g, '')
    return reply(clean && clean === [...clean].reverse().join('') ? `✅ "${fullArg}" is a Palindrome!` : `❌ "${fullArg}" is NOT a Palindrome.`)
  }
  if (cmd === 'binary') return reply(fullArg ? [...Buffer.from(fullArg)].map(b => b.toString(2).padStart(8, '0')).join(' ') : `Usage: ${p}binary hi`)
  if (cmd === 'unbinary') {
    try {
      const bytes = fullArg.trim().split(/\s+/).map(b => parseInt(b, 2))
      return reply(Buffer.from(bytes).toString('utf8') || 'Invalid binary')
    } catch { return reply('❌ Invalid binary.') }
  }
  if (cmd === 'base64') return reply(fullArg ? Buffer.from(fullArg).toString('base64') : `Usage: ${p}base64 hi`)
  if (cmd === 'unbase64') return reply(fullArg ? Buffer.from(fullArg, 'base64').toString('utf8') : `Usage: ${p}unbase64 aGk=`)
  if (cmd === 'pass') {
    const len = Math.min(32, Math.max(6, parseInt(args[0]) || 12))
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%'
    let out = ''
    for (let i = 0; i < len; i++) out += chars[Math.floor(Math.random() * chars.length)]
    return reply(`🔐 *Password:* \`${out}\``)
  }

  // --- MATH & CONVERTERS ---
  if (cmd === 'calc') {
    if (!fullArg || /[^0-9+\-*/().%\s]/.test(fullArg)) return reply(`Usage: ${p}calc 25 * 4`)
    try {
      const res = Function(`"use strict"; return (${fullArg})`)()
      return Number.isFinite(res) ? reply(`🧮 \`${fullArg}\` = *${res}*`) : reply('❌ Invalid math.')
    } catch { return reply('❌ Invalid math.') }
  }
  if (cmd === 'square') { const n = Number(args[0]); return Number.isFinite(n) ? reply(`✖️ ${n}² = *${n * n}*`) : reply(`Usage: ${p}square 5`) }
  if (cmd === 'cube') { const n = Number(args[0]); return Number.isFinite(n) ? reply(`🧊 ${n}³ = *${n * n * n}*`) : reply(`Usage: ${p}cube 3`) }
  if (cmd === 'sqrt') { const n = Number(args[0]); return n >= 0 ? reply(`√${n} = *${Math.sqrt(n).toFixed(4)}*`) : reply(`Usage: ${p}sqrt 16`) }
  if (cmd === 'table') {
    const n = parseInt(args[0])
    if (!Number.isFinite(n)) return reply(`Usage: ${p}table 5`)
    let t = `📊 *Table of ${n}*\n`
    for (let i = 1; i <= 12; i++) t += `${n} × ${i} = ${n * i}\n`
    return reply(t)
  }
  if (cmd === 'percent') {
    const pct = Number(args[0]), tot = Number(args[1])
    if (!Number.isFinite(pct) || !Number.isFinite(tot)) return reply(`Usage: ${p}percent 20 500`)
    return reply(`💯 *${pct}% of ${tot}* = *${((pct / 100) * tot).toFixed(2)}*`)
  }
  if (cmd === 'bmi') {
    const w = Number(args[0]); let h = Number(args[1])
    if (!w || !h) return reply(`Usage: ${p}bmi <kg> <cm> (Uda: ${p}bmi 65 170)`)
    if (h > 3) h = h / 100
    const bmi = w / (h * h)
    const st = bmi < 18.5 ? 'Underweight' : bmi < 25 ? 'Normal ✅' : bmi < 30 ? 'Overweight' : 'Obese'
    return reply(`⚖️ *BMI:* ${bmi.toFixed(1)} (${st})`)
  }
  if (cmd === 'random') {
    const a = parseInt(args[0]) || 1, b = parseInt(args[1]) || (args[0] ? 1 : 100)
    const min = Math.min(a, b), max = Math.max(a, b)
    return reply(`🎯 *Random (${min}-${max}):* ${Math.floor(Math.random() * (max - min + 1)) + min}`)
  }
  if (cmd === 'age') {
    if (!args[0]) return reply(`Usage: ${p}age 2004-05-10`)
    const dob = new Date(args[0].length === 4 ? `${args[0]}-01-01` : args[0])
    if (isNaN(dob)) return reply('❌ Format: YYYY-MM-DD')
    let age = new Date().getFullYear() - dob.getFullYear()
    const mDiff = new Date().getMonth() - dob.getMonth()
    if (mDiff < 0 || (mDiff === 0 && new Date().getDate() < dob.getDate())) age--
    return reply(`🎂 *Age:* ${age} years`)
  }
  if (cmd === 'km2mi') { const n = Number(args[0]); return Number.isFinite(n) ? reply(`🛣️ ${n} km = *${(n * 0.621371).toFixed(2)} miles*`) : reply(`Usage: ${p}km2mi 10`) }
  if (cmd === 'mi2km') { const n = Number(args[0]); return Number.isFinite(n) ? reply(`🛣️ ${n} miles = *${(n * 1.60934).toFixed(2)} km*`) : reply(`Usage: ${p}mi2km 10`) }
  if (cmd === 'c2f') { const n = Number(args[0]); return Number.isFinite(n) ? reply(`🌡️ ${n}°C = *${((n * 9) / 5 + 32).toFixed(1)}°F*`) : reply(`Usage: ${p}c2f 30`) }
  if (cmd === 'f2c') { const n = Number(args[0]); return Number.isFinite(n) ? reply(`🌡️ ${n}°F = *${(((n - 32) * 5) / 9).toFixed(1)}°C*`) : reply(`Usage: ${p}f2c 98`) }
  if (cmd === 'even') { const n = parseInt(args[0]); return Number.isFinite(n) ? reply(n % 2 === 0 ? `✅ ${n} is *EVEN*` : `🔢 ${n} is *ODD*`) : reply(`Usage: ${p}even 8`) }
  if (cmd === 'prime') {
    const n = parseInt(args[0])
    if (!Number.isFinite(n)) return reply(`Usage: ${p}prime 17`)
    let ok = n > 1
    for (let i = 2; i * i <= n; i++) if (n % i === 0) { ok = false; break }
    return reply(ok ? `✅ ${n} is a *PRIME* number` : `❌ ${n} is NOT prime`)
  }
  if (cmd === 'leap') {
    const y = parseInt(args[0])
    if (!Number.isFinite(y)) return reply(`Usage: ${p}leap 2024`)
    const isL = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0
    return reply(isL ? `✅ ${y} is a *LEAP YEAR*` : `❌ ${y} is NOT a leap year`)
  }

  // --- FUN ---
  if (cmd === 'dice') return reply(`🎲 You rolled: *${Math.floor(Math.random() * 6) + 1}*`)
  if (cmd === 'coin') return reply(`🪙 Result: *${Math.random() < 0.5 ? 'HEADS' : 'TAILS'}*`)
  if (cmd === 'choose') {
    const items = fullArg.includes(',') ? fullArg.split(',').map(s => s.trim()).filter(Boolean) : args
    if (items.length < 2) return reply(`Usage: ${p}choose pizza, kottu, burger`)
    return reply(`🎯 I choose: *${items[Math.floor(Math.random() * items.length)]}*`)
  }
  if (cmd === '8ball') return reply(fullArg ? eightBall[Math.floor(Math.random() * eightBall.length)] : `Usage: ${p}8ball Will I pass?`)
  if (cmd === 'rate') return reply(`⭐ I rate *${fullArg || 'this'}* **${Math.floor(Math.random() * 101)}/100**!`)
  if (cmd === 'love') {
    if (!fullArg) return reply(`Usage: ${p}love Name1 & Name2`)
    return reply(`💘 *Love Meter:* ${fullArg}\n❤️ Score: *${Math.floor(Math.random() * 101)}%*`)
  }
  if (cmd === 'joke') return reply(`😂 ${jokes[Math.floor(Math.random() * jokes.length)]}`)
  if (cmd === 'quote') return reply(`✨ ${quotes[Math.floor(Math.random() * quotes.length)]}`)
  if (cmd === 'greet') {
    const hr = Number(new Date().toLocaleString('en-US', { timeZone: 'Asia/Colombo', hour: 'numeric', hour12: false }))
    const g = hr < 12 ? '☀️ Good Morning!' : hr < 17 ? '🌤️ Good Afternoon!' : hr < 21 ? '🌆 Good Evening!' : '🌙 Good Night!'
    return reply(`${g} Suba dawasak! ✨`)
  }

  // --- MEDIA & YOUTUBE ---
  if (cmd === 'dp') {
    const ctxInfo = content?.extendedTextMessage?.contextInfo
    const target = ctxInfo?.mentionedJid?.[0] || ctxInfo?.participant || (isGroup ? (m.key.participant || jid) : jid)
    try {
      const url = await sock.profilePictureUrl(target, 'image')
      return sock.sendMessage(jid, { image: { url }, caption: `🖼️ *Profile Picture*` }, { quoted: m })
    } catch { return reply('❌ Profile picture eka ganna bari una (Private wenna athi).') }
  }
  if (cmd === 'gpdp') {
    if (!isGroup) return reply('❌ Group ekaka witharai wada karanne.')
    try {
      const url = await sock.profilePictureUrl(jid, 'image')
      return sock.sendMessage(jid, { image: { url }, caption: `🖼️ *Group DP*` }, { quoted: m })
    } catch { return reply('❌ Group DP ekak naha.') }
  }
  if (cmd === 'sticker' || cmd === 's') {
    const q = getQuoted(content, m, jid)
    const targetMsg = q ? q.msg : { key: m.key, message: content }
    const mc = targetMsg.message
    if (!mc?.imageMessage && !mc?.videoMessage) return reply(`🎨 Photo/video ekakata reply karala *${p}sticker* gahanna.`)
    const inExt = mc.videoMessage ? 'mp4' : 'jpg'
    const inFile = path.join(TMP_DIR, `stk_${Date.now()}.${inExt}`)
    const outFile = path.join(TMP_DIR, `stk_${Date.now()}.webp`)
    try {
      const buf = await downloadMediaMessage(targetMsg, 'buffer', {}, { logger, reuploadRequest: sock.updateMediaMessage })
      fs.writeFileSync(inFile, buf)
      const vf = mc.videoMessage
        ? 'fps=12,scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000'
        : 'scale=512:512:force_original_aspect_ratio=decrease,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=0x00000000'
      const argsF = ['-y', '-i', inFile]
      if (mc.videoMessage) argsF.push('-t', '8')
      argsF.push('-vf', vf, '-vcodec', 'libwebp', '-loop', '0', '-an', '-vsync', '0', outFile)
      await execFileAsync(FFMPEG_BIN, argsF, { timeout: 45000 })
      return await sock.sendMessage(jid, { sticker: fs.readFileSync(outFile) }, { quoted: m })
    } catch (e) {
      return reply(`❌ Sticker hadanna bari una: ${e.message}`)
    } finally {
      try { fs.unlinkSync(inFile) } catch {}
      try { fs.unlinkSync(outFile) } catch {}
    }
  }
  if (cmd === 'toimg') {
    const q = getQuoted(content, m, jid)
    if (!q?.msg.message?.stickerMessage) return reply(`🖼️ Sticker ekakata reply karala *${p}toimg* gahanna.`)
    const inFile = path.join(TMP_DIR, `toimg_${Date.now()}.webp`)
    const outFile = path.join(TMP_DIR, `toimg_${Date.now()}.png`)
    try {
      const buf = await downloadMediaMessage(q.msg, 'buffer', {}, { logger, reuploadRequest: sock.updateMediaMessage })
      fs.writeFileSync(inFile, buf)
      await execFileAsync(FFMPEG_BIN, ['-y', '-i', inFile, outFile], { timeout: 30000 })
      return await sock.sendMessage(jid, { image: fs.readFileSync(outFile), caption: `🖼️ *${curSettings.botName}*` }, { quoted: m })
    } catch {
      return reply('❌ Animated stickers image karanna baha (Static stickers witharai).')
    } finally {
      try { fs.unlinkSync(inFile) } catch {}
      try { fs.unlinkSync(outFile) } catch {}
    }
  }
  if (cmd === 'tomp3') {
    const q = getQuoted(content, m, jid)
    const mc = q?.msg.message
    if (!mc?.videoMessage && !mc?.audioMessage) return reply(`🎵 Video/voice ekakata reply karala *${p}tomp3* gahanna.`)
    const inFile = path.join(TMP_DIR, `mp3in_${Date.now()}.mp4`)
    const outFile = path.join(TMP_DIR, `mp3out_${Date.now()}.mp3`)
    try {
      const buf = await downloadMediaMessage(q.msg, 'buffer', {}, { logger, reuploadRequest: sock.updateMediaMessage })
      fs.writeFileSync(inFile, buf)
      await execFileAsync(FFMPEG_BIN, ['-y', '-i', inFile, '-vn', '-ar', '44100', '-ac', '2', '-b:a', '128k', outFile], { timeout: 60000 })
      return await sock.sendMessage(jid, { audio: fs.readFileSync(outFile), mimetype: 'audio/mpeg' }, { quoted: m })
    } catch (e) {
      return reply(`❌ MP3 convert fail: ${e.message}`)
    } finally {
      try { fs.unlinkSync(inFile) } catch {}
      try { fs.unlinkSync(outFile) } catch {}
    }
  }
  if (cmd === 'song' || cmd === 'songdoc' || cmd === 'video') {
    if (!fullArg) return reply(`🎵 Usage: *${p}${cmd} Ahimi Mathaka*`)
    const isVid = cmd === 'video'
    const isDoc = cmd === 'songdoc'
    const base = `yt_${Date.now()}`
    const outTpl = path.join(TMP_DIR, `${base}.%(ext)s`)
    try {
      const tStart = Date.now()
      const ytIdMatch = fullArg.match(/(?:v=|youtu\.be\/|shorts\/)([A-Za-z0-9_-]{11})/)
      let info = null
      if (ytIdMatch) {
        try {
          const v = await searchYT({ videoId: ytIdMatch[1] })
          if (v?.title) info = { url: fullArg, title: v.title, dur: v.timestamp || '-', channel: v.author?.name || 'YouTube', views: v.views ? Number(v.views).toLocaleString() : '-', thumb: v.thumbnail || v.image, sec: v.seconds || 0 }
        } catch {}
        if (!info) info = { url: fullArg, title: 'YouTube Media', dur: '-', channel: 'YouTube', views: '-', thumb: '', sec: 0 }
      } else {
        const res = await searchYT(fullArg)
        const v = res?.videos?.[0]
        if (!v) return reply('❌ Song/Video eka hambune naha.')
        if (v.seconds > (isVid ? 600 : 900)) return reply(`❌ Godak digai (${v.timestamp}).`)
        info = {
          url: v.url, title: v.title, dur: v.timestamp || '-',
          channel: v.author?.name || 'YouTube',
          views: v.views ? Number(v.views).toLocaleString() : '-',
          thumb: v.thumbnail || v.image, sec: v.seconds || 0
        }
      }

      const fastDl = async () => {
        const fmt = isVid
          ? 'best[height<=480][ext=mp4]/18/best[ext=mp4]'
          : '139/bestaudio[ext=m4a][abr<=96]/bestaudio[ext=m4a]/bestaudio'
        if (!isDoc) {
          try {
            return await execFileAsync(getYtDlpBin(), [
              '--no-playlist', '--force-ipv4', '--no-warnings', '--no-check-certificates',
              '--concurrent-fragments', '4',
              '--extractor-args', 'youtube:player_client=android_vr,ios',
              '-f', fmt, '-o', outTpl, info.url
            ], { timeout: 15000 })
          } catch {}
        }
        const fbArgs = isVid
          ? ['--no-playlist', '--force-ipv4', '--concurrent-fragments', '4', '--js-runtimes', 'node', '--remote-components', 'ejs:github', '-f', 'best[height<=480][ext=mp4]/bestvideo[height<=480][ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]', '--merge-output-format', 'mp4', '-o', outTpl, info.url]
          : isDoc
            ? ['--no-playlist', '--force-ipv4', '--concurrent-fragments', '4', '--js-runtimes', 'node', '--remote-components', 'ejs:github', '-x', '--audio-format', 'mp3', '--audio-quality', '128K', '-o', outTpl, info.url]
            : ['--no-playlist', '--force-ipv4', '--concurrent-fragments', '4', '--js-runtimes', 'node', '--remote-components', 'ejs:github', '-f', fmt, '-o', outTpl, info.url]
        return await execFileAsync(getYtDlpBin(), fbArgs, { timeout: 120000 })
      }

      const card =
        `${isVid ? '🎬' : '🎵'} *${info.title}*\n\n` +
        `╭──────────────────\n` +
        `│ ⏱️ *Duration:* ${info.dur}\n` +
        `│ 📺 *Channel:* ${info.channel}\n` +
        `│ 👁️ *Views:* ${info.views}\n` +
        `╰──────────────────\n\n` +
        `⚡ _Fast downloading..._\n` +
        `> ⚡ *${curSettings.botName} TURBO MUSIC*`

      const sendCard = info.thumb
        ? sock.sendMessage(jid, { image: { url: info.thumb }, caption: card }, { quoted: m }).catch(() => reply(card))
        : reply(card)

      await Promise.all([sendCard, fastDl()])

      const foundName = fs.readdirSync(TMP_DIR).find(f => f.startsWith(base))
      if (!foundName) throw new Error('Download failed.')
      let finalPath = path.join(TMP_DIR, foundName)

      if (!isVid && !isDoc && !foundName.endsWith('.m4a') && !foundName.endsWith('.mp3')) {
        const mp3Fallback = path.join(TMP_DIR, `${base}.mp3`)
        await execFileAsync(FFMPEG_BIN, ['-y', '-threads', '4', '-i', finalPath, '-vn', '-q:a', '5', mp3Fallback], { timeout: 45000 })
        finalPath = mp3Fallback
      }

      if (fs.statSync(finalPath).size > 55 * 1024 * 1024) throw new Error('File > 55MB.')
      const buf = fs.readFileSync(finalPath)
      const safeName = info.title.replace(/[\\/:*?"<>|]/g, '').slice(0, 45) || 'CrashDelta_Music'
      const secTaken = ((Date.now() - tStart) / 1000).toFixed(1)
      console.log(`🎵 [${cmd}] Done in ${secTaken}s`)

      sock.sendMessage(jid, { react: { text: '✅', key: m.key } }).catch(() => {})

      if (isVid) {
        return await sock.sendMessage(jid, { video: buf, caption: `🎬 *${info.title}* _(${secTaken}s)_` }, { quoted: m })
      }
      if (isDoc) {
        return await sock.sendMessage(jid, { document: buf, mimetype: 'audio/mpeg', fileName: `${safeName}.mp3` }, { quoted: m })
      }
      const isM4a = finalPath.endsWith('.m4a')
      return await sock.sendMessage(jid, {
        audio: buf,
        mimetype: isM4a ? 'audio/mp4' : 'audio/mpeg',
        fileName: `${safeName}.${isM4a ? 'm4a' : 'mp3'}`
      }, { quoted: m })
    } catch (e) {
      return reply(`❌ ${e.message}`)
    } finally {
      try { for (const f of fs.readdirSync(TMP_DIR)) if (f.startsWith(base)) fs.unlinkSync(path.join(TMP_DIR, f)) } catch {}
    }
  }

  // --- GROUP ---
  if (['groupinfo', 'admins', 'tagall', 'link', 'kick', 'promote', 'demote', 'mute', 'unmute'].includes(cmd)) {
    if (!isGroup) return reply('❌ Group ekaka witharai wada karanne.')
    const meta = await sock.groupMetadata(jid)
    if (cmd === 'groupinfo') {
      const adm = meta.participants.filter(x => x.admin).length
      return reply(`👥 *${meta.subject}*\n🆔 \`${jid}\`\n👤 Members: ${meta.participants.length}\n👑 Admins: ${adm}\n📝 Desc: ${meta.desc || 'None'}`)
    }
    if (cmd === 'admins') {
      const adms = meta.participants.filter(x => x.admin)
      const txt = `👑 *Group Admins:*\n` + adms.map(a => `• @${a.id.split('@')[0]}`).join('\n')
      return sock.sendMessage(jid, { text: txt, mentions: adms.map(a => a.id) }, { quoted: m })
    }
    if (!(await isAdminOrOwner(sock, jid, m, isOwner))) return reply('🔒 Admin kenek wenna ona.')
    if (cmd === 'tagall') {
      const mentions = meta.participants.map(x => x.id)
      const txt = `📢 *${fullArg || 'Attention!'}*\n\n` + mentions.map(x => `• @${x.split('@')[0]}`).join('\n')
      return sock.sendMessage(jid, { text: txt, mentions }, { quoted: m })
    }
    try {
      if (cmd === 'link') return reply(`🔗 https://chat.whatsapp.com/${await sock.groupInviteCode(jid)}`)
      if (cmd === 'mute') { await sock.groupSettingUpdate(jid, 'announcement'); return reply('🔇 Group muted (Admins only).') }
      if (cmd === 'unmute') { await sock.groupSettingUpdate(jid, 'not_announcement'); return reply('🔊 Group unmuted (Everyone).') }
      const ctxInfo = content?.extendedTextMessage?.contextInfo
      const target = ctxInfo?.mentionedJid?.[0] || ctxInfo?.participant
      if (!target) return reply(`❌ Kenekta mention karala ho reply karala *${p}${cmd}* gahanna.`)
      const act = cmd === 'kick' ? 'remove' : cmd
      await sock.groupParticipantsUpdate(jid, [target], act)
      return reply(`✅ Done: *${cmd}* @${target.split('@')[0]}`)
    } catch { return reply('❌ Bot ta Group Admin denna ona!') }
  }

  // --- OWNER SETTINGS ---
  if (!isOwner) return
  if (cmd === 'settings') {
    return sendSettingsPanel({ sock, m, jid, prefix, curSettings, number })
  }
  
  if (['antidelete', 'antiedit', 'autoview', 'autoreact', 'autoreply', 'welcome', 'antilink', 'aichat'].includes(cmd)) {
    const v = args[0]?.toLowerCase()
    if (v !== 'on' && v !== 'off') return reply(`Usage: ${p}${cmd} on/off`)
    const b = v === 'on'
    if (cmd === 'antidelete') curSettings.antiDelete = b
    if (cmd === 'antiedit') curSettings.antiEdit = b
    if (cmd === 'autoview') curSettings.autoViewStatus = b
    if (cmd === 'autoreact') curSettings.autoReactStatus = b
    if (cmd === 'autoreply') curSettings.autoReply = b
    if (cmd === 'welcome') curSettings.welcome = b
    if (cmd === 'antilink') curSettings.antiLink = b
    if (cmd === 'aichat') curSettings.aiChat = b
    saveUserSettings(number, curSettings)
    return reply(`✅ *${cmd}* -> *${v.toUpperCase()}*`)
  }
  if (cmd === 'mode') {
    const v = args[0]?.toLowerCase()
    if (!['public', 'private', 'inbox', 'groups'].includes(v)) return reply(`Usage: ${p}mode public/private`)
    curSettings.mode = v
    saveUserSettings(number, curSettings)
    return reply(`✅ Mode -> *${v.toUpperCase()}*`)
  }
}
