import express from 'express'
import fs from 'fs'
import path from 'path'
import P from 'pino'
import makeWASocket, {
  DisconnectReason,
  useMultiFileAuthState,
  makeCacheableSignalKeyStore,
  normalizeMessageContent,
  downloadMediaMessage,
  jidNormalizedUser,
  Browsers
} from 'baileys'

const app = express()
app.use(express.json())
app.use(express.static('public'))

const PORT = process.env.PORT || 3000
const SESSIONS_DIR = './sessions'
const logger = P({ level: 'silent' })

fs.mkdirSync(SESSIONS_DIR, { recursive: true })

const activeBots = new Map()
const activityLogs = []

function addLog(text) {
  const time = new Date().toLocaleTimeString('en-GB', { hour12: false })
  activityLogs.unshift(`[${time}] ${text}`)
  if (activityLogs.length > 40) activityLogs.pop()
}

const defaultSettings = {
  botName: 'CRASH DELTA',
  prefix: '.',
  mode: 'public',
  autoViewStatus: true,
  autoReactStatus: false,
  antiDelete: true,
  geminiKey: ''
}

function cleanNum(raw) {
  return String(raw || '').replace(/[^0-9]/g, '')
}

function sessionPath(number) {
  return path.join(SESSIONS_DIR, number)
}

function loadUserSettings(number) {
  const file = path.join(sessionPath(number), 'settings.json')
  try {
    if (fs.existsSync(file)) {
      return { ...defaultSettings, ...JSON.parse(fs.readFileSync(file, 'utf8')) }
    }
  } catch {}
  fs.mkdirSync(sessionPath(number), { recursive: true })
  fs.writeFileSync(file, JSON.stringify(defaultSettings, null, 2))
  return { ...defaultSettings }
}

function saveUserSettings(number, settings) {
  fs.mkdirSync(sessionPath(number), { recursive: true })
  fs.writeFileSync(path.join(sessionPath(number), 'settings.json'), JSON.stringify(settings, null, 2))
}

function formatUptime(ms) {
  const sec = Math.floor(ms / 1000)
  const d = Math.floor(sec / 86400)
  const h = Math.floor((sec % 86400) / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = sec % 60
  return `${d > 0 ? d + 'd ' : ''}${h}h ${m}m ${s}s`
}

async function askGemini(apiKey, prompt) {
  const models = ['gemini-3.6-flash', 'gemini-3.5-flash']
  for (const model of models) {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey
        },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }]
        })
      }
    )
    if (res.status === 404) continue
    const data = await res.json()
    if (!res.ok) throw new Error(data?.error?.message || 'Gemini API error')
    const reply = data?.candidates?.[0]?.content?.parts?.[0]?.text
    if (reply) return reply
  }
  throw new Error('AI reply ekak ganna bari una.')
}

