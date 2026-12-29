import { FFMPEG_BIN, getYtDlpBin, getMediaInfo, synthEdgeVoice, ensureYtDlp } from './bins.js'
import { initMongo, loadAllMongoSettings, saveMongoSettings, getRegisteredMongoNumbers, clearMongoAuth, useMongoAuthState } from './mongo_auth.js'
import { clearBannerCache } from './banner_cache.js'
import express from 'express'
import fs from 'fs'
import path from 'path'
import { execFile } from 'child_process'
import { promisify } from 'util'
const execFileAsync = promisify(execFile)
import P from 'pino'
import makeWASocket, {
  DisconnectReason,
  useMultiFileAuthState,
  makeCacheableSignalKeyStore,
  normalizeMessageContent,
  jidNormalizedUser,
  Browsers
} from 'baileys'
import { handleCommand } from './commands.js'
import { askGemini } from './pro_tools.js'
import { handleConfigSelection } from './config_panel.js'
import { handlePendingConfigInput, checkAutoVoice } from './voice_manager.js'

const app = express()
app.use(express.json({ limit: '10mb' }))
app.get('/', (req, res) => res.redirect('/crash_delta'))
app.get(['/crash_delta', '/crash-delta'], (req, res) => res.sendFile(path.resolve('public/index.html')))
app.use(express.static('public'))

const PORT = process.env.SERVER_PORT || process.env.PORT || 3000
const MONGO_URI = process.env.MONGO_URI || process.env.MONGODB_URI || process.env.DATABASE_URL || ''
const SESSIONS_DIR = './sessions'
const TMP_DIR = './tmp'
const logger = P({ level: 'silent' })

fs.mkdirSync(SESSIONS_DIR, { recursive: true })
fs.mkdirSync(TMP_DIR, { recursive: true })

const activeBots = new Map()
let mongoSettingsMap = new Map()
const aiCooldown = new Map()
const statusReplyCd = new Map()
const groupCache = new Map()
const retryMap = new Map()
const retryCache = {
  get: (k) => retryMap.get(k),
  set: (k, v) => { retryMap.set(k, v); if (retryMap.size > 500) retryMap.delete(retryMap.keys().next().value) },
  del: (k) => retryMap.delete(k),
  flushAll: () => retryMap.clear()
}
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
  antiEdit: true,
  autoReply: false,
  welcome: false,
  antiLink: false,
  geminiKey: '',
  aiChat: false,
  customReplies: [],
  cmdReact: true,
  presence: 'normal',
  antiCall: 'off',
  autoVoice: 'off',
  uiMode: 'number',
  cmdReactEmoji: '⚡',
  statusReply: false,
  statusReplyMsg: '🔥 Nice status!',
  adminPin: ''
}

const cleanNum = (raw) => String(raw || '').replace(/[^0-9]/g, '')
const sessionPath = (num) => path.join(SESSIONS_DIR, num)

function loadUserSettings(num) {
  if (mongoSettingsMap.has(num)) return mongoSettingsMap.get(num)
  const file = path.join(sessionPath(num), 'settings.json')
  try {
    if (fs.existsSync(file)) return { ...defaultSettings, ...JSON.parse(fs.readFileSync(file, 'utf8')) }
  } catch {}
  fs.mkdirSync(sessionPath(num), { recursive: true })
  fs.writeFileSync(file, JSON.stringify(defaultSettings, null, 2))
  return { ...defaultSettings }
}

function saveUserSettings(num, s) {
  if (MONGO_URI) { mongoSettingsMap.set(num, s); saveMongoSettings(num, s) }
  fs.mkdirSync(sessionPath(num), { recursive: true })
  fs.writeFileSync(path.join(sessionPath(num), 'settings.json'), JSON.stringify(s, null, 2))
}

