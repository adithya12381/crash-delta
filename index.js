import makeWASocket, {
  DisconnectReason,
  useMultiFileAuthState,
  makeCacheableSignalKeyStore,
  normalizeMessageContent,
  downloadMediaMessage,
  jidNormalizedUser,
  Browsers
} from 'baileys'
import P from 'pino'
import readline from 'readline'
import fs from 'fs'
import os from 'os'

const logger = P({ level: 'silent' })
const startTime = Date.now()
const SETTINGS_FILE = './settings.json'

const defaultSettings = {
  botName: 'CRASH DELTA',
  mode: 'public',
  autoViewStatus: true,
  autoReactStatus: false,
  antiDelete: true
}

function loadSettings() {
  try {
    if (fs.existsSync(SETTINGS_FILE)) {
      return { ...defaultSettings, ...JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8')) }
    }
  } catch {}
  fs.writeFileSync(SETTINGS_FILE, JSON.stringify(defaultSettings, null, 2))
  return { ...defaultSettings }
}

function saveSettings(data) {
  fs.writeFileSync(SETTINGS_FILE, JSON.stringify(data, null, 2))
}

let settings = loadSettings()
const msgCache = new Map()

function formatUptime(ms) {
  const sec = Math.floor(ms / 1000)
  const d = Math.floor(sec / 86400)
  const h = Math.floor((sec % 86400) / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = sec % 60
  return `${d > 0 ? d + 'd ' : ''}${h}h ${m}m ${s}s`
}

function askQuestion(query) {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout
  })
  return new Promise((resolve) =>
    rl.question(query, (ans) => {
      rl.close()
      resolve(ans)
    })
  )
}

