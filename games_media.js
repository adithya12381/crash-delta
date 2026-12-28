import fs from 'fs'
import path from 'path'
import { execFile } from 'child_process'
import { promisify } from 'util'
import { normalizeMessageContent, downloadMediaMessage } from 'baileys'

const execFileAsync = promisify(execFile)
const activeTrivia = new Map()
const workCooldown = new Map()

export const gmAliases = [
  'save', 'slowmo', 'vreverse', 'take',
  'bal', 'wallet', 'daily', 'work', 'slot', 'rps', 'guess', 'trivia', 'ans', 'top', 'leaderboard'
]

const quizList = [
  { q: 'Lankawe usama kanda kumakda?', opts: ['A) Adams Peak', 'B) Pidurutalagala', 'C) Knuckles', 'D) Namunukula'], a: 'B' },
  { q: 'WhatsApp hadapu samagama kumakda (dan aithi)?', opts: ['A) Google', 'B) Microsoft', 'C) Meta', 'D) Apple'], a: 'C' },
  { q: 'Lankawe digaama ganga kumakda?', opts: ['A) Kelani', 'B) Kalu', 'C) Walawe', 'D) Mahaweli'], a: 'D' },
  { q: '1 GB walata MB kiyak thiyenawada?', opts: ['A) 1000', 'B) 512', 'C) 1024', 'D) 2048'], a: 'C' },
  { q: 'JavaScript walin backend run karanna pawichchi karanne?', opts: ['A) Node.js', 'B) Photoshop', 'C) Excel', 'D) VLC'], a: 'A' },
  { q: 'Lankawe pradhana waanija nagaraya kumakda?', opts: ['A) Kandy', 'B) Galle', 'C) Colombo', 'D) Jaffna'], a: 'C' }
]

function loadGames(num) {
  const f = path.join('./sessions', num, 'games.json')
  try { if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, 'utf8')) } catch {}
  return {}
}
function saveGames(num, data) {
  const dir = path.join('./sessions', num)
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(path.join(dir, 'games.json'), JSON.stringify(data, null, 2))
}
function getUser(db, uid) {
  if (!db[uid]) db[uid] = { coins: 200, xp: 0, wins: 0, lastDaily: 0 }
  return db[uid]
}

async function hasAudio(filePath) {
  try {
    const { stdout } = await execFileAsync('ffprobe', [
      '-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=index', '-of', 'csv=p=0', filePath
    ])
    return Boolean(stdout.trim())
  } catch { return false }
}

function buildExif(pack, author) {
  const json = JSON.stringify({
    'sticker-pack-id': 'com.crashdelta.mini',
    'sticker-pack-name': pack,
    'sticker-pack-publisher': author,
    'emojis': ['⚡']
  })
  const hdr = Buffer.from([
    0x49, 0x49, 0x2A, 0x00, 0x08, 0x00, 0x00, 0x00, 0x01, 0x00, 0x41,
    0x57, 0x07, 0x00, 0x00, 0x00, 0x00, 0x00, 0x16, 0x00, 0x00, 0x00
  ])
  const jb = Buffer.from(json, 'utf8')
  const exif = Buffer.concat([hdr, jb])
  exif.writeUIntLE(jb.length, 14, 4)
  return exif
}