async function startSession(number, requestPair = false) {
  if (activeBots.has(number)) {
    try { await activeBots.get(number).sock.end() } catch {}
    activeBots.delete(number)
  }

  const dir = sessionPath(number)
  fs.mkdirSync(dir, { recursive: true })
  const settings = loadUserSettings(number)
  const { state, saveCreds } = MONGO_URI ? await useMongoAuthState(number) : await useMultiFileAuthState(dir)

  const sock = makeWASocket({
    auth: { creds: state.creds, keys: makeCacheableSignalKeyStore(state.keys, logger) },
    logger,
    browser: Browsers.ubuntu('Chrome'),
    markOnlineOnConnect: false,
    keepAliveIntervalMs: 15000,
    syncFullHistory: false,
    shouldSyncHistoryMessage: () => false,
    generateHighQualityLinkPreview: false,
    msgRetryCounterCache: retryCache,
    cachedGroupMetadata: async (gjid) => {
      const c = groupCache.get(gjid)
      return (c && Date.now() - c.t < 300000) ? c.data : undefined
    },
    autoConnect: false
  })
  const origGM = sock.groupMetadata.bind(sock)
  sock.groupMetadata = async (gjid) => {
    const c = groupCache.get(gjid)
    if (c && Date.now() - c.t < 300000) return c.data
    const data = await origGM(gjid)
    groupCache.set(gjid, { t: Date.now(), data })
    return data
  }

  const botState = { number, sock, status: 'connecting', settings, msgCache: new Map(), menuMsgs: new Map(), lastMenuChat: new Map(), pendingInput: new Map(), pendingChatInput: new Map(), startTime: Date.now() }
  activeBots.set(number, botState)
  sock.ev.on('creds.update', saveCreds)

  return new Promise((resolve, reject) => {
    let settled = false, requested = false
    const timeout = requestPair ? setTimeout(() => {
      if (!settled) {
        settled = true
        try { sock.end() } catch {}
        activeBots.delete(number)
        reject(new Error('Pair code timeout. Nawatha try karanna.'))
      }
    }, 25000) : null

    sock.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
      if (requestPair && qr && !state.creds.registered && !requested) {
        requested = true
        try {
          const code = await sock.requestPairingCode(number)
          addLog(`🔑 [${number}] Pair code generated`)
          if (!settled) { settled = true; clearTimeout(timeout); resolve(code) }
        } catch (err) {
          requested = false
          if (!settled) { settled = true; clearTimeout(timeout); activeBots.delete(number); reject(err) }
        }
      }
      if (connection === 'open') {
        if (botState.settings.presence === 'online') sock.sendPresenceUpdate('available').catch(() => {})
        botState.status = 'open'
        addLog(`✅ [${number}] Online (${botState.settings.botName})`)
        console.log(`✅ [${number}] Online!`)
        if (!settled) { settled = true; if (timeout) clearTimeout(timeout); resolve(null) }
      } else if (connection === 'close') {
        const sc = lastDisconnect?.error?.output?.statusCode
        botState.status = 'closed'
        addLog(`⚠️ [${number}] Closed (${sc})`)
        if (sc === DisconnectReason.loggedOut || sc === DisconnectReason.forbidden) {
          activeBots.delete(number)
          if (MONGO_URI) clearMongoAuth(number).catch(() => {})
          for (const f of ['creds.json']) try { fs.unlinkSync(path.join(dir, f)) } catch {}
          try { for (const f of fs.readdirSync(dir)) if (f.endsWith('.json') && !['settings.json','data.json','games.json'].includes(f)) fs.unlinkSync(path.join(dir, f)) } catch {}
          if (!settled) { settled = true; if (timeout) clearTimeout(timeout); reject(new Error('Logged out.')) }
        }
      }
    })

        sock.ev.on('call', async (calls) => {
      for (const call of calls) {
        if (call.status !== 'offer' || !botState.settings.antiCall || botState.settings.antiCall === 'off') continue
        try {
          await sock.rejectCall(call.id, call.from)
          if (botState.settings.antiCall === 'busy') {
            await sock.sendMessage(call.from, { text: '📵 Calls are automatically rejected. Please send a text message!' })
          }
          addLog(`📵 [${number}] Rejected call from +${call.from.split('@')[0]}`)
        } catch {}
      }
    })

    sock.ev.on('group-participants.update', async ({ id, participants, action }) => {
      groupCache.delete(id)
      try {
        if (action !== 'add' || !botState.settings.welcome) return
        const meta = await sock.groupMetadata(id)
        for (const p of participants) {
          const pJid = typeof p === 'string' ? p : p?.id
          if (pJid) await sock.sendMessage(id, { text: `👋 Welcome to *${meta.subject}*, @${pJid.split('@')[0]}! 🎉`, mentions: [pJid] })
        }
      } catch {}
    })

    sock.ev.on('messages.upsert', async ({ messages, type }) => {
      if (type !== 'notify') return
      const curSettings = botState.settings

      await Promise.allSettled(messages.map(async (m) => {
        try {
          const jid = m.key.remoteJid
          if (!jid) return

          if (jid === 'status@broadcast') {
            if (m.key.fromMe || !m.key.participant || m.message?.protocolMessage) return
            if (curSettings.autoViewStatus) sock.readMessages([m.key]).catch(() => {})
            if (curSettings.autoReactStatus) {
              const em = ['❤️', '🔥', '⚡', '😍', '✨'][Math.floor(Math.random() * 5)]
              await sock.sendMessage('status@broadcast', { react: { text: em, key: m.key } }, { statusJidList: [m.key.participant] })
            }
            if (curSettings.statusReply && curSettings.statusReplyMsg) {
              const lastR = statusReplyCd.get(m.key.participant) || 0
              if (Date.now() - lastR > 21600000) {
                statusReplyCd.set(m.key.participant, Date.now())
                await sock.sendMessage(m.key.participant, { text: curSettings.statusReplyMsg }, { quoted: m }).catch(() => {})
              }
            }
            return
          }

          const content = normalizeMessageContent(m.message)
          if (!content) return

          const protoMsg = m.message?.editedMessage?.message?.protocolMessage || content.protocolMessage
          if (protoMsg?.type === 0) {
            if (curSettings.antiDelete && curSettings.antiDelete !== 'off' && !m.key.fromMe && sock.user?.id) {
              const cached = botState.msgCache.get(protoMsg.key?.id)
              if (cached) {
                const ownerJid = jidNormalizedUser(sock.user.id)
                const delTxt = `🗑️ *ANTI-DELETE (${curSettings.botName})*\n👤 +${(cached.sender || '').split('@')[0]} (${cached.pushName})\n📝 ${cached.text}`
                const scope = curSettings.antiDelete === true ? 'you' : curSettings.antiDelete
                if (scope === 'you' || scope === 'both') await sock.sendMessage(ownerJid, { text: delTxt })
                if ((scope === 'same' || scope === 'both') && cached.jid !== ownerJid) await sock.sendMessage(cached.jid, { text: delTxt })
                botState.msgCache.delete(protoMsg.key?.id)
              }
            }
            return
          }

          if (protoMsg?.type === 14) {
            if (curSettings.antiEdit && !m.key.fromMe && sock.user?.id) {
              const cached = botState.msgCache.get(protoMsg.key?.id)
              const nc = normalizeMessageContent(protoMsg.editedMessage)
              const newTxt = nc?.conversation || nc?.extendedTextMessage?.text || nc?.imageMessage?.caption || ''
              if (cached && newTxt) {
                const ownerJid = jidNormalizedUser(sock.user.id)
                await sock.sendMessage(ownerJid, {
                  text: `✏️ *ANTI-EDIT (${curSettings.botName})*\n👤 +${(cached.sender || '').split('@')[0]}\n📌 *Before:* ${cached.text}\n✏️ *After:* ${newTxt}`
                })
                cached.text = newTxt
              }
            }
            return
          }

          // Handle Configure button selection
          const nfParams = content.interactiveResponseMessage?.nativeFlowResponseMessage?.paramsJson
          let selId = content.listResponseMessage?.singleSelectReply?.selectedRowId || ''
          if (!selId && nfParams) {
            try { selId = JSON.parse(nfParams).id || '' } catch {}
          }
          if (selId.startsWith('cfg:') && Boolean(m.key.fromMe)) {
            await handleConfigSelection({ sock, m, jid, selId, curSettings, saveUserSettings, number, botState })
            return
          }
          if (selId.startsWith('menu:')) {
            const pickId = selId.split(':')[1]
            if (!(curSettings.mode === 'private' && !Boolean(m.key.fromMe))) {
              await handleCommand({
                sock, m, jid, content, cmd: pickId === '0' ? 'menu' : 'submenu', args: [pickId], fullArg: pickId,
                prefix: curSettings.prefix || '.', isOwner: Boolean(m.key.fromMe), isGroup: jid.endsWith('@g.us'),
                curSettings, saveUserSettings, number, botState, activeBots, TMP_DIR, logger, startSession, PORT
              })
            }
            return
          }

          // Pending Rename / SetImg reply handler
          const qIdPending = content.extendedTextMessage?.contextInfo?.stanzaId || content.imageMessage?.contextInfo?.stanzaId
          const chatPend = botState.pendingChatInput.get(jid)
          const waitImg = chatPend && (Date.now() - chatPend.time < 90000) && chatPend.type === 'setimg' && content.imageMessage
          if (Boolean(m.key.fromMe) && ((qIdPending && botState.pendingInput.has(qIdPending)) || waitImg)) {
            const pType = (qIdPending && botState.pendingInput.get(qIdPending)) || 'setimg'
            const done = await handlePendingConfigInput({ sock, m, jid, content, type: pType, curSettings, saveUserSettings, number, logger })
            if (done) {
              if (qIdPending) botState.pendingInput.delete(qIdPending)
              botState.pendingChatInput.delete(jid)
            }
            return
          }



          const text = content.conversation || content.extendedTextMessage?.text || content.imageMessage?.caption || content.videoMessage?.caption || ''
          if (text && m.key.id && !m.key.fromMe) {
            botState.msgCache.set(m.key.id, { jid, sender: m.key.participant || jid, pushName: m.pushName || 'User', text })
            if (botState.msgCache.size > 300) botState.msgCache.delete(botState.msgCache.keys().next().value)
          }

          const isOwner = Boolean(m.key.fromMe)
          const isGroup = jid.endsWith('@g.us')
          const body = text.trim()
          const prefix = curSettings.prefix || '.'

          if (isGroup && curSettings.antiLink && !isOwner && /(https?:\/\/|chat\.whatsapp\.com\/)/i.test(body)) {
            try {
              const sender = m.key.participant || jid
              const meta = await sock.groupMetadata(jid)
              if (!meta.participants.find(p => p.id === sender)?.admin) {
                await sock.sendMessage(jid, { delete: m.key })
                await sock.sendMessage(jid, { text: `🛡️ *Anti-Link:* @${sender.split('@')[0]}, links danna epa!`, mentions: [sender] })
                return
              }
            } catch {}
          }

          const isSelfChat = sock.user?.id && jid === jidNormalizedUser(sock.user.id)
          if (body && !body.startsWith(prefix)) {
            const voiced = await checkAutoVoice({ sock, m, jid, body, isGroup, isOwner, isSelfChat, curSettings, number })
            if (voiced) return
          }

          if (!isGroup && !isOwner && curSettings.autoReply && !body.startsWith(prefix)) {
            const low = body.toLowerCase()
            if (['hi', 'hello', 'hey'].includes(low)) { await sock.sendMessage(jid, { text: `👋 Hi! *${curSettings.botName}* online. (${prefix}menu)` }, { quoted: m }); return }
            if (low === 'gm') { await sock.sendMessage(jid, { text: '☀️ Good Morning!' }, { quoted: m }); return }
            if (low === 'gn') { await sock.sendMessage(jid, { text: '🌙 Good Night!' }, { quoted: m }); return }
          }

                    if (/^(?:1[0-5]|[0-9])$/.test(body)) {
            const qId = content?.extendedTextMessage?.contextInfo?.stanzaId
            const isMenuReply = qId && botState.menuMsgs.has(qId)
            const recentMenu = !isGroup && (Date.now() - (botState.lastMenuChat.get(jid) || 0) < 60000)
            if ((isMenuReply || recentMenu) && !(curSettings.mode === 'private' && !isOwner)) {
              const subCmd = body === '0' ? 'menu' : 'submenu'
              await handleCommand({
                sock, m, jid, content, cmd: subCmd, args: [body], fullArg: body, prefix,
                isOwner, isGroup, curSettings, saveUserSettings,
                number, botState, activeBots, TMP_DIR, logger, startSession, PORT
              })
              return
            }
          }

          if (!isGroup && !isOwner && !body.startsWith(prefix) && body) {
            const low = body.toLowerCase()
            const customHit = (curSettings.customReplies || []).find(r => r.trigger && low.includes(r.trigger.toLowerCase()))
            if (customHit) {
              await sock.sendMessage(jid, { text: customHit.reply }, { quoted: m })
              return
            }
            if (curSettings.aiChat && (curSettings.geminiKey || process.env.GEMINI_API_KEY)) {
              const lastAi = aiCooldown.get(jid) || 0
              if (Date.now() - lastAi > 4000) {
                aiCooldown.set(jid, Date.now())
                try {
                  const ans = await askGemini(curSettings.geminiKey || process.env.GEMINI_API_KEY, body)
                  await sock.sendMessage(jid, { text: ans }, { quoted: m })
                  return
                } catch {}
              }
            }
          }

          if (!body.startsWith(prefix)) return
          const args = body.slice(prefix.length).trim().split(/\s+/)
          const cmd = args.shift().toLowerCase()
          const fullArg = args.join(' ').trim()
          if (curSettings.mode === 'private' && !isOwner) return
          if (curSettings.mode === 'inbox' && isGroup && !isOwner) return
          if (curSettings.mode === 'groups' && !isGroup && !isOwner) return
          if (curSettings.cmdReact) sock.sendMessage(jid, { react: { text: curSettings.cmdReactEmoji || '⚡', key: m.key } }).catch(() => {})
          if (curSettings.presence === 'typing') sock.sendPresenceUpdate('composing', jid).catch(() => {})
          if (curSettings.presence === 'recording') sock.sendPresenceUpdate('recording', jid).catch(() => {})

          addLog(`📩 [${number}] ${prefix}${cmd}`)
          await handleCommand({
            sock, m, jid, content, cmd, args, fullArg, prefix,
            isOwner, isGroup, curSettings, saveUserSettings,
            number, botState, activeBots, TMP_DIR, logger, startSession, PORT
          })
        } catch (err) {
          console.error(`[${number}]`, err.message)
        }
      }))
    })

    sock.connect().catch((err) => { if (!settled) { settled = true; if (timeout) clearTimeout(timeout); reject(err) } })
  })
}