async function startSession(number, requestPair = false) {
  if (activeBots.has(number)) {
    const old = activeBots.get(number)
    try { await old.sock.disconnect() } catch {}
    activeBots.delete(number)
  }

  const dir = sessionPath(number)
  fs.mkdirSync(dir, { recursive: true })
  const settings = loadUserSettings(number)
  const { state, saveCreds } = await useMultiFileAuthState(dir)

  const sock = makeWASocket({
    auth: {
      creds: state.creds,
      keys: makeCacheableSignalKeyStore(state.keys, logger)
    },
    logger,
    browser: Browsers.ubuntu('Chrome'),
    markOnlineOnConnect: false,
    autoConnect: false
  })

  const botState = {
    number,
    sock,
    status: 'connecting',
    settings,
    msgCache: new Map(),
    startTime: Date.now()
  }
  activeBots.set(number, botState)

  sock.ev.on('creds.update', saveCreds)

  return new Promise(async (resolve, reject) => {
    let settled = false
    let requested = false

    const timeout = requestPair
      ? setTimeout(() => {
          if (!settled) {
            settled = true
            try { sock.disconnect() } catch {}
            activeBots.delete(number)
            reject(new Error('Pair code ganna wela giya (Timeout). Nawatha try karanna.'))
          }
        }, 25000)
      : null

    sock.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
      if (requestPair && qr && !state.creds.registered && !requested) {
        requested = true
        try {
          const code = await sock.requestPairingCode(number)
          addLog(`🔑 [${number}] Pair code generated`)
          if (!settled) {
            settled = true
            clearTimeout(timeout)
            resolve(code)
          }
        } catch (err) {
          requested = false
          if (!settled) {
            settled = true
            clearTimeout(timeout)
            try { sock.disconnect() } catch {}
            activeBots.delete(number)
            reject(new Error(err.message || 'Pair code ganna bari una.'))
          }
        }
      }

      if (connection === 'open') {
        botState.status = 'open'
        addLog(`✅ [${number}] Bot Online (${botState.settings.botName})`)
        console.log(`✅ [${number}] Online!`)
        if (!settled) {
          settled = true
          if (timeout) clearTimeout(timeout)
          resolve(null)
        }
      } else if (connection === 'close') {
        const statusCode = lastDisconnect?.error?.output?.statusCode
        botState.status = 'closed'
        addLog(`⚠️ [${number}] Closed (${statusCode})`)
        if (
          statusCode === DisconnectReason.loggedOut ||
          statusCode === DisconnectReason.forbidden
        ) {
          activeBots.delete(number)
          try { fs.rmSync(dir, { recursive: true, force: true }) } catch {}
          if (!settled) {
            settled = true
            if (timeout) clearTimeout(timeout)
            reject(new Error('Account logged out ho forbidden una.'))
          }
        }
      }
    })

    sock.ev.on('messages.upsert', async ({ messages, type }) => {
      if (type !== 'notify') return
      const curSettings = botState.settings

      for (const m of messages) {
        try {
          const jid = m.key.remoteJid
          if (!jid) continue

          if (jid === 'status@broadcast') {
            if (m.key.fromMe || !m.key.participant || m.message?.protocolMessage) continue
            if (curSettings.autoViewStatus) await sock.readMessages([m.key])
            if (curSettings.autoReactStatus) {
              const emojis = ['❤️', '🔥', '⚡', '😍', '✨']
              const emoji = emojis[Math.floor(Math.random() * emojis.length)]
              await sock.sendMessage(
                'status@broadcast',
                { react: { text: emoji, key: m.key } },
                { statusJidList: [m.key.participant] }
              )
            }
            continue
          }

          const content = normalizeMessageContent(m.message)
          if (!content) continue

          if (content.protocolMessage?.type === 0) {
            if (curSettings.antiDelete && !m.key.fromMe && sock.user?.id) {
              const delId = content.protocolMessage.key?.id
              const cached = botState.msgCache.get(delId)
              if (cached) {
                const ownerJid = jidNormalizedUser(sock.user.id)
                const senderNum = (cached.sender || '').split('@')[0]
                const alertText =
                  `🗑️ *ANTI-DELETE (${curSettings.botName})*\n\n` +
                  `👤 *Sender:* +${senderNum} (${cached.pushName})\n` +
                  `💬 *Chat:* ${cached.jid.endsWith('@g.us') ? 'Group' : 'Private'}\n` +
                  `📝 *Message:*\n${cached.text}`
                await sock.sendMessage(ownerJid, { text: alertText })
                addLog(`🗑️ [${number}] Anti-Delete caught msg from +${senderNum}`)
                botState.msgCache.delete(delId)
              }
            }
            continue
          }

          const text =
            content.conversation ||
            content.extendedTextMessage?.text ||
            content.imageMessage?.caption ||
            content.videoMessage?.caption ||
            ''

          if (text && m.key.id && !m.key.fromMe) {
            botState.msgCache.set(m.key.id, {
              jid,
              sender: m.key.participant || jid,
              pushName: m.pushName || 'Unknown',
              text
            })
            if (botState.msgCache.size > 300) {
              botState.msgCache.delete(botState.msgCache.keys().next().value)
            }
          }

          const prefix = curSettings.prefix || '.'
          const body = text.trim()
          if (!body.startsWith(prefix)) continue

          const args = body.slice(prefix.length).trim().split(/\s+/)
          const cmd = args.shift().toLowerCase()
          const fullArg = args.join(' ').trim()
          const isOwner = Boolean(m.key.fromMe)
          const isGroup = jid.endsWith('@g.us')

          if (curSettings.mode === 'private' && !isOwner) continue

          addLog(`📩 [${number}] Command: ${prefix}${cmd}`)

          if (cmd === 'menu' || cmd === 'help') {
            const p = prefix
            const menuText =
              `⚡ *${curSettings.botName} PRO* ⚡\n\n` +
              `📌 *Mode:* ${curSettings.mode.toUpperCase()}\n` +
              `⌨️ *Prefix:* ${p}\n` +
              `⏱️ *Uptime:* ${formatUptime(Date.now() - botState.startTime)}\n\n` +
              `🛠️ *Commands*\n` +
              `• *${p}ping* - Speed check\n` +
              `• *${p}alive* - System details\n` +
              `• *${p}ai <prashnaya>* - AI Chat\n` +
              `• *${p}vv* - ViewOnce saver (reply)\n` +
              `• *${p}tagall <msg>* - Group tagall\n` +
              `• *${p}settings* - Settings balanna\n` +
              `• *${p}autoview / ${p}autoreact / ${p}antidelete on|off*\n` +
              `• *${p}mode public|private*`
            await sock.sendMessage(jid, { text: menuText }, { quoted: m })
          }

          else if (cmd === 'ping') {
            const t0 = Date.now()
            const sent = await sock.sendMessage(jid, { text: '⚡ Checking...' }, { quoted: m })
            const ms = Date.now() - t0
            await sock.sendMessage(jid, { text: `⚡ *${curSettings.botName}* Online!\n🚀 Speed: *${ms} ms*`, edit: sent.key })
          }

          else if (cmd === 'alive') {
            const ram = (process.memoryUsage().rss / 1024 / 1024).toFixed(1)
            await sock.sendMessage(
              jid,
              {
                text:
                  `🤖 *${curSettings.botName} PRO* 🔥\n\n` +
                  `⏱️ *Uptime:* ${formatUptime(Date.now() - botState.startTime)}\n` +
                  `💾 *RAM:* ${ram} MB\n` +
                  `⌨️ *Prefix:* ${prefix}\n` +
                  `🌐 *Active Bots:* ${activeBots.size}`
              },
              { quoted: m }
            )
          }

          else if (cmd === 'ai') {
            if (!fullArg) {
              await sock.sendMessage(jid, { text: `🧠 Udaharanayak: *${prefix}ai lankawe pradana nagaraya mokakda?*` }, { quoted: m })
              continue
            }
            const key = curSettings.geminiKey || process.env.GEMINI_API_KEY
            if (!key) {
              await sock.sendMessage(
                jid,
                { text: '🔑 AI wada karanna Web Dashboard eke Settings walata gihin free *Gemini API Key* eka danna (aistudio.google.com).' },
                { quoted: m }
              )
              continue
            }
            await sock.sendMessage(jid, { text: '🧠 Hithamin pawathi...' }, { quoted: m })
            const answer = await askGemini(key, fullArg)
            await sock.sendMessage(jid, { text: `🤖 *${curSettings.botName} AI:*\n\n${answer}` }, { quoted: m })
          }

          else if (cmd === 'vv') {
            const ctx = content.extendedTextMessage?.contextInfo
            const quotedRaw = ctx?.quotedMessage
            if (!quotedRaw) {
              await sock.sendMessage(jid, { text: `❌ ViewOnce media ekakata reply karala *${prefix}vv* gahanna.` }, { quoted: m })
              continue
            }
            const quotedContent = normalizeMessageContent(quotedRaw)
            const mediaMsg = {
              key: { remoteJid: jid, id: ctx.stanzaId, participant: ctx.participant || undefined },
              message: quotedContent
            }
            if (quotedContent?.imageMessage) {
              const buf = await downloadMediaMessage(mediaMsg, 'buffer', {}, { logger, reuploadRequest: sock.updateMediaMessage })
              await sock.sendMessage(jid, { image: buf, caption: quotedContent.imageMessage.caption || `🔓 *${curSettings.botName}*` }, { quoted: m })
            } else if (quotedContent?.videoMessage) {
              const buf = await downloadMediaMessage(mediaMsg, 'buffer', {}, { logger, reuploadRequest: sock.updateMediaMessage })
              await sock.sendMessage(jid, { video: buf, caption: quotedContent.videoMessage.caption || `🔓 *${curSettings.botName}*` }, { quoted: m })
            } else if (quotedContent?.audioMessage) {
              const buf = await downloadMediaMessage(mediaMsg, 'buffer', {}, { logger, reuploadRequest: sock.updateMediaMessage })
              await sock.sendMessage(jid, { audio: buf, mimetype: 'audio/mp4', ptt: Boolean(quotedContent.audioMessage.ptt) }, { quoted: m })
            } else {
              await sock.sendMessage(jid, { text: '❌ Reply kala message eka media ekak nowei.' }, { quoted: m })
            }
          }

          else if (cmd === 'tagall') {
            if (!isGroup || !isOwner) continue
            const meta = await sock.groupMetadata(jid)
            const mentions = meta.participants.map(p => p.id)
            let msg = `📢 *${fullArg || 'Attention Everyone!'}*\n\n`
            for (const p of meta.participants) msg += `• @${p.id.split('@')[0]}\n`
            await sock.sendMessage(jid, { text: msg, mentions }, { quoted: m })
          }

          else if (cmd === 'settings') {
            if (!isOwner) continue
            await sock.sendMessage(
              jid,
              {
                text:
                  `⚙️ *${curSettings.botName} SETTINGS*\n\n` +
                  `• Prefix: ${prefix}\n` +
                  `• Mode: ${curSettings.mode}\n` +
                  `• Auto View: ${curSettings.autoViewStatus ? 'ON ✅' : 'OFF ❌'}\n` +
                  `• Auto React: ${curSettings.autoReactStatus ? 'ON ✅' : 'OFF ❌'}\n` +
                  `• Anti-Delete: ${curSettings.antiDelete ? 'ON ✅' : 'OFF ❌'}`
              },
              { quoted: m }
            )
          }

          else if (cmd === 'autoview' || cmd === 'autoreact' || cmd === 'antidelete') {
            if (!isOwner) continue
            const val = args[0]?.toLowerCase()
            if (val !== 'on' && val !== 'off') continue
            if (cmd === 'autoview') curSettings.autoViewStatus = val === 'on'
            if (cmd === 'autoreact') curSettings.autoReactStatus = val === 'on'
            if (cmd === 'antidelete') curSettings.antiDelete = val === 'on'
            saveUserSettings(number, curSettings)
            await sock.sendMessage(jid, { text: `✅ *${cmd}* -> *${val.toUpperCase()}*` }, { quoted: m })
          }

          else if (cmd === 'mode') {
            if (!isOwner) continue
            const val = args[0]?.toLowerCase()
            if (val !== 'public' && val !== 'private') continue
            curSettings.mode = val
            saveUserSettings(number, curSettings)
            await sock.sendMessage(jid, { text: `✅ Mode -> *${val.toUpperCase()}*` }, { quoted: m })
          }
        } catch (err) {
          console.error(`[${number}] Error:`, err.message)
        }
      }
    })

    sock.connect().catch((err) => {
      if (!settled) {
        settled = true
        if (timeout) clearTimeout(timeout)
        reject(err)
      }
    })
  })
}