export async function handleGMCommand(ctx) {
  const { sock, m, jid, content, cmd, args, fullArg, prefix, number, curSettings, TMP_DIR, logger } = ctx
  const reply = (text, extra = {}) => sock.sendMessage(jid, { text, ...extra }, { quoted: m })
  const p = prefix
  const ts = Date.now()

  // --- STATUS SAVER (.save) ---
  if (cmd === 'save') {
    const ctxInfo = content?.extendedTextMessage?.contextInfo
    if (!ctxInfo?.quotedMessage) return reply(`📥 Status ekakata reply karala *${p}save* gahanna.`)
    const qContent = normalizeMessageContent(ctxInfo.quotedMessage)
    const msgObj = {
      key: { remoteJid: ctxInfo.remoteJid || jid, id: ctxInfo.stanzaId, participant: ctxInfo.participant || undefined },
      message: qContent
    }
    try {
      if (qContent?.imageMessage) {
        const buf = await downloadMediaMessage(msgObj, 'buffer', {}, { logger, reuploadRequest: sock.updateMediaMessage })
        return sock.sendMessage(jid, { image: buf, caption: qContent.imageMessage.caption || `📥 *Saved by ${curSettings.botName}*` }, { quoted: m })
      }
      if (qContent?.videoMessage) {
        const buf = await downloadMediaMessage(msgObj, 'buffer', {}, { logger, reuploadRequest: sock.updateMediaMessage })
        return sock.sendMessage(jid, { video: buf, caption: qContent.videoMessage.caption || `📥 *Saved by ${curSettings.botName}*` }, { quoted: m })
      }
      return reply('❌ Reply kala message eka photo ho video ekak nowei.')
    } catch (e) { return reply(`❌ Save fail: ${e.message}`) }
  }

  // --- STICKER REBRAND (.take) ---
  if (cmd === 'take') {
    const ctxInfo = content?.extendedTextMessage?.contextInfo
    if (!ctxInfo?.quotedMessage) return reply(`🎨 Sticker ekakata reply karala *${p}take Crash Delta | Adithya* gahanna.`)
    const qContent = normalizeMessageContent(ctxInfo.quotedMessage)
    if (!qContent?.stickerMessage) return reply('❌ Sticker ekakata reply karanna.')
    const [pack, author] = fullArg.split('|').map(x => x.trim())
    try {
      const { default: webp } = await import('node-webpmux')
      const buf = await downloadMediaMessage(
        { key: { remoteJid: jid, id: ctxInfo.stanzaId, participant: ctxInfo.participant }, message: qContent },
        'buffer', {}, { logger, reuploadRequest: sock.updateMediaMessage }
      )
      const img = new webp.Image()
      await img.load(buf)
      img.exif = buildExif(pack || curSettings.botName, author || 'Crash Delta')
      return sock.sendMessage(jid, { sticker: await img.save(null) }, { quoted: m })
    } catch (e) { return reply(`❌ Take fail: ${e.message}`) }
  }

  // --- SLOWMO & VREVERSE ---
  if (cmd === 'slowmo' || cmd === 'vreverse') {
    const ctxInfo = content?.extendedTextMessage?.contextInfo
    const qContent = ctxInfo?.quotedMessage ? normalizeMessageContent(ctxInfo.quotedMessage) : content
    if (!qContent?.videoMessage) return reply(`🎬 Video ekakata reply karala *${p}${cmd}* gahanna.`)
    const msgObj = ctxInfo?.quotedMessage
      ? { key: { remoteJid: jid, id: ctxInfo.stanzaId, participant: ctxInfo.participant }, message: qContent }
      : { key: m.key, message: qContent }
    const inFile = path.join(TMP_DIR, `gm_in_${ts}.mp4`)
    const outFile = path.join(TMP_DIR, `gm_out_${ts}.mp4`)
    try {
      const buf = await downloadMediaMessage(msgObj, 'buffer', {}, { logger, reuploadRequest: sock.updateMediaMessage })
      if (buf.length > 25 * 1024 * 1024) return reply('❌ 25MB walata adu podi video ekak denna.')
      fs.writeFileSync(inFile, buf)
      await reply(`🎬 *Processing ${cmd}...* ⏳`)
      const audioOk = await hasAudio(inFile)
      const fArgs = cmd === 'slowmo'
        ? ['-y', '-i', inFile, '-t', '15', '-vf', 'setpts=1.8*PTS', ...(audioOk ? ['-af', 'atempo=0.6'] : ['-an']), '-vcodec', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', outFile]
        : ['-y', '-i', inFile, '-t', '12', '-vf', 'reverse', ...(audioOk ? ['-af', 'areverse'] : ['-an']), '-vcodec', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', outFile]
      await execFileAsync('ffmpeg', fArgs, { timeout: 120000 })
      return sock.sendMessage(jid, { video: fs.readFileSync(outFile), caption: `🎬 *Crash Delta ${cmd.toUpperCase()}*` }, { quoted: m })
    } catch (e) { return reply(`❌ Fail: ${e.message}`) }
    finally { try { fs.unlinkSync(inFile) } catch {} try { fs.unlinkSync(outFile) } catch {} }
  }

  // --- GAMES & ECONOMY ---
  const uid = m.key.participant || jid
  const db = loadGames(number)
  const u = getUser(db, uid)

  if (cmd === 'bal' || cmd === 'wallet') {
    return reply(`💰 *YOUR WALLET*\n🪙 Coins: *${u.coins}*\n⭐ XP: *${u.xp}*\n🏆 Wins: *${u.wins}*`)
  }

  if (cmd === 'daily') {
    const diff = ts - (u.lastDaily || 0)
    if (diff < 86400000) {
      const hrs = Math.ceil((86400000 - diff) / 3600000)
      return reply(`⏳ Ada daily gaththa! Thawa peya *${hrs}* kin enna.`)
    }
    const reward = 500 + Math.floor(Math.random() * 501)
    u.coins += reward; u.xp += 20; u.lastDaily = ts; saveGames(number, db)
    return reply(`🎁 *Daily Reward!* +${reward} Coins!\n💰 Total: *${u.coins} Coins*`)
  }

  if (cmd === 'work') {
    const last = workCooldown.get(uid) || 0
    if (ts - last < 180000) return reply(`⏳ Thawa thathpara ${Math.ceil((180000 - (ts - last)) / 1000)} kin wada karanna.`)
    const jobs = ['Bot bugs fix kala', 'Kottu ekak deliver kala', 'Sticker pack ekak haduwa', 'Website ekak design kala']
    const earn = 60 + Math.floor(Math.random() * 140)
    u.coins += earn; u.xp += 10; workCooldown.set(uid, ts); saveGames(number, db)
    return reply(`💼 Oya *${jobs[Math.floor(Math.random() * jobs.length)]}*!\n🪙 Labuna: *+${earn} Coins* (Total: ${u.coins})`)
  }

  if (cmd === 'slot') {
    const bet = Math.max(10, parseInt(args[0]) || 50)
    if (u.coins < bet) return reply(`❌ Oya gawa thiyenne Coins ${u.coins}i!`)
    const icons = ['🍒', '🍋', '🍇', '💎', '⚡']
    const a = icons[Math.floor(Math.random() * icons.length)]
    const b = icons[Math.floor(Math.random() * icons.length)]
    const c = icons[Math.floor(Math.random() * icons.length)]
    let msg = `🎰 *SLOT MACHINE* 🎰\n[ ${a} | ${b} | ${c} ]\n\n`
    if (a === b && b === c) {
      const win = bet * 5; u.coins += win; u.wins++; msg += `🎉 *JACKPOT!* +${win} Coins!`
    } else if (a === b || b === c || a === c) {
      const win = bet * 2; u.coins += win; u.wins++; msg += `✨ *Nice!* +${win} Coins!`
    } else {
      u.coins -= bet; msg += `😢 *Lost!* -${bet} Coins.`
    }
    saveGames(number, db)
    return reply(`${msg}\n💰 Balance: *${u.coins}*`)
  }

  if (cmd === 'rps') {
    const pick = (args[0] || '').toLowerCase()
    const opts = ['rock', 'paper', 'scissors']
    if (!opts.includes(pick)) return reply(`✊✋✌️ Usage: *${p}rps rock* / *paper* / *scissors*`)
    const botPick = opts[Math.floor(Math.random() * 3)]
    if (pick === botPick) return reply(`🤝 Draw! Mama thoraagaththeth *${botPick}*!`)
    const win = (pick === 'rock' && botPick === 'scissors') || (pick === 'paper' && botPick === 'rock') || (pick === 'scissors' && botPick === 'paper')
    if (win) { u.coins += 100; u.wins++; saveGames(number, db); return reply(`🎉 Oya Dinna! (${pick} vs ${botPick})\n🪙 *+100 Coins!*`) }
    return reply(`😎 Mama Dinna! (${pick} vs ${botPick})`)
  }

  if (cmd === 'guess') {
    const g = parseInt(args[0])
    if (!g || g < 1 || g > 20) return reply(`🎯 1-20 athara ankayak hithanna: *${p}guess 7*`)
    const ans = Math.floor(Math.random() * 20) + 1
    if (g === ans) { u.coins += 500; u.wins++; saveGames(number, db); return reply(`🎉 *HARIYATAMA HARI!* Ankaya *${ans}*!\n🪙 *+500 Coins!*`) }
    return reply(`❌ Waradi! Mama hithuwe *${ans}*. Nawatha try karanna!`)
  }

  if (cmd === 'trivia') {
    const q = quizList[Math.floor(Math.random() * quizList.length)]
    activeTrivia.set(jid, q)
    return reply(`❓ *TRIVIA QUIZ (+150 Coins)*\n\n*${q.q}*\n${q.opts.join('\n')}\n\n👉 Uththara denna: *${p}ans A*`)
  }

  if (cmd === 'ans') {
    const q = activeTrivia.get(jid)
    if (!q) return reply(`❌ Danata active quiz ekak naha. *${p}trivia* gahanna!`)
    const pick = (args[0] || '').toUpperCase()
    if (!['A', 'B', 'C', 'D'].includes(pick)) return reply(`Usage: *${p}ans A*`)
    if (pick === q.a) {
      activeTrivia.delete(jid)
      u.coins += 150; u.xp += 30; u.wins++; saveGames(number, db)
      return reply(`🎉 *HARI!* Uththaraya *${q.a}*! +150 Coins & +30 XP!`)
    }
    return reply('❌ Waradi uththarayak! Thawa kenek try karanna.')
  }

  if (cmd === 'top' || cmd === 'leaderboard') {
    const sorted = Object.entries(db).sort((a, b) => b[1].coins - a[1].coins).slice(0, 5)
    if (!sorted.length) return reply('🏆 Thama kawruth games gahala naha.')
    const lines = sorted.map(([id, d], i) => `*${i + 1}.* @${id.split('@')[0]} — 🪙 ${d.coins} (🏆 ${d.wins})`)
    return reply(`🏆 *TOP 5 RICHEST PLAYERS*\n\n${lines.join('\n')}`, { mentions: sorted.map(x => x[0]) })
  }
}
