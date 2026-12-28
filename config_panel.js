import { getBannerMedia, clearBannerCache } from './banner_cache.js'
import fs from 'fs'
import path from 'path'
import { generateWAMessageFromContent, prepareWAMessageMedia, proto } from 'baileys'

export async function sendSettingsPanel({ sock, m, jid, prefix, curSettings, number }) {
  const adStr = curSettings.antiDelete === false || curSettings.antiDelete === 'off'
    ? 'off'
    : (curSettings.antiDelete === true ? 'you' : curSettings.antiDelete)
  const bannerPath = path.join('./sessions', number, 'banner.jpg')

  const summary =
    `⚙️ *${curSettings.botName} • SETTINGS* ⚙️\n\n` +
    `• *Bot Name:* ${curSettings.botName}\n` +
    `• *Menu UI Style:* ${curSettings.uiMode === 'button' ? 'Interactive Buttons 🔘' : 'Number Reply 🔢'}\n` +
    `• *Bot Image:* ${fs.existsSync(bannerPath) ? 'SET 🖼️' : 'Default (None)'}\n` +
    `• *Prefix:* ${prefix}\n` +
    `• *Work Mode:* ${curSettings.mode}\n` +
    `• *Cmd React:* ${curSettings.cmdReact ? 'ON ⚡' : 'OFF'}\n` +
    `• *Presence:* ${curSettings.presence || 'normal'}\n` +
    `• *Anti-Call:* ${curSettings.antiCall || 'off'}\n` +
    `• *Auto Voice:* ${curSettings.autoVoice || 'off'}\n` +
    `• *Auto View Status:* ${curSettings.autoViewStatus ? 'ON' : 'OFF'}\n` +
    `• *Auto Like Status:* ${curSettings.autoReactStatus ? 'ON' : 'OFF'}\n` +
    `• *Anti-Delete:* ${adStr}\n` +
    `• *Anti-Edit:* ${curSettings.antiEdit ? 'ON' : 'OFF'}\n` +
    `• *AI Auto-Chat:* ${curSettings.aiChat ? 'ON' : 'OFF'}\n` +
    `• *Auto Reply:* ${curSettings.autoReply ? 'ON' : 'OFF'}\n` +
    `• *Group Welcome:* ${curSettings.welcome ? 'ON' : 'OFF'}\n` +
    `• *Group Anti-Link:* ${curSettings.antiLink ? 'ON' : 'OFF'}\n\n` +
    `👇 _Pahala *Configure* button eka obala settings maru karanna!_`

  const sections = [
    {
      title: '🎨 Bot Identity & Media',
      rows: [
        { title: '🔘 Menu UI: Interactive Buttons', description: 'Open .menu & sub-menus with buttons', id: 'cfg:uimode:button' },
        { title: '🔢 Menu UI: Number Reply (1-15)', description: 'Classic reply with numbers 1-15', id: 'cfg:uimode:number' },
        { title: '🤖 Rename Bot', description: 'Change your bot display name', id: 'cfg:rename:prompt' },
        { title: '🖼️ Set Bot Image (Banner)', description: 'Add banner photo to .settings & .menu', id: 'cfg:setimg:prompt' },
        { title: '🗑️ Remove Bot Image', description: 'Delete current bot banner photo', id: 'cfg:setimg:clear' }
      ]
    },
    {
      title: '🎙️ Auto Voice (Keyword Voice Notes)',
      rows: [
        { title: 'Auto Voice: Inbox Only', description: 'Send keyword voice notes in DM only', id: 'cfg:autovoice:inbox' },
        { title: 'Auto Voice: Groups Only', description: 'Send keyword voice notes in Groups only', id: 'cfg:autovoice:groups' },
        { title: 'Auto Voice: Both (Inbox + Groups)', description: 'Send keyword voice notes everywhere', id: 'cfg:autovoice:both' },
        { title: 'Auto Voice: OFF', description: 'Disable keyword voice replies', id: 'cfg:autovoice:off' },
        { title: '📋 Add / Manage Voice Keywords', description: 'How to add & delete voice replies', id: 'cfg:autovoice:help' }
      ]
    },
    {
      title: '🌐 Work Mode',
      rows: [
        { title: 'Work: Public', description: 'Everyone can use bot commands', id: 'cfg:mode:public' },
        { title: 'Work: Private (Owner)', description: 'Only owner can use bot', id: 'cfg:mode:private' },
        { title: 'Work: Inbox Only', description: 'Works in DM/Inbox only (ignores groups)', id: 'cfg:mode:inbox' },
        { title: 'Work: Groups Only', description: 'Works in Groups only (ignores DM)', id: 'cfg:mode:groups' }
      ]
    },
    {
      title: '⚡ Reactions & Presence',
      rows: [
        { title: 'Cmd React: ON ⚡', description: 'React with ⚡ on every command', id: 'cfg:cmdreact:on' },
        { title: 'Cmd React: OFF', description: 'Disable command emoji reaction', id: 'cfg:cmdreact:off' },
        { title: 'Presence: Always Online', description: 'Show online status continuously', id: 'cfg:presence:online' },
        { title: 'Presence: Auto Typing', description: 'Show typing... when replying', id: 'cfg:presence:typing' },
        { title: 'Presence: Auto Recording', description: 'Show recording audio...', id: 'cfg:presence:recording' },
        { title: 'Presence: Normal', description: 'Default WhatsApp presence', id: 'cfg:presence:normal' }
      ]
    },
    {
      title: '👁️ Status & Anti-Call',
      rows: [
        { title: 'Status View: ON / OFF', description: 'Toggle auto-view status', id: 'cfg:autoview:toggle' },
        { title: 'Status Like: ON / OFF', description: 'Toggle auto-react status', id: 'cfg:autoreact:toggle' },
        { title: 'Anti-Call: Auto Cut (Silent)', description: 'Automatically reject incoming calls', id: 'cfg:anticall:silent' },
        { title: 'Anti-Call: Cut + Busy Note', description: 'Reject call & send busy message', id: 'cfg:anticall:busy' },
        { title: 'Anti-Call: OFF', description: 'Allow incoming WhatsApp calls', id: 'cfg:anticall:off' }
      ]
    },
    {
      title: '🛡️ AI & Protection',
      rows: [
        { title: 'Anti-Delete -> You (Inbox)', description: 'Send deleted messages to your inbox', id: 'cfg:antidelete:you' },
        { title: 'Anti-Delete -> Same Chat', description: 'Send deleted messages in same chat', id: 'cfg:antidelete:same' },
        { title: 'Anti-Delete -> Both', description: 'Send to both same chat & your inbox', id: 'cfg:antidelete:both' },
        { title: 'Anti-Delete: OFF', description: 'Disable anti-delete', id: 'cfg:antidelete:off' },
        { title: 'Anti-Edit: ON / OFF', description: 'Toggle catching edited messages', id: 'cfg:antiedit:toggle' },
        { title: 'AI Auto-Chat: ON / OFF', description: 'Toggle Gemini AI chat in DM', id: 'cfg:aichat:toggle' },
        { title: 'Auto Reply: ON / OFF', description: 'Toggle hi/gm/gn text replies', id: 'cfg:autoreply:toggle' },
        { title: 'Group Welcome: ON / OFF', description: 'Toggle welcome msg for new members', id: 'cfg:welcome:toggle' },
        { title: 'Group Anti-Link: ON / OFF', description: 'Toggle auto-delete links in groups', id: 'cfg:antilink:toggle' }
      ]
    }
  ]

  try {
    let headerObj = { title: `⚡ ${curSettings.botName} SETTINGS`, hasMediaAttachment: false }
    if (fs.existsSync(bannerPath)) {
      try {
        const media = await getBannerMedia(number, sock)
        headerObj = { title: `⚡ ${curSettings.botName} SETTINGS`, hasMediaAttachment: true, imageMessage: media.imageMessage }
      } catch {}
    }

    const msg = generateWAMessageFromContent(jid, {
      viewOnceMessage: {
        message: {
          messageContextInfo: { deviceListMetadata: {}, deviceListMetadataVersion: 2 },
          interactiveMessage: proto.Message.InteractiveMessage.create({
            header: proto.Message.InteractiveMessage.Header.create(headerObj),
            body: proto.Message.InteractiveMessage.Body.create({ text: summary }),
            footer: proto.Message.InteractiveMessage.Footer.create({ text: `CRASH DELTA PRO • +${number}` }),
            nativeFlowMessage: proto.Message.InteractiveMessage.NativeFlowMessage.create({
              buttons: [{
                name: 'single_select',
                buttonParamsJson: JSON.stringify({ title: '⚙️ Configure', sections })
              }]
            })
          })
        }
      }
    }, { quoted: m, userJid: sock.user.id })

    await sock.relayMessage(jid, msg.message, {
      messageId: msg.key.id,
      additionalNodes: [{
        tag: 'biz',
        attrs: {},
        content: [{
          tag: 'interactive',
          attrs: { type: 'native_flow', v: '1' },
          content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }]
        }]
      }]
    })
  } catch {
    await sock.sendMessage(jid, { text: summary }, { quoted: m })
  }
}