async function startBot() {
  const { state, saveCreds } = await useMultiFileAuthState('session')

  let phoneNumber = ''
  if (!state.creds.registered) {
    const input = await askQuestion('📱 WhatsApp number eka denna (Uda: 94771234567): ')
    phoneNumber = input.replace(/[^0-9]/g, '')
    if (!phoneNumber) {
      console.log('❌ Valid number ekak dunne naha.')
      process.exit(1)
    }
  }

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

  sock.ev.on('creds.update', saveCreds)

  let requested = false
  sock.ev.on('connection.update', async ({ connection, lastDisconnect, qr }) => {
    if (qr && !state.creds.registered && !requested) {
      requested = true
      try {
        const code = await sock.requestPairingCode(phoneNumber)
        console.log('\n==============================')
        console.log('🔑 Oyage Pair Code eka:', code)
        console.log('==============================\n')
      } catch (err) {
        requested = false
        console.error('❌ Pair Code error:', err.message)
      }
    }

    if (connection === 'open') {
      console.log('✅ Crash Delta v2.0 Online! 🚀')
    } else if (connection === 'close') {
      const statusCode = lastDisconnect?.error?.output?.statusCode
      console.log('⚠️ Connection closed. Code:', statusCode)
      if (statusCode === DisconnectReason.loggedOut) {
        console.log('🔒 Log out una. "rm -rf session" gahala nawatha run karanna.')
      }
    }
  })

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return

    for (const m of messages) {
      try {
        const jid = m.key.remoteJid
        if (!jid) continue

        // 1. Auto Status View & React
        if (jid === 'status@broadcast') {
          if (m.key.fromMe || !m.key.participant || m.message?.protocolMessage) continue
          if (settings.autoViewStatus) {
            await sock.readMessages([m.key])
          }
          if (settings.autoReactStatus) {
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

        // 2. Anti-Delete Listener
        if (content.protocolMessage?.type === 0) {
          if (settings.antiDelete && !m.key.fromMe && sock.user?.id) {
            const delId = content.protocolMessage.key?.id
            const cached = msgCache.get(delId)
            if (cached) {
              const ownerJid = jidNormalizedUser(sock.user.id)
              const senderNum = (cached.sender || '').split('@')[0]
              const alertText =
                `🗑️ *ANTI-DELETE DETECTED*\n\n` +
                `👤 *Sender:* +${senderNum} (${cached.pushName})\n` +
                `💬 *Chat:* ${cached.jid.endsWith('@g.us') ? 'Group Chat' : 'Private Chat'}\n` +
                `📝 *Message:*\n${cached.text}`
              await sock.sendMessage(ownerJid, { text: alertText })
              msgCache.delete(delId)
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

        // Save recent messages for Anti-Delete
        if (text && m.key.id && !m.key.fromMe) {
          msgCache.set(m.key.id, {
            jid,
            sender: m.key.participant || jid,
            pushName: m.pushName || 'Unknown',
            text
          })
          if (msgCache.size > 500) {
            const firstKey = msgCache.keys().next().value
            msgCache.delete(firstKey)
          }
        }

        const body = text.trim()
        if (!body.startsWith('.')) continue

        const args = body.slice(1).trim().split(/\s+/)
        const cmd = args.shift().toLowerCase()
        const fullArg = args.join(' ').trim()
        const isOwner = Boolean(m.key.fromMe)
        const isGroup = jid.endsWith('@g.us')

        if (settings.mode === 'private' && !isOwner) continue

        if (cmd === 'menu' || cmd === 'help') {
          const menuText =
            `⚡ *${settings.botName} v2.0* ⚡\n\n` +
            `📌 *Mode:* ${settings.mode.toUpperCase()}\n` +
            `⏱️ *Uptime:* ${formatUptime(Date.now() - startTime)}\n\n` +
            `🛠️ *General Commands*\n` +
            `• *.ping* - Bot speed eka balanna\n` +
            `• *.alive* - System details & uptime\n` +
            `• *.vv* - ViewOnce media save karanna (reply)\n` +
            `• *.jid* - Chat ID eka balanna\n\n` +
            `👥 *Group Commands*\n` +
            `• *.tagall <msg>* - Hamotama mention karanna\n\n` +
            `⚙️ *Owner Settings*\n` +
            `• *.settings* - Dan thiyena settings balanna\n` +
            `• *.autoview on/off* - Auto Status View\n` +
            `• *.autoreact on/off* - Auto Status React\n` +
            `• *.antidelete on/off* - Delete msg allanna\n` +
            `• *.mode public/private* - Bot access mode`
          await sock.sendMessage(jid, { text: menuText }, { quoted: m })
        }

        else if (cmd === 'ping') {
          const t0 = Date.now()
          const sent = await sock.sendMessage(jid, { text: '⚡ Checking speed...' }, { quoted: m })
          const ms = Date.now() - t0
          await sock.sendMessage(
            jid,
            { text: `⚡ *${settings.botName} Online!*\n🚀 Speed: *${ms} ms*`, edit: sent.key }
          )
        }

        else if (cmd === 'alive') {
          const ramUsed = (process.memoryUsage().rss / 1024 / 1024).toFixed(1)
          const aliveText =
            `🤖 *${settings.botName} IS ALIVE!* 🔥\n\n` +
            `⏱️ *Uptime:* ${formatUptime(Date.now() - startTime)}\n` +
            `💾 *RAM:* ${ramUsed} MB\n` +
            `📱 *Platform:* ${os.platform()} (${process.version})\n` +
            `🔒 *Mode:* ${settings.mode}\n` +
            `👁️ *Auto Status:* ${settings.autoViewStatus ? 'ON ✅' : 'OFF ❌'}\n` +
            `🗑️ *Anti Delete:* ${settings.antiDelete ? 'ON ✅' : 'OFF ❌'}`
          await sock.sendMessage(jid, { text: aliveText }, { quoted: m })
        }

        else if (cmd === 'jid') {
          await sock.sendMessage(jid, { text: `🆔 *Chat JID:*\n\`${jid}\`` }, { quoted: m })
        }

        else if (cmd === 'vv') {
          const ctx = content.extendedTextMessage?.contextInfo
          const quotedRaw = ctx?.quotedMessage
          if (!quotedRaw) {
            await sock.sendMessage(jid, { text: '❌ ViewOnce photo/video ekakata reply karala *.vv* gahanna.' }, { quoted: m })
            continue
          }
          const quotedContent = normalizeMessageContent(quotedRaw)
          const mediaMsg = {
            key: {
              remoteJid: jid,
              id: ctx.stanzaId,
              participant: ctx.participant || undefined
            },
            message: quotedContent
          }
          if (quotedContent?.imageMessage) {
            const buf = await downloadMediaMessage(mediaMsg, 'buffer', {}, { logger, reuploadRequest: sock.updateMediaMessage })
            await sock.sendMessage(jid, { image: buf, caption: quotedContent.imageMessage.caption || '🔓 *Crash Delta ViewOnce*' }, { quoted: m })
          } else if (quotedContent?.videoMessage) {
            const buf = await downloadMediaMessage(mediaMsg, 'buffer', {}, { logger, reuploadRequest: sock.updateMediaMessage })
            await sock.sendMessage(jid, { video: buf, caption: quotedContent.videoMessage.caption || '🔓 *Crash Delta ViewOnce*' }, { quoted: m })
          } else if (quotedContent?.audioMessage) {
            const buf = await downloadMediaMessage(mediaMsg, 'buffer', {}, { logger, reuploadRequest: sock.updateMediaMessage })
            await sock.sendMessage(jid, { audio: buf, mimetype: 'audio/mp4', ptt: Boolean(quotedContent.audioMessage.ptt) }, { quoted: m })
          } else {
            await sock.sendMessage(jid, { text: '❌ Reply karapu message eka photo, video ho voice ekak nowei.' }, { quoted: m })
          }
        }

        else if (cmd === 'tagall') {
          if (!isGroup) {
            await sock.sendMessage(jid, { text: '❌ Me command eka Group ekak athule witharai wada karanne.' }, { quoted: m })
            continue
          }
          if (!isOwner) {
            await sock.sendMessage(jid, { text: '🔒 Owner ta witharai meka pawichchi karanna puluwan.' }, { quoted: m })
            continue
          }
          const meta = await sock.groupMetadata(jid)
          const mentions = meta.participants.map((p) => p.id)
          let tagMsg = `📢 *${fullArg || 'Attention Everyone!'}*\n\n`
          for (const p of meta.participants) {
            tagMsg += `• @${p.id.split('@')[0]}\n`
          }
          await sock.sendMessage(jid, { text: tagMsg, mentions }, { quoted: m })
        }

        else if (cmd === 'settings') {
          if (!isOwner) continue
          const stText =
            `⚙️ *${settings.botName} SETTINGS*\n\n` +
            `• *Mode:* ${settings.mode}\n` +
            `• *Auto View Status:* ${settings.autoViewStatus ? 'ON ✅' : 'OFF ❌'}\n` +
            `• *Auto React Status:* ${settings.autoReactStatus ? 'ON ✅' : 'OFF ❌'}\n` +
            `• *Anti-Delete:* ${settings.antiDelete ? 'ON ✅' : 'OFF ❌'}\n\n` +
            `👉 Wenas karanna: *.autoview on/off*, *.autoreact on/off*, *.antidelete on/off*, *.mode public/private*`
          await sock.sendMessage(jid, { text: stText }, { quoted: m })
        }

        else if (cmd === 'autoview' || cmd === 'autoreact' || cmd === 'antidelete') {
          if (!isOwner) continue
          const val = args[0]?.toLowerCase()
          if (val !== 'on' && val !== 'off') {
            await sock.sendMessage(jid, { text: `👉 Hariyata gahanna: *.${cmd} on* ho *.${cmd} off*` }, { quoted: m })
            continue
          }
          const boolVal = val === 'on'
          if (cmd === 'autoview') settings.autoViewStatus = boolVal
          if (cmd === 'autoreact') settings.autoReactStatus = boolVal
          if (cmd === 'antidelete') settings.antiDelete = boolVal
          saveSettings(settings)
          await sock.sendMessage(jid, { text: `✅ *${cmd}* dan *${val.toUpperCase()}* kara!` }, { quoted: m })
        }

        else if (cmd === 'mode') {
          if (!isOwner) continue
          const val = args[0]?.toLowerCase()
          if (val !== 'public' && val !== 'private') {
            await sock.sendMessage(jid, { text: '👉 Hariyata gahanna: *.mode public* ho *.mode private*' }, { quoted: m })
            continue
          }
          settings.mode = val
          saveSettings(settings)
          await sock.sendMessage(jid, { text: `✅ Bot mode eka *${val.toUpperCase()}* kara!` }, { quoted: m })
        }

      } catch (err) {
        console.error('Message error:', err.message)
      }
    }
  })

  await sock.connect()
}

startBot().catch((err) => {
  console.error('❌ Error ekak awa:', err)
})