app.get('/api/banner', (req, res) => {
  try {
    for (const num of fs.readdirSync(SESSIONS_DIR)) {
      const bp = path.join(SESSIONS_DIR, num, 'banner.jpg')
      if (fs.existsSync(bp)) return res.sendFile(path.resolve(bp))
    }
  } catch {}
  res.status(404).end()
})

app.get('/api/bots', (req, res) => {
  let onlineCount = 0
  const bots = []
  for (const b of activeBots.values()) {
    if (b.status === 'open') onlineCount++
    bots.push({ number: b.number, status: b.status, botName: b.settings.botName })
  }
  res.json({ onlineCount, bots })
})
app.get('/api/logs', (req, res) => res.json({ logs: activityLogs }))

app.post('/api/pair', async (req, res) => {
  const number = cleanNum(req.body?.number)
  if (number.length < 10 || number.length > 15) return res.json({ ok: false, error: 'Hari WhatsApp number ekak denna.' })

  const old = activeBots.get(number)
  if (old) {
    try { old.sock.ev.removeAllListeners(); old.sock.end() } catch {}
    activeBots.delete(number)
  }

  // Clear old auth keys so fresh Pair Code ALWAYS works, keeping settings & banner safe!
  if (MONGO_URI) await clearMongoAuth(number).catch(() => {})
  const dir = sessionPath(number)
  if (fs.existsSync(dir)) {
    try {
      for (const f of fs.readdirSync(dir)) {
        if (f.endsWith('.json') && !['settings.json', 'data.json', 'games.json'].includes(f)) {
          fs.unlinkSync(path.join(dir, f))
        }
      }
    } catch {}
  }

  try { res.json({ ok: true, number, code: await startSession(number, true) }) }
  catch (e) { res.json({ ok: false, error: e.message }) }
})

