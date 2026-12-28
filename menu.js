import fs from 'fs'
import path from 'path'
export const menuAliases = [
  'menu', 'help', 'submenu',
  'sysmenu', 'textmenu', 'mathmenu', 'funmenu', 'mediamenu', 'groupmenu', 'ownermenu', 'extramenu', 'specialmenu', 'gamesmenu', 'creatormenu', 'ultramenu', 'admenu', 'promenu'
]

function fmtTime(ms) {
  const s = Math.floor(ms / 1000)
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600)
  const m = Math.floor((s % 3600) / 60), sec = s % 60
  return `${d > 0 ? d + 'd ' : ''}${h}h ${m}m ${sec}s`
}

export async function handleMenuCommand({ sock, m, jid, cmd, args, prefix, curSettings, botState, activeBots }) {
  const p = prefix

  async function sendTracked(text, useBanner = false) {
    const bp = path.join('./sessions', botState.number, 'banner.jpg')
    const payload = (useBanner && fs.existsSync(bp)) ? { image: fs.readFileSync(bp), caption: text } : { text }
    const sent = await sock.sendMessage(jid, payload, { quoted: m })
    if (sent?.key?.id) {
      botState.menuMsgs.set(sent.key.id, Date.now())
      if (botState.menuMsgs.size > 100) botState.menuMsgs.delete(botState.menuMsgs.keys().next().value)
    }
    botState.lastMenuChat.set(jid, Date.now())
    return sent
  }

  const subMenus = {
    '1': {
      alias: 'sysmenu',
      title: '1️⃣ SYSTEM & INFO MENU',
      body:
        `• *${p}ping* - Bot speed check\n` +
        `• *${p}alive* - Bot status & RAM\n` +
        `• *${p}uptime* - Online wela inna welawa\n` +
        `• *${p}time* - Sri Lanka welawa\n` +
        `• *${p}date* - Ada dinaya\n` +
        `• *${p}id* - Chat & User ID\n` +
        `• *${p}botname* - Bot ge nama\n` +
        `• *${p}owner* - Owner number eka`
    },
    '2': {
      alias: 'textmenu',
      title: '2️⃣ TEXT & UTILITY MENU',
      body:
        `• *${p}echo <txt>* - Akuru repeat karanna\n` +
        `• *${p}reverse <txt>* - Pitupasata harawanna\n` +
        `• *${p}upper <txt>* / *${p}lower <txt>*\n` +
        `• *${p}count <txt>* - Akuru & wachana ganana\n` +
        `• *${p}mock <txt>* - MoCkInG style\n` +
        `• *${p}space <txt>* - S p a c e d text\n` +
        `• *${p}repeat <n> <txt>* - N warayak yawanawa\n` +
        `• *${p}vowels <txt>* - Vowels ganana\n` +
        `• *${p}palindrome <txt>* - Palindrome check\n` +
        `• *${p}binary <txt>* / *${p}unbinary*\n` +
        `• *${p}base64 <txt>* / *${p}unbase64*\n` +
        `• *${p}pass [len]* - Strong password hadanna`
    },
    '3': {
      alias: 'mathmenu',
      title: '3️⃣ MATH & CONVERTERS MENU',
      body:
        `• *${p}calc <ganana>* - Calculator\n` +
        `• *${p}square <n>* / *${p}cube <n>* / *${p}sqrt <n>*\n` +
        `• *${p}table <n>* - Multiplication table\n` +
        `• *${p}percent <%> <total>* - Prathishatha\n` +
        `• *${p}bmi <kg> <cm>* - BMI calculator\n` +
        `• *${p}random <a> <b>* - Random ankayak\n` +
        `• *${p}age <YYYY-MM-DD>* - Wayasa balanna\n` +
        `• *${p}km2mi <n>* / *${p}mi2km <n>*\n` +
        `• *${p}c2f <n>* / *${p}f2c <n>*\n` +
        `• *${p}even <n>* / *${p}prime <n>* / *${p}leap <year>*`
    },
    '4': {
      alias: 'funmenu',
      title: '4️⃣ FUN & GAMES MENU',
      body:
        `• *${p}dice* - Dice ekak danna\n` +
        `• *${p}coin* - Kasiya udadanna\n` +
        `• *${p}choose <a, b, c>* - Ekak thoranna\n` +
        `• *${p}8ball <prashnaya>* - Magic 8-ball\n` +
        `• *${p}rate <deyak>* - 100n lakunu denna\n` +
        `• *${p}love <a & b>* - Love percentage\n` +
        `• *${p}joke* - Random joke\n` +
        `• *${p}quote* - Motivational quote\n` +
        `• *${p}greet* - Welawata anuwa suba pathum`
    },
    '5': {
      alias: 'mediamenu',
      title: '5️⃣ MEDIA & YOUTUBE MENU',
      body:
        `• *${p}song <nama/link>* - YT MP3 Sindu\n` +
        `• *${p}video <nama/link>* - YT MP4 Video\n` +
        `• *${p}sticker* / *${p}s* - Photo/Video sticker\n` +
        `• *${p}toimg* - Sticker ekak Photo karanna\n` +
        `• *${p}tomp3* - Video/Voice ekak MP3 karanna\n` +
        `• *${p}dp* - User Profile Pic ganna\n` +
        `• *${p}gpdp* - Group Profile Pic ganna`
    },
    '6': {
      alias: 'groupmenu',
      title: '6️⃣ GROUP TOOLS MENU',
      body:
        `• *${p}groupinfo* - Group wisthara\n` +
        `• *${p}admins* - Admin list eka\n` +
        `• *${p}tagall <msg>* - Hamotama mention\n` +
        `• *${p}link* - Group invite link\n` +
        `• *${p}kick* - Member kenek ain karanna\n` +
        `• *${p}promote* / *${p}demote* - Admin denna/ganna\n` +
        `• *${p}mute* / *${p}unmute* - Group lock/unlock`
    },
    '14': {
      alias: 'promenu',
      title: '1️⃣4️⃣ AI, PDF & PRO TOOLS',
      body:
        `• *${p}ai <prashnaya>* - Smart AI Chat 🧠\n` +
        `• *${p}aichat on/off* - Private AI Auto-Chat 🤖\n` +
        `• *${p}topdf [name]* - Photo ekak PDF karanna 📄\n` +
        `• *${p}addpdf* & *${p}makepdf* - Multi-page PDF 📚\n` +
        `• *${p}compress* - Video size adu karanna 🗜️\n` +
        `• *${p}adscript <product>* - Ad Scripts hadanna ✍️`
    },
    '13': {
      alias: 'admenu',
      title: '1️⃣3️⃣ AD VOICE STUDIO (HUMAN AI)',
      body:
        `• *${p}ad <text>* - Male Studio Ad Voice 🎙️\n` +
        `• *${p}adf <text>* - Female Studio Ad Voice 👩‍🎤\n` +
        `• *${p}admusic <text>* - Music ekka Radio Ad (reply beat) 🎶\n` +
        `• *${p}admusicf <text>* - Music ekka Female Ad 🎶\n` +
        `• *${p}voice <text>* - Natural Human Voice 🗣️\n\n` +
        `💡 _Sinhala akuren liwwoth Sri Lankan human voice enawa!_`
    },
    '12': {
      alias: 'ultramenu',
      title: '1️⃣2️⃣ ULTRA PRO STUDIO',
      body:
        `• *${p}8d* - 360° 8D Surround Audio 🎧\n` +
        `• *${p}nightcore* - Nightcore Remix ⚡\n` +
        `• *${p}boomerang* - Boomerang Video 🔁\n` +
        `• *${p}sketch* - Pencil Sketch Art ✏️\n` +
        `• *${p}news* / *${p}news si* - SL Breaking News 📰\n` +
        `• *${p}movie <name>* - Movie & Cartoon Info + Poster 🎬\n` +
        `• *${p}trailer <name>* - Official Trailer Video 🎞️\n` +
        `• *${p}anime <name>* - Anime Search ⛩️\n` +
        `• *${p}ss <url>* - Website Screenshot 📸\n` +
        `• *${p}ringtone <song>* - 25s Ringtone Maker 📱\n` +
        `• *${p}dns <domain>* - Website Server Info 🌐`
    },
    '11': {
      alias: 'creatormenu',
      title: '1️⃣1️⃣ CREATOR & PRO STUDIO',
      body:
        `• *${p}lyrics <song>* - Song lyrics ganna\n` +
        `• *${p}dl <link>* / *${p}fb* / *${p}ig* - Video download\n` +
        `• *${p}ytthumb <name>* - YouTube HD Thumbnail\n` +
        `• *${p}reverb* | *${p}robot* - Voice Echo / Robot\n` +
        `• *${p}pixel* | *${p}mirror* | *${p}invert* - Photo FX\n` +
        `• *${p}walink <num> [msg]* - Direct WhatsApp link\n` +
        `• *${p}ship <a & b>* - Ship meter 💘\n` +
        `• *${p}riddle* & *${p}rans* | *${p}fact*`
    },
    '10': {
      alias: 'gamesmenu',
      title: '🔟 GAMES & ECONOMY MENU',
      body:
        `• *${p}daily* | *${p}work* | *${p}bal* - Coins hoyanna\n` +
        `• *${p}slot <bet>* - Slot Machine 🎰\n` +
        `• *${p}rps <rock/paper/scissors>* - ✊✋✌️\n` +
        `• *${p}guess <1-20>* - Ankaya anumanaya\n` +
        `• *${p}trivia* & *${p}ans <A/B/C/D>* - Quiz\n` +
        `• *${p}top* - Top 5 Leaderboard 🏆`
    },
    '9': {
      alias: 'specialmenu',
      title: '9️⃣ SPECIAL MEDIA STUDIO',
      body:
        `• *${p}vsplit <parts>* - Video kotas walata kadanna\n` +
        `• *${p}vsplit status* - 30s WhatsApp Status clips\n` +
        `• *${p}trim <00:10> <00:40>* - Video/Audio kapanna\n` +
        `• *${p}tiktok <link>* - TikTok download\n` +
        `• *${p}ttinfo <link>* - TikTok Views/Likes stats\n` +
        `• *${p}hashtags <topic>* - Viral Hashtags & Captions\n` +
        `• *${p}bass* - Bass Boost audio\n` +
        `• *${p}chipmunk* - Funny chipmunk voice\n` +
        `• *${p}speed <0.5-2.0>* - Audio speed wenas karanna\n` +
        `• *${p}togif* | *${p}mutevid* - GIF / Mute video\n` +
        `• *${p}blur* | *${p}bw* - Photo Blur / Black & White\n` +
        `• *${p}save* - Status Photo/Video save karanna\n` +
        `• *${p}take <Pack|Author>* - Sticker nama wenas karanna\n` +
        `• *${p}slowmo* | *${p}vreverse* - Slow-Mo / Reverse video`
    },
    '8': {
      alias: 'extramenu',
      title: '8️⃣ USEFUL & TOOLS MENU',
      body:
        `• *${p}weather <city>* | *${p}qr <txt>*\n` +
        `• *${p}tr <lang> <txt>* | *${p}tts <lang> <txt>*\n` +
        `• *${p}wiki <topic>* | *${p}dict <word>*\n` +
        `• *${p}currency <amt> <FROM> <TO>*\n` +
        `• *${p}country <name>* | *${p}github <user>*\n` +
        `• *${p}ytsearch <q>* | *${p}short <url>* | *${p}ip <ip>*\n` +
        `• *${p}poll <Q|A|B>* | *${p}remind <min> <msg>*\n` +
        `• *${p}note* / *${p}getnote* / *${p}notes* / *${p}delnote*\n` +
        `• *${p}todo* / *${p}todos* / *${p}done*\n` +
        `• *${p}unit* | *${p}discount* | *${p}split* | *${p}countdown*\n` +
        `• *${p}fancy <txt>* | *${p}readmore <top|bot>*`
    },
    '7': {
      alias: 'ownermenu',
      title: '7️⃣ OWNER SETTINGS MENU',
      body:
        `• *${p}settings* - Dan settings balanna\n` +
        `• *${p}antidelete on/off* - Makuwa msg allanna\n` +
        `• *${p}antiedit on/off* - Edit msg allanna\n` +
        `• *${p}autoview on/off* - Auto Status View\n` +
        `• *${p}autoreact on/off* - Auto Status React\n` +
        `• *${p}autoreply on/off* - Auto Reply\n` +
        `• *${p}welcome on/off* - Group Welcome\n` +
        `• *${p}antilink on/off* - Group Anti-Link\n` +
        `• *${p}mode public/private* - Bot mode`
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
    return sendTracked(
      `⚡ *${curSettings.botName}* ⚡\n` +
      `📂 *${sub.title}*\n` +
      `━━━━━━━━━━━━━━━━━━\n` +
      `${sub.body}\n` +
      `━━━━━━━━━━━━━━━━━━\n` +
      `↩️ _Main Menu ekata *0* ho *${p}menu* gahanna_`
    )
  }

  return sendTracked(
    `⚡ *${curSettings.botName} — MAIN MENU* ⚡\n\n` +
    `⏱️ *Uptime:* ${fmtTime(Date.now() - botState.startTime)}\n` +
    `⌨️ *Prefix:* ${p}  |  🔒 *Mode:* ${curSettings.mode.toUpperCase()}\n` +
    `🌐 *Active Bots:* ${activeBots.size}\n\n` +
    `📌 *Wargaya thora ilakkamak (1-14) ewanna:*\n` +
    `1️⃣ *System & Info* (${p}sysmenu)\n` +
    `2️⃣ *Text & Utility* (${p}textmenu)\n` +
    `3️⃣ *Math & Converters* (${p}mathmenu)\n` +
    `4️⃣ *Fun & Games* (${p}funmenu)\n` +
    `5️⃣ *Media & YouTube* (${p}mediamenu)\n` +
    `6️⃣ *Group Tools* (${p}groupmenu)\n` +
    `7️⃣ *Owner Settings* (${p}ownermenu)\n    ` + `8️⃣ *Useful & Tools* (${p}extramenu)\n    ` + `9️⃣ *Special Media Studio* (${p}specialmenu)\n    ` + `🔟 *Games & Economy* (${p}gamesmenu)\n    ` + `1️⃣1️⃣ *Creator & Pro Studio* (${p}creatormenu)\n    ` + `1️⃣2️⃣ *Ultra Pro Studio* (${p}ultramenu)\n    ` + `1️⃣3️⃣ *Ad Voice Studio* (${p}admenu)\n    ` + `1️⃣4️⃣ *AI, PDF & Pro Tools* (${p}promenu)\n\n` +
    `💡 _Menu ekata Reply karala *1-14* ewanna (ho *${p}menu 1* gahanna)_`,
    true
  )
}