// --- WEB API ENDPOINTS ---
app.get('/api/bots', (req, res) => {
  let onlineCount = 0
  const bots = []
  for (const b of activeBots.values()) {
    if (b.status === 'open') onlineCount++
    bots.push({
      number: b.number,
      status: b.status,
      botName: b.settings.botName,
      prefix: b.settings.prefix
    })
  }
  res.json({ onlineCount, total: activeBots.size, bots })
})

app.get('/api/logs', (req, res) => {
  res.json({ logs: activityLogs })
})

app.post('/api/pair', async (req, res) => {
  const number = cleanNum(req.body?.number)
  if (number.length < 10 || number.length > 15) {
    return res.json({ ok: false, error: 'Hari WhatsApp number ekak denna (Uda: 94783090301)' })
  }
  const existing = activeBots.get(number)
  if (existing && existing.status === 'open') {
    return res.json({ ok: false, error: 'Me number eka danatamath online connect wela thiyenne!' })
  }

  const credsFile = path.join(sessionPath(number), 'creds.json')
  if (fs.existsSync(credsFile)) {
    try {
      const creds = JSON.parse(fs.readFileSync(credsFile, 'utf8'))
      if (!creds.registered) fs.rmSync(sessionPath(number), { recursive: true, force: true })
    } catch {
      fs.rmSync(sessionPath(number), { recursive: true, force: true })
    }
  }

  try {
    const code = await startSession(number, true)
    res.json({ ok: true, number, code })
  } catch (err) {
    res.json({ ok: false, error: err.message })
  }
})