app.get('/api/status/:number', (req, res) => res.json({ status: activeBots.get(cleanNum(req.params.number))?.status || 'offline' }))
function checkPin(req, num) {
  const b = activeBots.get(num)
  const cur = b ? b.settings : loadUserSettings(num)
  if (!cur.adminPin) return true
  const given = String(req.headers['x-admin-pin'] || req.body?.pin || '').trim()
  return given === cur.adminPin
}

app.get('/api/settings/:number', (req, res) => {
  const num = cleanNum(req.params.number)
  if (!fs.existsSync(sessionPath(num))) return res.json({ ok: false, error: 'Pair karala naha.' })
  if (!checkPin(req, num)) return res.json({ ok: false, locked: true, error: 'Admin PIN required 🔐' })
  const b = activeBots.get(num)
  res.json({ ok: true, status: b?.status || 'offline', settings: b ? b.settings : loadUserSettings(num) })
})
app.post('/api/settings/:number', (req, res) => {
  const num = cleanNum(req.params.number)
  if (!fs.existsSync(sessionPath(num))) return res.json({ ok: false, error: 'Number eka naha.' })
  if (!checkPin(req, num)) return res.json({ ok: false, locked: true, error: 'Wrong Admin PIN 🔐' })
  const b = activeBots.get(num)
  const cur = b ? b.settings : loadUserSettings(num)
  Object.assign(cur, {
    botName: String(req.body.botName || 'CRASH DELTA').trim().slice(0, 30) || 'CRASH DELTA',
    prefix: String(req.body.prefix || '.').trim().slice(0, 2) || '.',
    autoViewStatus: Boolean(req.body.autoViewStatus),
    autoReactStatus: Boolean(req.body.autoReactStatus),
    antiDelete: Boolean(req.body.antiDelete),
    antiEdit: Boolean(req.body.antiEdit),
    autoReply: Boolean(req.body.autoReply),
    welcome: Boolean(req.body.welcome),
    antiLink: Boolean(req.body.antiLink),
    mode: req.body.mode === 'private' ? 'private' : 'public',
    aiChat: Boolean(req.body.aiChat),
    geminiKey: String(req.body.geminiKey || '').trim(),
    adminPin: req.body.adminPin !== undefined ? String(req.body.adminPin || '').trim().slice(0, 12) : cur.adminPin
  })
  saveUserSettings(num, cur)
  res.json({ ok: true })
})
app.post('/api/replies/:number', (req, res) => {
  const num = cleanNum(req.params.number)
  if (!fs.existsSync(sessionPath(num))) return res.json({ ok: false, error: 'Number eka naha.' })
  if (!checkPin(req, num)) return res.json({ ok: false, locked: true, error: 'Wrong Admin PIN 🔐' })
  const b = activeBots.get(num)
  const cur = b ? b.settings : loadUserSettings(num)
  cur.customReplies = Array.isArray(req.body.customReplies) ? req.body.customReplies.slice(0, 50) : []
  saveUserSettings(num, cur)
  addLog(`🤖 [${num}] Custom replies updated (${cur.customReplies.length})`)
  res.json({ ok: true })
})

