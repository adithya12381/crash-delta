import { FFMPEG_BIN, getYtDlpBin, getMediaInfo, synthEdgeVoice, ensureYtDlp } from './bins.js'
import fs from 'fs'
import path from 'path'
import { execFile } from 'child_process'
import { promisify } from 'util'
import { normalizeMessageContent } from 'baileys'

const execFileAsync = promisify(execFile)

export const otherAliases = [
  'freebot', 'pair', 'jid', 'creacts', 'chinfo', 'getprivacy',
  'getpp', 'npm', 'forward', 'prefix', 'statusreply', 'websettings', 'deltaai', 'ttp', 'schedule', 'sch', 'setpin'
]

export async function handleOtherCommand(ctx) {
  const {
    sock, m, jid, content, cmd, args, fullArg, prefix,
    isOwner, isGroup, curSettings, saveUserSettings, number,
    startSession, PORT, handleProCommand
  } = ctx
  const reply = (text) => sock.sendMessage(jid, { text }, { quoted: m })
  const p = prefix

  if (cmd === 'deltaai') {
    return handleProCommand({ ...ctx, cmd: 'ai' })
  }

  if (cmd === 'jid') {
    return reply(`🆔 *Chat JID:*\n\`${jid}\`\n\n👤 *Your JID:*\n\`${m.key.participant || jid}\``)
  }

  if (cmd === 'websettings') {
    return reply(
      `🌐 *${curSettings.botName} WEB PANEL*\n\n` +
      `🔗 *Local Link:* http://localhost:${PORT}/crash_delta\n` +
      `📱 *Connected:* +${number}\n\n` +
      `💡 _Chrome address bar eke me link eka gahala open karanna!_`
    )
  }

  if (cmd === 'freebot' || cmd === 'pair') {
    if (!isOwner) return reply('🔒 Owner ta witharai aluth numbers pair karanna puluwan.')
    const targetNum = (args[0] || '').replace(/[^0-9]/g, '')
    if (targetNum.length < 10 || targetNum.length > 15) {
      return reply(`🔗 *PAIR NEW BOT*\nUsage: *${p}${cmd} 94771234567*`)
    }
    try {
      await reply(`⏳ *+${targetNum}* sadaha Pair Code eka hadamin pawathi...`)
      const code = await startSession(targetNum, true)
      return reply(
        `🔑 *PAIR CODE READY!*\n\n` +
        `📱 *Number:* +${targetNum}\n` +
        `🔢 *Code:* \`${code}\`\n\n` +
        `_WhatsApp > Linked Devices > Link with phone number instead wetha gihin code eka gahanna!_`
      )
    } catch (e) {
      return reply(`❌ Pair fail: ${e.message}`)
    }
  }

  if (cmd === 'creacts') {
    const packs = ['⚡', '🔥', '💎', '🚀', '🎯', '👑', '❤️', '🌸']
    if (!args[0]) {
      return reply(
        `✨ *CMD REACT PACKS*\n\n` +
        `Current Emoji: *${curSettings.cmdReactEmoji || '⚡'}*\n` +
        `Available: ${packs.join('  ')}\n\n` +
        `👉 Wenas karanna: *${p}creacts 🔥*`
      )
    }
    if (!isOwner) return
    curSettings.cmdReactEmoji = args[0].slice(0, 4)
    curSettings.cmdReact = true
    saveUserSettings(number, curSettings)
    return reply(`✅ Command React Emoji eka *${curSettings.cmdReactEmoji}* walata maru kara!`)
  }

  if (cmd === 'chinfo') {
    const match = fullArg.match(/whatsapp\.com\/channel\/([A-Za-z0-9_-]+)/i)
    if (!match) return reply(`📢 Usage: *${p}chinfo https://whatsapp.com/channel/0029Va...*`)
    try {
      const meta = await sock.newsletterMetadata('invite', match[1])
      return reply(
        `📢 *CHANNEL DETAILS*\n\n` +
        `• *Name:* ${meta.name || '-'}\n` +
        `• *Subscribers:* ${meta.subscribers != null ? Number(meta.subscribers).toLocaleString() : '-'}\n` +
        `• *State:* ${meta.state || '-'}\n` +
        `• *ID:* \`${meta.id || '-'}\`\n` +
        `• *Description:*\n${(meta.description || 'None').slice(0, 300)}`
      )
    } catch (e) { return reply(`❌ Channel wisthara ganna bari una: ${e.message}`) }
  }

  if (cmd === 'getprivacy') {
    if (!isOwner) return
    try {
      const pr = await sock.fetchPrivacySettings(true)
      return reply(
        `🔐 *WHATSAPP PRIVACY SETTINGS*\n\n` +
        `• *Last Seen:* ${pr.last || '-'}\n` +
        `• *Profile Photo:* ${pr.profile || '-'}\n` +
        `• *Status:* ${pr.status || '-'}\n` +
        `• *Online:* ${pr.online || '-'}\n` +
        `• *Read Receipts:* ${pr.readreceipts || '-'}\n` +
        `• *Groups Add:* ${pr.groupadd || '-'}\n` +
        `• *Call Add:* ${pr.calladd || '-'}`
      )
    } catch (e) { return reply(`❌ Privacy settings ganna bari una: ${e.message}`) }
  }

  if (cmd === 'getpp') {
    const ctxInfo = content?.extendedTextMessage?.contextInfo
    const numArg = (args[0] || '').replace(/[^0-9]/g, '')
    const target = numArg.length >= 9
      ? `${numArg}@s.whatsapp.net`
      : (ctxInfo?.mentionedJid?.[0] || ctxInfo?.participant || (isGroup ? (m.key.participant || jid) : jid))
    try {
      const url = await sock.profilePictureUrl(target, 'image')
      return sock.sendMessage(jid, { image: { url }, caption: `🖼️ *Profile Photo:* +${target.split('@')[0]}` }, { quoted: m })
    } catch { return reply('❌ Profile photo eka ganna bari una (Private wenna athi).') }
  }

  if (cmd === 'npm') {
    if (!args[0]) return reply(`📦 Usage: *${p}npm baileys*`)
    try {
      const res = await fetch(`https://registry.npmjs.org/${encodeURIComponent(args[0].toLowerCase())}`)
      if (!res.ok) return reply('❌ NPM package eka hambune naha.')
      const d = await res.json()
      const lat = d['dist-tags']?.latest || '-'
      const info = d.versions?.[lat] || {}
      return reply(
        `📦 *NPM PACKAGE: ${d.name}*\n\n` +
        `• *Latest:* v${lat}\n` +
        `• *License:* ${d.license || info.license || '-'}\n` +
        `• *Author:* ${d.author?.name || info.author?.name || '-'}\n` +
        `• *Description:* ${d.description || '-'}\n` +
        `• *Link:* https://www.npmjs.com/package/${d.name}`
      )
    } catch { return reply('❌ NPM error.') }
  }

  if (cmd === 'forward') {
    if (!isOwner) return
    const ctxInfo = content?.extendedTextMessage?.contextInfo
    if (!ctxInfo?.quotedMessage || !args[0]) {
      return reply(`↪️ Message ekakata reply karala *${p}forward 94771234567* gahanna.`)
    }
    const rawTarget = args[0].trim()
    const targetJid = rawTarget.includes('@') ? rawTarget : `${rawTarget.replace(/[^0-9]/g, '')}@s.whatsapp.net`
    try {
      const qMsg = {
        key: { remoteJid: ctxInfo.remoteJid || jid, id: ctxInfo.stanzaId, participant: ctxInfo.participant || undefined, fromMe: false },
        message: normalizeMessageContent(ctxInfo.quotedMessage)
      }
      await sock.sendMessage(targetJid, { forward: qMsg })
      return reply(`✅ Message eka *${rawTarget}* wetha forward kara!`)
    } catch (e) { return reply(`❌ Forward fail: ${e.message}`) }
  }

  if (cmd === 'prefix') {
    if (!isOwner) return
    if (!args[0]) return reply(`⌨️ Current Prefix: *${p}*\nWenas karanna: *${p}prefix !*`)
    curSettings.prefix = args[0].slice(0, 2)
    saveUserSettings(number, curSettings)
    return reply(`⚡ *CONFIG • UPDATED* ⚡\n\n🔑 *KEY:* PREFIX\n🏷️ *Value:* ${curSettings.prefix}`)
  }

  if (cmd === 'statusreply') {
    if (!isOwner) return
    if (!fullArg) {
      return reply(
        `💬 *AUTO STATUS REPLY*\n` +
        `• Status: *${curSettings.statusReply ? 'ON ✅' : 'OFF ❌'}*\n` +
        `• Message: _${curSettings.statusReplyMsg || '🔥 Nice status!'}_\n\n` +
        `👉 *${p}statusreply on* / *off*\n` +
        `👉 *${p}statusreply Super status!*`
      )
    }
    const low = fullArg.toLowerCase()
    if (low === 'on' || low === 'off') {
      curSettings.statusReply = low === 'on'
    } else {
      curSettings.statusReply = true
      curSettings.statusReplyMsg = fullArg.slice(0, 200)
    }
    saveUserSettings(number, curSettings)
    return reply(`✅ *Status Reply:* ${curSettings.statusReply ? `ON ("${curSettings.statusReplyMsg}")` : 'OFF'}`)
  }

  if (cmd === 'setpin') {
    if (!isOwner) return
    if (!args[0]) return reply(`🔐 Current PIN: *${curSettings.adminPin ? 'SET 🔒' : 'OFF'}*\nSet: *${p}setpin 1234* | Off: *${p}setpin off*`)
    curSettings.adminPin = args[0].toLowerCase() === 'off' ? '' : args[0].slice(0, 12)
    saveUserSettings(number, curSettings)
    return reply(curSettings.adminPin ? `🔐 Website Admin PIN set to *${curSettings.adminPin}*!` : '🔓 Website Admin PIN removed!')
  }

  if (cmd === 'schedule' || cmd === 'sch') {
    if (!isOwner) return
    const mins = Number(args[0])
    const rawTo = (args[1] || '').toLowerCase()
    const msgTxt = args.slice(2).join(' ').trim()
    if (!mins || mins <= 0 || mins > 1440 || !rawTo || !msgTxt) {
      return reply(`⏰ Usage: *${p}schedule 10 94771234567 Happy Birthday!*\n(Me chat ekata nam *9477...* wenuwata *me* danna)`)
    }
    const target = (rawTo === 'me' || rawTo === 'here') ? jid : (rawTo.includes('@') ? rawTo : `${rawTo.replace(/[^0-9]/g, '')}@s.whatsapp.net`)
    setTimeout(() => { sock.sendMessage(target, { text: msgTxt }).catch(() => {}) }, mins * 60000)
    return reply(`✅ Scheduled! Winadi *${mins}* kin *${rawTo}* wetha message eka yai! ⏰`)
  }

  if (cmd === 'ttp') {
    if (!fullArg) return reply(`🎨 Usage: *${p}ttp Crash Delta*`)
    const TMP_DIR = ctx.TMP_DIR || './tmp'
    const ts = Date.now()
    const inPng = path.join(TMP_DIR, `ttp_${ts}.png`)
    const outWebp = path.join(TMP_DIR, `ttp_${ts}.webp`)
    try {
      const palettes = [['0f172a','38bdf8'], ['1e1b4b','c084fc'], ['064e3b','34d399'], ['3b0764','f472b6']]
      const [bg, fg] = palettes[Math.floor(Math.random() * palettes.length)]
      const words = fullArg.slice(0, 60).split(/\s+/)
      let lines = [], cur = ''
      for (const w of words) {
        if ((cur + ' ' + w).trim().length > 13) { if (cur) lines.push(cur); cur = w }
        else cur = (cur + ' ' + w).trim()
      }
      if (cur) lines.push(cur)
      const url = `https://placehold.co/512x512/${bg}/${fg}.png?text=${encodeURIComponent(lines.join('\n'))}&font=poppins`
      const res = await fetch(url)
      if (!res.ok) throw new Error('Text image error')
      fs.writeFileSync(inPng, Buffer.from(await res.arrayBuffer()))
      await execFileAsync(FFMPEG_BIN, ['-y', '-i', inPng, '-vcodec', 'libwebp', '-lossless', '1', '-preset', 'default', '-loop', '0', '-an', '-vsync', '0', outWebp], { timeout: 30000 })
      return await sock.sendMessage(jid, { sticker: fs.readFileSync(outWebp) }, { quoted: m })
    } catch (e) { return reply(`❌ TTP fail: ${e.message}`) }
    finally { try { fs.unlinkSync(inPng) } catch {} try { fs.unlinkSync(outWebp) } catch {} }
  }

}