app.get('/api/status/:number', (req, res) => {
  const number = cleanNum(req.params.number)
  const bot = activeBots.get(number)
  res.json({ status: bot ? bot.status : 'offline' })
})

app.get('/api/settings/:number', (req, res) => {
  const number = cleanNum(req.params.number)
  if (!fs.existsSync(sessionPath(number))) {
    return res.json({ ok: false, error: 'Me number eka thama pair karala naha.' })
  }
  const bot = activeBots.get(number)
  const settings = bot ? bot.settings : loadUserSettings(number)
  res.json({ ok: true, status: bot ? bot.status : 'offline', settings })
})

app.post('/api/settings/:number', (req, res) => {
  const number = cleanNum(req.params.number)
  if (!fs.existsSync(sessionPath(number))) {
    return res.json({ ok: false, error: 'Number eka hoyaganna bari una.' })
  }
  const bot = activeBots.get(number)
  const cur = bot ? bot.settings : loadUserSettings(number)
  cur.botName = String(req.body.botName || 'CRASH DELTA').trim().slice(0, 30) || 'CRASH DELTA'
  cur.prefix = String(req.body.prefix || '.').trim().slice(0, 2) || '.'
  cur.autoViewStatus = Boolean(req.body.autoViewStatus)
  cur.autoReactStatus = Boolean(req.body.autoReactStatus)
  cur.antiDelete = Boolean(req.body.antiDelete)
  cur.mode = req.body.mode === 'private' ? 'private' : 'public'
  cur.geminiKey = String(req.body.geminiKey || '').trim()
  saveUserSettings(number, cur)
  addLog(`⚙️ [${number}] Settings updated via Web`)
  res.json({ ok: true })
})