app.post('/api/send/:number', async (req, res) => {
  const num = cleanNum(req.params.number)
  if (!checkPin(req, num)) return res.json({ ok: false, locked: true, error: 'Wrong Admin PIN 🔐' })
  const b = activeBots.get(num)
  if (!b || b.status !== 'open') return res.json({ ok: false, error: 'Bot online naha.' })
  const rawTo = String(req.body?.to || '').trim(), text = String(req.body?.text || '').trim()
  if (!rawTo || !text) return res.json({ ok: false, error: 'Number & message denna.' })
  const target = rawTo.includes('@g.us') ? rawTo : cleanNum(rawTo) + '@s.whatsapp.net'
  try { await b.sock.sendMessage(target, { text }); addLog(`📤 [${num}] Web msg to ${rawTo}`); res.json({ ok: true }) }
  catch (e) { res.json({ ok: false, error: e.message }) }
})


app.post('/api/banner/:number', (req, res) => {
  const num = cleanNum(req.params.number)
  if (!fs.existsSync(sessionPath(num))) return res.json({ ok: false, error: 'Number eka naha.' })
  if (!checkPin(req, num)) return res.json({ ok: false, locked: true, error: 'Wrong Admin PIN 🔐' })
  const raw = String(req.body?.imageBase64 || '')
  const b64 = raw.replace(/^data:image\/\w+;base64,/, '')
  if (!b64) return res.json({ ok: false, error: 'Image eka danna.' })
  fs.writeFileSync(path.join(sessionPath(num), 'banner.jpg'), Buffer.from(b64, 'base64'))
  clearBannerCache(num)
  addLog(`🖼️ [${num}] Banner uploaded via Web`)
  res.json({ ok: true })
})