export async function handleConfigSelection({ sock, m, jid, selId, curSettings, saveUserSettings, number, botState }) {
  const [, key, val] = selId.split(':')
  const p = curSettings.prefix || '.'

  if (key === 'rename' && val === 'prompt') {
    const sent = await sock.sendMessage(jid, {
      text: `✏️ *BOT RENAME*\n\nMe message ekata *Reply* karala aluth Bot Name eka ewanna!\n*(Ho \`${p}setname Hunter Bot\` gahanna)*`
    }, { quoted: m })
    if (sent?.key?.id) botState.pendingInput.set(sent.key.id, 'rename')
    return
  }

  if (key === 'setimg' && val === 'prompt') {
    const sent = await sock.sendMessage(jid, {
      text: `🖼️ *SET BOT IMAGE*\n\nMe message ekata *Reply* karala Photo ekak ewanna!\n*(Ho photo ekakata reply karala \`${p}setimg\` gahanna)*`
    }, { quoted: m })
    if (sent?.key?.id) botState.pendingInput.set(sent.key.id, 'setimg')
    botState.pendingChatInput.set(jid, { type: 'setimg', time: Date.now() })
    return
  }

  if (key === 'setimg' && val === 'clear') {
    const bp = path.join('./sessions', number, 'banner.jpg')
    try { fs.unlinkSync(bp) } catch {}
    clearBannerCache(number)
    return sock.sendMessage(jid, { text: `⚡ *CONFIG • UPDATED* ⚡\n\n🔑 *KEY:* BOT_IMAGE\n🏷️ *Value:* removed` }, { quoted: m })
  }

  if (key === 'autovoice' && val === 'help') {
    return sock.sendMessage(jid, {
      text:
        `🎙️ *AUTO VOICE MANAGER*\n\n` +
        `1️⃣ *Voice note ekakin danna:*\n   Voice note/MP3 ekakata reply karala *${p}addvoice hi* gahanna.\n\n` +
        `2️⃣ *Sinhala/English Text ekakin human voice hadanna:*\n   *${p}addvoice hi | හලෝ, කොහොමද ඔයාට?*\n\n` +
        `3️⃣ *List & Delete:*\n   *${p}voices* (balanna) | *${p}delvoice hi* (makanna)`
    }, { quoted: m })
  }

  let labelKey = key.toUpperCase()
  let newVal = val

  if (key === 'uimode') { curSettings.uiMode = val; labelKey = 'MENU_UI' }
  else if (key === 'mode') { curSettings.mode = val; labelKey = 'WORK_TYPE' }
  else if (key === 'cmdreact') { curSettings.cmdReact = val === 'on'; labelKey = 'CMD_REACT' }
  else if (key === 'presence') { curSettings.presence = val; labelKey = 'PRESENCE' }
  else if (key === 'anticall') { curSettings.antiCall = val; labelKey = 'ANTI_CALL' }
  else if (key === 'autovoice') { curSettings.autoVoice = val; labelKey = 'AUTO_VOICE' }
  else if (key === 'antidelete') { curSettings.antiDelete = val === 'off' ? false : val; labelKey = 'ANTI_DELETE' }
  else if (key === 'autoview') { curSettings.autoViewStatus = !curSettings.autoViewStatus; newVal = curSettings.autoViewStatus ? 'on' : 'off'; labelKey = 'STATUS_VIEW' }
  else if (key === 'autoreact') { curSettings.autoReactStatus = !curSettings.autoReactStatus; newVal = curSettings.autoReactStatus ? 'on' : 'off'; labelKey = 'STATUS_LIKE' }
  else if (key === 'antiedit') { curSettings.antiEdit = !curSettings.antiEdit; newVal = curSettings.antiEdit ? 'on' : 'off'; labelKey = 'ANTI_EDIT' }
  else if (key === 'aichat') { curSettings.aiChat = !curSettings.aiChat; newVal = curSettings.aiChat ? 'on' : 'off'; labelKey = 'AI_CHAT' }
  else if (key === 'autoreply') { curSettings.autoReply = !curSettings.autoReply; newVal = curSettings.autoReply ? 'on' : 'off'; labelKey = 'AUTO_REPLY' }
  else if (key === 'welcome') { curSettings.welcome = !curSettings.welcome; newVal = curSettings.welcome ? 'on' : 'off'; labelKey = 'WELCOME' }
  else if (key === 'antilink') { curSettings.antiLink = !curSettings.antiLink; newVal = curSettings.antiLink ? 'on' : 'off'; labelKey = 'ANTI_LINK' }

  saveUserSettings(number, curSettings)
  await sock.sendMessage(jid, {
    text: `⚡ *CONFIG • UPDATED* ⚡\n\n🔑 *KEY:* ${labelKey}\n🏷️ *Value:* ${newVal}`
  }, { quoted: m })
}