app.post('/api/send/:number', async (req, res) => {
  const number = cleanNum(req.params.number)
  const bot = activeBots.get(number)
  if (!bot || bot.status !== 'open') {
    return res.json({ ok: false, error: 'Bot online naha.' })
  }
  const rawTo = String(req.body?.to || '').trim()
  const text = String(req.body?.text || '').trim()
  if (!rawTo || !text) {
    return res.json({ ok: false, error: 'Number eka saha message eka denna.' })
  }
  const targetJid = rawTo.includes('@g.us') ? rawTo : `${cleanNum(rawTo)}@s.whatsapp.net`
  try {
    await bot.sock.sendMessage(targetJid, { text })
    addLog(`📤 [${number}] Sent web msg to ${rawTo}`)
    res.json({ ok: true })
  } catch (err) {
    res.json({ ok: false, error: err.message })
  }
})

app.post('/api/logout/:number', async (req, res) => {
  const number = cleanNum(req.params.number)
  const bot = activeBots.get(number)
  if (bot) {
    try { await bot.sock.logout() } catch {}
    try { await bot.sock.disconnect() } catch {}
    activeBots.delete(number)
  }
  fs.rmSync(sessionPath(number), { recursive: true, force: true })
  addLog(`🔌 [${number}] Logged out via Web`)
  res.json({ ok: true })
})

async function bootSavedBots() {
  const folders = fs.readdirSync(SESSIONS_DIR)
  for (const num of folders) {
    const credsFile = path.join(SESSIONS_DIR, num, 'creds.json')
    if (fs.existsSync(credsFile)) {
      addLog(`🔄 Restoring session: ${num}`)
      startSession(num, false).catch((e) => addLog(`❌ Restore failed [${num}]: ${e.message}`))
    }
  }
}

app.listen(PORT, () => {
  addLog(`🌐 Server started on port ${PORT}`)
  console.log(`\n🌐 Crash Delta Pro Panel: http://localhost:${PORT}`)
  bootSavedBots()
})