app.get('/api/voices/:number', (req, res) => {
  const num = cleanNum(req.params.number)
  if (!checkPin(req, num)) return res.json({ ok: false, locked: true, error: 'Admin PIN required 🔐' })
  const vf = path.join(sessionPath(num), 'voices', 'index.json')
  try { return res.json({ ok: true, voices: fs.existsSync(vf) ? Object.keys(JSON.parse(fs.readFileSync(vf, 'utf8'))) : [] }) }
  catch { return res.json({ ok: true, voices: [] }) }
})

app.post('/api/voices/:number', async (req, res) => {
  const num = cleanNum(req.params.number)
  if (!fs.existsSync(sessionPath(num))) return res.json({ ok: false, error: 'Number eka naha.' })
  if (!checkPin(req, num)) return res.json({ ok: false, locked: true, error: 'Wrong Admin PIN 🔐' })
  const key = String(req.body?.keyword || '').trim().toLowerCase()
  const text = String(req.body?.text || '').trim().slice(0, 400)
  if (!key || !text) return res.json({ ok: false, error: 'Keyword saha text denna.' })
  const vDir = path.join(sessionPath(num), 'voices')
  fs.mkdirSync(vDir, { recursive: true })
  const ts = Date.now(), tmpMp3 = path.join(TMP_DIR, `wv_${ts}.mp3`), outName = `wv_${ts}.ogg`, outOgg = path.join(vDir, outName)
  const voice = /[\u0D80-\u0DFF]/.test(text) ? 'si-LK-SameeraNeural' : (/[\u0B80-\u0BFF]/.test(text) ? 'ta-LK-KumarNeural' : 'en-US-BrianNeural')
  try {
    await synthEdgeVoice(voice, text, tmpMp3)
    await execFileAsync(FFMPEG_BIN, ['-y', '-i', tmpMp3, '-vn', '-c:a', 'libopus', '-b:a', '48k', outOgg], { timeout: 45000 })
    const vf = path.join(vDir, 'index.json')
    const map = fs.existsSync(vf) ? JSON.parse(fs.readFileSync(vf, 'utf8')) : {}
    if (map[key]) try { fs.unlinkSync(path.join(vDir, map[key])) } catch {}
    map[key] = outName
    fs.writeFileSync(vf, JSON.stringify(map, null, 2))
    addLog(`🎙️ [${num}] Web Auto-Voice added: ${key}`)
    res.json({ ok: true })
  } catch (e) { res.json({ ok: false, error: e.message }) }
  finally { try { fs.unlinkSync(tmpMp3) } catch {} }
})

