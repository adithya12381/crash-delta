import { getBannerBuffer, getBannerMedia } from './banner_cache.js'
import fs from 'fs'
import path from 'path'
import { generateWAMessageFromContent, prepareWAMessageMedia, proto } from 'baileys'

export const menuAliases = [
  'menu', 'help', 'submenu',
  'sysmenu', 'textmenu', 'mathmenu', 'funmenu', 'mediamenu',
  'groupmenu', 'ownermenu', 'extramenu', 'specialmenu', 'gamesmenu',
  'creatormenu', 'ultramenu', 'admenu', 'promenu', 'othermenu'
]

function fmtTime(ms) {
  const s = Math.floor(ms / 1000)
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600)
  const m = Math.floor((s % 3600) / 60), sec = s % 60
  return `${d > 0 ? d + 'd ' : ''}${h}h ${m}m ${sec}s`
}

const cmdCard = (p, name, desc) => `┌┤ ⚡ *Command:* ${p}${name}\n└┤ 📝 _${desc}_`

export async function handleMenuCommand({ sock, m, jid, cmd, args, prefix, curSettings, botState, activeBots }) {
  const p = prefix
  const bp = path.join('./sessions', botState.number, 'banner.jpg')
  const hasBanner = fs.existsSync(bp)
  const isBtnMode = curSettings.uiMode === 'button'

  const subMenus = {
    '1': {
      alias: 'sysmenu', name: 'System & Info', emoji: '⚡',
      items: [
        ['ping', 'Check Bot Response Speed'],
        ['alive', 'Bot Status & RAM Usage'],
        ['uptime', 'Continuous Online Time'],
        ['time', 'Current Sri Lanka Time'],
        ['date', 'Today Date (SL)'],
        ['id', 'Get Chat & User ID'],
        ['botname', 'View Current Bot Name'],
        ['owner', 'View Bot Owner Number']
      ]
    },
    '2': {
      alias: 'textmenu', name: 'Text & Utility', emoji: '📝',
      items: [
        ['echo <txt>', 'Repeat Your Text'],
        ['reverse <txt>', 'Reverse Text Backwards'],
        ['upper <txt>', 'Convert to UPPERCASE'],
        ['lower <txt>', 'Convert to lowercase'],
        ['count <txt>', 'Count Characters & Words'],
        ['mock <txt>', 'MoCkInG CaPs Style'],
        ['space <txt>', 'S p a c e d Out Text'],
        ['repeat <n> <txt>', 'Repeat Text N Times'],
        ['vowels <txt>', 'Count Vowels in Text'],
        ['palindrome <txt>', 'Check Palindrome Word'],
        ['binary <txt>', 'Encode Text to Binary'],
        ['unbinary <bin>', 'Decode Binary to Text'],
        ['base64 <txt>', 'Encode Text to Base64'],
        ['unbase64 <b64>', 'Decode Base64 to Text'],
        ['pass [len]', 'Generate Strong Password']
      ]
    },
    '3': {
      alias: 'mathmenu', name: 'Math & Converters', emoji: '🧮',
      items: [
        ['calc <expr>', 'Smart Math Calculator'],
        ['square <n>', 'Square of a Number'],
        ['cube <n>', 'Cube of a Number'],
        ['sqrt <n>', 'Square Root Calculator'],
        ['table <n>', 'Multiplication Table (1-12)'],
        ['percent <%> <tot>', 'Percentage Calculator'],
        ['bmi <kg> <cm>', 'Body Mass Index Check'],
        ['random <a> <b>', 'Random Number Generator'],
        ['age <YYYY-MM-DD>', 'Calculate Exact Age'],
        ['km2mi <n>', 'Kilometers to Miles'],
        ['mi2km <n>', 'Miles to Kilometers'],
        ['c2f <n>', 'Celsius to Fahrenheit'],
        ['f2c <n>', 'Fahrenheit to Celsius'],
        ['even <n>', 'Check Even or Odd'],
        ['prime <n>', 'Check Prime Number'],
        ['leap <year>', 'Check Leap Year']
      ]
    },
    '4': {
      alias: 'funmenu', name: 'Fun & Games', emoji: '🎲',
      items: [
        ['dice', 'Roll a 6-Sided Dice'],
        ['coin', 'Flip Heads or Tails'],
        ['choose <a, b>', 'Pick Randomly From List'],
        ['8ball <question>', 'Ask Magic 8-Ball'],
        ['rate <thing>', 'Rate Anything Out of 100'],
        ['love <a & b>', 'Fun Love Match Meter'],
        ['joke', 'Get a Random Joke'],
        ['quote', 'Get Motivational Quote'],
        ['greet', 'Time-Based Sri Lanka Greeting']
      ]
    },
    '5': {
      alias: 'mediamenu', name: 'Media & YouTube', emoji: '🎬',
      items: [
        ['song <name/url>', 'Fast Song Card + Audio'],
        ['songdoc <name>', 'Download Song as MP3 Doc'],
        ['video <name/url>', 'Download 480p YT Video'],
        ['sticker / s', 'Photo/Video to Sticker'],
        ['toimg', 'Convert Sticker to Photo'],
        ['tomp3', 'Extract MP3 From Video'],
        ['dp', 'Get User Profile Picture'],
        ['gpdp', 'Get Group Profile Picture']
      ]
    },
    '6': {
      alias: 'groupmenu', name: 'Group Tools', emoji: '👥',
      items: [
        ['groupinfo', 'View Full Group Details'],
        ['admins', 'List All Group Admins'],
        ['tagall <msg>', 'Mention All Members'],
        ['link', 'Get Group Invite Link'],
        ['kick', 'Remove Member (Admin)'],
        ['promote', 'Promote Member to Admin'],
        ['demote', 'Remove Admin Role'],
        ['mute', 'Lock Group (Admins Only)'],
        ['unmute', 'Unlock Group (Everyone)']
      ]
    },
    '7': {
      alias: 'ownermenu', name: 'Owner Settings', emoji: '⚙️',
      items: [
        ['settings', 'Open Interactive Configure Panel'],
        ['setname <name>', 'Rename Your Bot'],
        ['setimg', 'Set Bot Banner Photo'],
        ['antidelete on/off', 'Catch Deleted Messages'],
        ['antiedit on/off', 'Catch Edited Messages'],
        ['autoview on/off', 'Auto View Contacts Status'],
        ['autoreact on/off', 'Auto Like Contacts Status'],
        ['autoreply on/off', 'Auto Text Replies'],
        ['welcome on/off', 'Group Member Welcome'],
        ['antilink on/off', 'Group Link Blocker'],
        ['mode <type>', 'public / private / inbox / groups']
      ]
    },
    '8': {
      alias: 'extramenu', name: 'Useful & Tools', emoji: '🛠️',
      items: [
        ['weather <city>', 'Live City Weather Report'],
        ['qr <text>', 'Generate QR Code Photo'],
        ['tr <lang> <txt>', 'Translate Any Language'],
        ['tts <lang> <txt>', 'Quick Text to Voice'],
        ['wiki <topic>', 'Wikipedia Topic Summary'],
        ['dict <word>', 'English Dictionary Lookup'],
        ['currency <a> <F> <T>', 'Live Currency Converter'],
        ['country <name>', 'Country Capital & Info'],
        ['github <user>', 'GitHub Profile Lookup'],
        ['ytsearch <query>', 'Search Top 5 YT Videos'],
        ['short <url>', 'Shorten Long Links'],
        ['ip <ip>', 'IP Country & ISP Info'],
        ['poll <Q|A|B>', 'Create Native WhatsApp Poll'],
        ['remind <min> <msg>', 'Set Reminder Timer'],
        ['note / getnote / notes / delnote', 'Personal Notes'],
        ['todo / todos / done', 'To-Do Task Manager'],
        ['unit / discount / split / countdown', 'Everyday Calculators'],
        ['fancy <txt>', 'Stylish Unicode Fonts'],
        ['readmore <t|b>', 'WhatsApp Read-More Text']
      ]
    },
    '9': {
      alias: 'specialmenu', name: 'Media Studio', emoji: '🎞️',
      items: [
        ['vsplit <n/status>', 'Split Video Into Parts'],
        ['trim <00:10> <00:40>', 'Cut Video/Audio Clip'],
        ['save', 'Save Friend Status Media'],
        ['take <Pack|Auth>', 'Rebrand Sticker Info'],
        ['tiktok <url>', 'Download TikTok Video'],
        ['ttinfo <url>', 'TikTok Views/Likes Stats'],
        ['hashtags <topic>', 'Viral TikTok Tags & Captions'],
        ['bass', 'Bass Boost Song/Audio'],
        ['chipmunk', 'Funny Chipmunk Voice'],
        ['speed <0.5-2.0>', 'Change Audio Speed'],
        ['slowmo / vreverse', 'Slow-Mo or Reverse Video'],
        ['togif / mutevid', 'Make GIF or Mute Video'],
        ['blur / bw', 'Blur or Black & White Photo']
      ]
    },
    '10': {
      alias: 'gamesmenu', name: 'Games & Economy', emoji: '🎮',
      items: [
        ['daily', 'Claim Daily Bonus Coins'],
        ['work', 'Work Mini-Jobs for Coins'],
        ['bal', 'Check Coins, XP & Wins'],
        ['slot <bet>', 'Play Slot Machine 🎰'],
        ['rps <pick>', 'Rock Paper Scissors'],
        ['guess <1-20>', 'Guess Number (+500 Coins)'],
        ['trivia & ans <A-D>', 'Group Quiz Game'],
        ['top', 'Top 5 Richest Players 🏆']
      ]
    },
    '11': {
      alias: 'creatormenu', name: 'Creator Studio', emoji: '🎭',
      items: [
        ['lyrics <song>', 'Fetch Song Lyrics'],
        ['dl / fb / ig <url>', 'Download FB/IG/X Videos'],
        ['ytthumb <name>', 'Get YouTube HD Cover'],
        ['reverb / robot', 'Studio Echo & Robot Voice'],
        ['pixel / mirror / invert', 'Pro Photo Filters'],
        ['walink <num> [msg]', 'Direct wa.me Chat Link'],
        ['ship <a & b>', 'Fun Group Ship Meter'],
        ['riddle & rans', 'Brain Teaser Riddles'],
        ['fact', 'Amazing World Facts']
      ]
    },
    '12': {
      alias: 'ultramenu', name: 'Ultra Pro Studio', emoji: '🚀',
      items: [
        ['8d', '360° 8D Surround Audio'],
        ['nightcore', 'Nightcore Music Remix'],
        ['boomerang', 'Instagram Boomerang Loop'],
        ['sketch', 'Pencil Sketch Drawing'],
        ['news / news si', 'Ada Derana Breaking News'],
        ['movie <name>', 'Movie/Cartoon Info + Poster'],
        ['trailer <name>', 'Download Official Trailer'],
        ['anime <name>', 'Anime Details & Cover'],
        ['ss <url>', 'Live Website Screenshot'],
        ['ringtone <song>', '25s MP3 Ringtone Maker'],
        ['dns <domain>', 'Website IP & Host Country']
      ]
    },
    '13': {
      alias: 'admenu', name: 'Ad Voice Studio', emoji: '🎙️',
      items: [
        ['ad <text>', 'Male Human Studio Ad Voice'],
        ['adf <text>', 'Female Human Studio Ad Voice'],
        ['admusic <text>', 'Mix Male Ad Over Beat'],
        ['admusicf <text>', 'Mix Female Ad Over Beat'],
        ['voice <text>', 'Natural Human Narration'],
        ['addvoice <k|txt>', 'Add Keyword Auto-Voice'],
        ['voices / delvoice', 'Manage Keyword Voices']
      ]
    },
    '14': {
      alias: 'promenu', name: 'AI, PDF & Pro Tools', emoji: '🧠',
      items: [
        ['ai <question>', 'Ask Gemini AI Assistant'],
        ['aichat on/off', 'AI Auto-Chat in Inbox'],
        ['topdf [name]', 'Convert Photo to PDF'],
        ['addpdf & makepdf', 'Combine Photos to 1 PDF'],
        ['compress', 'Shrink Large Video Size'],
        ['adscript <item>', 'Write 3 Catchy Ad Scripts']
      ]
    },
    '15': {
      alias: 'othermenu', name: 'Other Pro Menu', emoji: '✨',
      items: [
        ['freebot / pair <num>', 'Pair Another WhatsApp Bot'],
        ['jid', 'Get Chat & User JID'],
        ['creacts [emoji]', 'View/Set Cmd React Emoji'],
        ['chinfo <url>', 'Get WhatsApp Channel Info'],
        ['getprivacy', 'View Your Privacy Settings'],
        ['getpp [num/reply]', 'Get Profile Photo of Number'],
        ['npm <pkg>', 'Get NPM Package Details'],
        ['save', 'Save WhatsApp Status'],
        ['weather <city>', 'City Weather Details'],
        ['forward <num>', 'Forward Replied Message'],
        ['prefix <sym>', 'Change Command Prefix'],
        ['statusreply <on/msg>', 'Auto Reply to Status'],
        ['websettings', 'Open Web Control Panel'],
        ['deltaai <question>', 'Talk With Crash Delta AI'],
        ['ttp <text>', 'Stylish Text-to-Sticker 🎨'],
        ['schedule <min> <num> <msg>', 'Schedule Future Message ⏰'],
        ['setpin <pin/off>', 'Lock Website With Admin PIN 🔐']
      ]
    }
  }

  async function sendFancy(text, useBanner, sections, btnTitle) {
    botState.lastMenuChat.set(jid, Date.now())
    if (isBtnMode && sections) {
      try {
        let headerObj = { title: `⚡ ${curSettings.botName}`, hasMediaAttachment: false }
        if (useBanner && hasBanner) {
          try {
            const media = await getBannerMedia(botState.number, sock)
            headerObj = { title: `⚡ ${curSettings.botName}`, hasMediaAttachment: true, imageMessage: media.imageMessage }
          } catch {}
        }
        const msg = generateWAMessageFromContent(jid, {
          viewOnceMessage: {
            message: {
              messageContextInfo: { deviceListMetadata: {}, deviceListMetadataVersion: 2 },
              interactiveMessage: proto.Message.InteractiveMessage.create({
                header: proto.Message.InteractiveMessage.Header.create(headerObj),
                body: proto.Message.InteractiveMessage.Body.create({ text }),
                footer: proto.Message.InteractiveMessage.Footer.create({ text: `⚡ ${curSettings.botName} • v13.0 PRO` }),
                nativeFlowMessage: proto.Message.InteractiveMessage.NativeFlowMessage.create({
                  buttons: [{
                    name: 'single_select',
                    buttonParamsJson: JSON.stringify({ title: btnTitle, sections })
                  }]
                })
              })
            }
          }
        }, { quoted: m, userJid: sock.user.id })

        await sock.relayMessage(jid, msg.message, {
          messageId: msg.key.id,
          additionalNodes: [{
            tag: 'biz', attrs: {},
            content: [{ tag: 'interactive', attrs: { type: 'native_flow', v: '1' }, content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }] }]
          }]
        })
        if (msg.key?.id) botState.menuMsgs.set(msg.key.id, Date.now())
        return
      } catch {}
    }

    const bBuf = (useBanner && hasBanner) ? getBannerBuffer(botState.number) : null
    const payload = bBuf ? { image: bBuf, caption: text } : { text }
    const sent = await sock.sendMessage(jid, payload, { quoted: m })
    if (sent?.key?.id) {
      botState.menuMsgs.set(sent.key.id, Date.now())
      if (botState.menuMsgs.size > 100) botState.menuMsgs.delete(botState.menuMsgs.keys().next().value)
    }
  }

  let pick = null
  if (cmd === 'submenu' || cmd === 'menu' || cmd === 'help') {
    if (subMenus[args[0]]) pick = args[0]
  } else {
    pick = Object.keys(subMenus).find(k => subMenus[k].alias === cmd)
  }

  if (pick) {
    const sub = subMenus[pick]
    const cards = sub.items.map(([cName, cDesc]) => cmdCard(p, cName, cDesc)).join('\n\n')
    const subText =
      `╭───「 ${sub.emoji} *${sub.name.toUpperCase()}* 」───╮\n` +
      `│ 🤖 *Bot:* ${curSettings.botName}\n` +
      `│ ⌨️ *Prefix:* ${p}  |  📦 *Cmds:* ${sub.items.length}\n` +
      `╰─────────────────────────╯\n\n` +
      `${cards}\n\n` +
      `╭─────────────────────────╮\n` +
      `│ ↩️ _Reply *0* or *${p}menu* for Main Menu_\n` +
      `╰─────────────────────────╯`

    const navSections = [{
      title: '📂 Switch Menu',
      rows: [
        { title: '🏠 Back to Main Menu', description: 'Return to all categories', id: 'menu:0' },
        ...Object.entries(subMenus).map(([k, v]) => ({
          title: `${v.emoji} ${k}. ${v.name}`,
          description: `${v.items.length} commands (${p}${v.alias})`,
          id: `menu:${k}`
        }))
      ]
    }]
    return sendFancy(subText, false, navSections, '📂 Switch Menu')
  }

  const ram = (process.memoryUsage().rss / 1024 / 1024).toFixed(1)
  const totalCmds = Object.values(subMenus).reduce((a, b) => a + b.items.length, 0)
  const catLines = Object.entries(subMenus)
    .map(([k, v]) => `│ *${k.padStart(2, '0')}.* ${v.emoji} *${v.name}* _(${v.items.length})_`)
    .join('\n')

  const mainText =
    `╭━━━━━━━━━━━━━━━━━━━━━━━╮\n` +
    `┃  ⚡ *${curSettings.botName} • MAIN MENU* ⚡\n` +
    `╰━━━━━━━━━━━━━━━━━━━━━━━╯\n\n` +
    `╭───「 📊 *SYSTEM STATUS* 」───╮\n` +
    `│ 👑 *Owner:* +${botState.number}\n` +
    `│ ⏱️ *Uptime:* ${fmtTime(Date.now() - botState.startTime)}\n` +
    `│ 💾 *RAM:* ${ram} MB  |  🌐 *Bots:* ${activeBots.size}\n` +
    `│ ⌨️ *Prefix:* ${p}  |  🔒 *Mode:* ${curSettings.mode.toUpperCase()}\n` +
    `│ 📦 *Total Commands:* ${totalCmds}+\n` +
    `╰─────────────────────────╯\n\n` +
    `╭───「 📂 *COMMAND CATEGORIES* 」───╮\n` +
    `${catLines}\n` +
    `╰─────────────────────────────╯\n\n` +
    (isBtnMode
      ? `👇 _Pahala *Select Category* button eka obanna (ho *1-15* reply karanna)!_`
      : `💡 _Menu ekata Reply karala *1-15* ilakkamak ewanna (ho *${p}menu 15*)_`)

  const mainSections = [{
    title: '📂 Select Command Category',
    rows: Object.entries(subMenus).map(([k, v]) => ({
      title: `${v.emoji} ${k}. ${v.name}`,
      description: `${v.items.length} commands • ${p}${v.alias}`,
      id: `menu:${k}`
    }))
  }]

  return sendFancy(mainText, true, mainSections, '📂 Select Category')
}