app.delete('/api/voices/:number/:key', (req, res) => {
  const num = cleanNum(req.params.number), key = decodeURIComponent(req.params.key).toLowerCase()
  if (!checkPin(req, num)) return res.json({ ok: false, locked: true, error: 'Wrong Admin PIN 🔐' })
  const vDir = path.join(sessionPath(num), 'voices'), vf = path.join(vDir, 'index.json')
  try {
    const map = JSON.parse(fs.readFileSync(vf, 'utf8'))
    if (map[key]) { try { fs.unlinkSync(path.join(vDir, map[key])) } catch {} delete map[key]; fs.writeFileSync(vf, JSON.stringify(map, null, 2)) }
  } catch {}
  res.json({ ok: true })
})

app.post('/api/logout/:number', async (req, res) => {
  const num = cleanNum(req.params.number)
  if (!checkPin(req, num)) return res.json({ ok: false, locked: true, error: 'Wrong Admin PIN 🔐' })
  const b = activeBots.get(num)
  if (b) { try { await b.sock.logout() } catch {} try { await b.sock.end() } catch {} activeBots.delete(num) }
  if (MONGO_URI) await clearMongoAuth(num).catch(() => {})
  try { for (const f of fs.readdirSync(sessionPath(num))) if (f.endsWith('.json') && !['settings.json','data.json','games.json'].includes(f)) fs.unlinkSync(path.join(sessionPath(num), f)) } catch {}
  res.json({ ok: true })
})


setInterval(() => {
  try {
    for (const f of fs.readdirSync(TMP_DIR)) {
      const fp = path.join(TMP_DIR, f)
      if (Date.now() - fs.statSync(fp).mtimeMs > 600000) fs.unlinkSync(fp)
    }
  } catch {}
}, 600000)

app.listen(PORT, async () => {
  ensureCloudBins().catch(() => {})
  ensureYtDlp().catch(() => {})
  if (MONGO_URI) {
    await initMongo(MONGO_URI)
    mongoSettingsMap = await loadAllMongoSettings(defaultSettings)
    const nums = await getRegisteredMongoNumbers()
    for (const num of nums) startSession(num, false).catch(() => {})
  } else {
    for (const num of fs.readdirSync(SESSIONS_DIR)) {
      if (fs.existsSync(path.join(SESSIONS_DIR, num, 'creds.json'))) startSession(num, false).catch(() => {})
    }
  }
  addLog(`🌐 CRASH DELTA Pair Site running on port ${PORT}`)
  console.log(`\n🌐 CRASH DELTA Pair Site: http://localhost:${PORT}/crash_delta`)
})
