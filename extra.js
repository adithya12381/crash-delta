import fs from 'fs'
import path from 'path'
import ytSearch from 'yt-search'

const searchYT = ytSearch.default || ytSearch

export const extraAliases = [
  'weather', 'qr', 'tr', 'tts', 'wiki', 'dict', 'currency', 'country',
  'github', 'ytsearch', 'short', 'ip', 'poll', 'remind',
  'note', 'getnote', 'notes', 'delnote', 'todo', 'todos', 'done',
  'unit', 'discount', 'split', 'countdown', 'fancy', 'readmore'
]

function getDataFile(num) {
  return path.join('./sessions', num, 'data.json')
}
function loadData(num) {
  try {
    const f = getDataFile(num)
    if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, 'utf8'))
  } catch {}
  return { notes: {}, todos: [] }
}
function saveData(num, data) {
  const dir = path.join('./sessions', num)
  fs.mkdirSync(dir, { recursive: true })
  fs.writeFileSync(getDataFile(num), JSON.stringify(data, null, 2))
}

function mapFont(text, upperStart, lowerStart) {
  return [...text].map(ch => {
    const c = ch.charCodeAt(0)
    if (c >= 65 && c <= 90) return String.fromCodePoint(upperStart + (c - 65))
    if (c >= 97 && c <= 122) return String.fromCodePoint(lowerStart + (c - 97))
    return ch
  }).join('')
}

export async function handleExtraCommand(ctx) {
  const { sock, m, jid, cmd, args, fullArg, prefix, number } = ctx
  const reply = (text) => sock.sendMessage(jid, { text }, { quoted: m })
  const p = prefix

  if (cmd === 'weather') {
    const city = fullArg || 'Colombo'
    try {
      const geo = await (await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1`)).json()
      const pl = geo?.results?.[0]
      if (!pl) return reply(`❌ "${city}" hoyaganna bari una.`)
      const w = await (await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${pl.latitude}&longitude=${pl.longitude}&current=temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code`)).json()
      const c = w.current
      return reply(`🌍 *${pl.name}, ${pl.country || ''}*\n🌡️ Temp: *${c.temperature_2m}°C*\n💧 Humidity: *${c.relative_humidity_2m}%*\n💨 Wind: *${c.wind_speed_10m} km/h*`)
    } catch { return reply('❌ Weather ganna bari una.') }
  }

  if (cmd === 'qr') {
    if (!fullArg) return reply(`Usage: ${p}qr https://github.com`)
    try {
      const buf = Buffer.from(await (await fetch(`https://api.qrserver.com/v1/create-qr-code/?size=400x400&data=${encodeURIComponent(fullArg)}`)).arrayBuffer())
      return sock.sendMessage(jid, { image: buf, caption: `📱 *QR:* ${fullArg}` }, { quoted: m })
    } catch { return reply('❌ QR hadanna bari una.') }
  }

  if (cmd === 'tr') {
    if (args.length < 2) return reply(`Usage: *${p}tr si Hello friend*\n(Codes: si=Sinhala, en=English, ta=Tamil, hi=Hindi)`)
    const lang = args[0].toLowerCase()
    const txt = args.slice(1).join(' ')
    try {
      const r = await fetch(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(lang)}&dt=t&q=${encodeURIComponent(txt)}`)
      const d = await r.json()
      const out = (d[0] || []).map(x => x[0]).join('')
      if (out) return reply(`🗣️ *Translated (${lang.toUpperCase()}):*\n\n${out}`)
      throw new Error('fail')
    } catch { return reply('❌ Translate karanna bari una.') }
  }

  if (cmd === 'tts') {
    if (!fullArg) return reply(`Usage: *${p}tts en Hello Crash Delta*`)
    const hasLang = /^[a-z]{2}$/i.test(args[0]) && args.length > 1
    const lang = hasLang ? args[0].toLowerCase() : 'en'
    const say = (hasLang ? args.slice(1).join(' ') : fullArg).slice(0, 200)
    try {
      const res = await fetch(`https://translate.google.com/translate_tts?ie=UTF-8&tl=${lang}&client=tw-ob&q=${encodeURIComponent(say)}`, {
        headers: { 'User-Agent': 'Mozilla/5.0' }
      })
      if (!res.ok) throw new Error('TTS fail')
      const buf = Buffer.from(await res.arrayBuffer())
      return sock.sendMessage(jid, { audio: buf, mimetype: 'audio/mpeg', ptt: true }, { quoted: m })
    } catch { return reply('❌ Voice hadanna bari una.') }
  }

  if (cmd === 'wiki') {
    if (!fullArg) return reply(`Usage: *${p}wiki Sri Lanka*`)
    try {
      const res = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(fullArg.replace(/\s+/g, '_'))}`, {
        headers: { 'User-Agent': 'CrashDeltaBot/1.0' }
      })
      const d = await res.json()
      if (!d.extract) return reply('❌ Wikipedia wisthara hambune naha.')
      return reply(`📖 *${d.title}*\n\n${d.extract}\n\n🔗 ${d.content_urls?.desktop?.page || ''}`)
    } catch { return reply('❌ Wikipedia error.') }
  }

  if (cmd === 'dict') {
    if (!args[0]) return reply(`Usage: *${p}dict technology*`)
    try {
      const res = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(args[0])}`)
      const d = await res.json()
      const e = d?.[0]
      if (!e) return reply('❌ Wachanaya hoyaganna bari una.')
      const m1 = e.meanings?.[0]
      const def = m1?.definitions?.[0]
      return reply(
        `📚 *${e.word}* (${e.phonetic || ''})\n` +
        `📌 *Type:* ${m1?.partOfSpeech || '-'}\n` +
        `💡 *Meaning:* ${def?.definition || '-'}\n` +
        (def?.example ? `📝 *Example:* _${def.example}_` : '')
      )
    } catch { return reply('❌ Dictionary error.') }
  }

  if (cmd === 'currency') {
    const amt = Number(args[0]), from = (args[1] || '').toUpperCase(), to = (args[2] || 'LKR').toUpperCase()
    if (!Number.isFinite(amt) || !from) return reply(`Usage: *${p}currency 100 USD LKR*`)
    try {
      const d = await (await fetch(`https://open.er-api.com/v6/latest/${encodeURIComponent(from)}`)).json()
      const rate = d?.rates?.[to]
      if (!rate) return reply(`❌ "${from}" ho "${to}" waradi currency code ekak.`)
      return reply(`💱 *${amt} ${from}* = *${(amt * rate).toLocaleString('en-US', { maximumFractionDigits: 2 })} ${to}*\n📊 Rate: 1 ${from} = ${rate.toFixed(2)} ${to}`)
    } catch { return reply('❌ Exchange rate ganna bari una.') }
  }

  if (cmd === 'country') {
    if (!fullArg) return reply(`Usage: *${p}country Sri Lanka*`)
    try {
      const d = await (await fetch(`https://restcountries.com/v3.1/name/${encodeURIComponent(fullArg)}`)).json()
      const c = d?.[0]
      if (!c) return reply('❌ Ratak hoyaganna bari una.')
      const cur = c.currencies ? Object.values(c.currencies).map(x => `${x.name} (${x.symbol || ''})`).join(', ') : '-'
      return reply(
        `🏳️ *${c.name?.common}* (${c.cca2})\n` +
        `🏛️ *Capital:* ${c.capital?.[0] || '-'}\n` +
        `🌏 *Region:* ${c.region}\n` +
        `👥 *Population:* ${c.population?.toLocaleString()}\n` +
        `💰 *Currency:* ${cur}`
      )
    } catch { return reply('❌ Country info error.') }
  }

  if (cmd === 'github') {
    if (!args[0]) return reply(`Usage: *${p}github adithya12381*`)
    try {
      const res = await fetch(`https://api.github.com/users/${encodeURIComponent(args[0])}`, { headers: { 'User-Agent': 'CrashDeltaBot' } })
      const u = await res.json()
      if (!u.login) return reply('❌ GitHub user kenek hambune naha.')
      return reply(`🐙 *GitHub: ${u.login}*\n👤 Name: ${u.name || '-'}\n📦 Repos: ${u.public_repos}\n👥 Followers: ${u.followers}\n📝 Bio: ${u.bio || '-'}\n🔗 ${u.html_url}`)
    } catch { return reply('❌ GitHub error.') }
  }

  if (cmd === 'ytsearch') {
    if (!fullArg) return reply(`Usage: *${p}ytsearch sinhala songs*`)
    try {
      const res = await searchYT(fullArg)
      const list = (res?.videos || []).slice(0, 5)
      if (!list.length) return reply('❌ Mukuth hambune naha.')
      const txt = list.map((v, i) => `*${i + 1}. ${v.title}*\n⏱️ ${v.timestamp} | 🔗 ${v.url}`).join('\n\n')
      return reply(`🔎 *YouTube Search:*\n\n${txt}`)
    } catch { return reply('❌ Search error.') }
  }

  if (cmd === 'short') {
    if (!args[0] || !/^https?:\/\//i.test(args[0])) return reply(`Usage: *${p}short https://github.com/adithya12381/crash-delta*`)
    try {
      const shortUrl = await (await fetch(`https://is.gd/create.php?format=simple&url=${encodeURIComponent(args[0])}`)).text()
      return reply(`🔗 *Short Link:*\n${shortUrl}`)
    } catch { return reply('❌ Link short karanna bari una.') }
  }

  if (cmd === 'ip') {
    if (!args[0]) return reply(`Usage: *${p}ip 8.8.8.8*`)
    try {
      const d = await (await fetch(`http://ip-api.com/json/${encodeURIComponent(args[0])}`)).json()
      if (d.status !== 'success') return reply('❌ Valid IP ekak denna.')
      return reply(`🌐 *IP:* ${d.query}\n🏳️ Country: ${d.country}\n🏙️ City: ${d.city}\n📡 ISP: ${d.isp}`)
    } catch { return reply('❌ IP lookup error.') }
  }

  if (cmd === 'poll') {
    const parts = fullArg.split('|').map(x => x.trim()).filter(Boolean)
    if (parts.length < 3) return reply(`Usage: *${p}poll Kamathi kama? | Kottu | Rice | Pizza*`)
    return sock.sendMessage(jid, { poll: { name: parts[0], values: parts.slice(1, 13), selectableCount: 1 } })
  }

  if (cmd === 'remind') {
    const mins = Number(args[0])
    const msg = args.slice(1).join(' ').trim()
    if (!mins || mins <= 0 || mins > 1440 || !msg) return reply(`Usage: *${p}remind 10 Wathura bonna* (Max 1440 mins)`)
    setTimeout(() => {
      sock.sendMessage(jid, { text: `⏰ *REMINDER!* (${mins} min)\n📝 ${msg}` }).catch(() => {})
    }, mins * 60000)
    return reply(`✅ Hari! Winadi *${mins}* kin mathak karannam: _${msg}_`)
  }

  if (cmd === 'note' || cmd === 'getnote' || cmd === 'notes' || cmd === 'delnote') {
    const data = loadData(number)
    if (cmd === 'notes') {
      const keys = Object.keys(data.notes)
      return reply(keys.length ? `📒 *Saved Notes:*\n` + keys.map(k => `• ${k}`).join('\n') : '📒 Thama notes save karala naha.')
    }
    const key = (args[0] || '').toLowerCase()
    if (!key) return reply(`Usage: *${p}${cmd} name*`)
    if (cmd === 'note') {
      const val = args.slice(1).join(' ').trim()
      if (!val) return reply(`Usage: *${p}note wifi MyPass123*`)
      data.notes[key] = val; saveData(number, data)
      return reply(`✅ Note *"${key}"* saved!`)
    }
    if (cmd === 'getnote') return reply(data.notes[key] ? `📝 *${key}:*\n${data.notes[key]}` : `❌ "${key}" kiyala note ekak naha.`)
    if (cmd === 'delnote') {
      if (!data.notes[key]) return reply('❌ Ehem note ekak naha.')
      delete data.notes[key]; saveData(number, data)
      return reply(`🗑️ Note *"${key}"* deleted!`)
    }
  }

  if (cmd === 'todo' || cmd === 'todos' || cmd === 'done') {
    const data = loadData(number)
    if (cmd === 'todos') {
      return reply(data.todos.length ? `✅ *To-Do List:*\n` + data.todos.map((t, i) => `*${i + 1}.* ${t}`).join('\n') : '✅ To-Do list eka his!')
    }
    if (cmd === 'todo') {
      if (!fullArg) return reply(`Usage: *${p}todo Padam karanna*`)
      data.todos.push(fullArg); saveData(number, data)
      return reply(`➕ Added (#${data.todos.length}): *${fullArg}*`)
    }
    if (cmd === 'done') {
      const idx = parseInt(args[0]) - 1
      if (!Number.isFinite(idx) || !data.todos[idx]) return reply(`Usage: *${p}done 1*`)
      const rem = data.todos.splice(idx, 1)[0]; saveData(number, data)
      return reply(`🎉 Completed & removed: *${rem}*`)
    }
  }

  if (cmd === 'unit') {
    const v = Number(args[0]), f = (args[1] || '').toLowerCase(), t = (args[2] || '').toLowerCase()
    const conv = {
      'kg-lb': v * 2.20462, 'lb-kg': v / 2.20462, 'cm-in': v / 2.54, 'in-cm': v * 2.54,
      'm-ft': v * 3.28084, 'ft-m': v / 3.28084, 'gb-mb': v * 1024, 'mb-gb': v / 1024,
      'l-ml': v * 1000, 'ml-l': v / 1000
    }
    const res = conv[`${f}-${t}`]
    if (!Number.isFinite(v) || res === undefined) return reply(`Usage: *${p}unit 5 kg lb*\n(kg/lb, cm/in, m/ft, gb/mb, l/ml)`)
    return reply(`📏 *${v} ${f}* = *${res.toFixed(2)} ${t}*`)
  }

  if (cmd === 'discount') {
    const price = Number(args[0]), pct = Number(args[1])
    if (!Number.isFinite(price) || !Number.isFinite(pct)) return reply(`Usage: *${p}discount 5000 20*`)
    const save = (price * pct) / 100
    return reply(`🏷️ *Original:* ${price}\n📉 *Discount (${pct}%):* -${save.toFixed(2)}\n💰 *Final Price:* *${(price - save).toFixed(2)}*`)
  }

  if (cmd === 'split') {
    const tot = Number(args[0]), ppl = parseInt(args[1])
    if (!tot || !ppl || ppl < 1) return reply(`Usage: *${p}split 4500 3*`)
    return reply(`🧾 *Total:* ${tot} ÷ *${ppl}* = *${(tot / ppl).toFixed(2)}* per person`)
  }

  if (cmd === 'countdown') {
    if (!args[0]) return reply(`Usage: *${p}countdown 2027-01-01*`)
    const target = new Date(args[0])
    if (isNaN(target)) return reply('❌ Format: YYYY-MM-DD')
    const diff = Math.ceil((target.getTime() - Date.now()) / 86400000)
    return reply(diff >= 0 ? `⏳ *${args[0]}* wenakam thawa dawas *${diff}* k thiyenawa!` : `📅 Eka pahu wela dawas *${Math.abs(diff)}* k!`)
  }

  if (cmd === 'fancy') {
    if (!fullArg) return reply(`Usage: *${p}fancy Crash Delta*`)
    return reply(
      `✨ *Fancy Fonts:*\n\n` +
      `1. ${mapFont(fullArg, 0x1D400, 0x1D41A)}\n` +
      `2. ${mapFont(fullArg, 0x1D4D0, 0x1D4EA)}\n` +
      `3. ${mapFont(fullArg, 0x1D56C, 0x1D586)}\n` +
      `4. ${mapFont(fullArg, 0x1D670, 0x1D68A)}`
    )
  }

  if (cmd === 'readmore') {
    const [top, bot] = fullArg.split('|').map(x => x.trim())
    if (!top || !bot) return reply(`Usage: *${p}readmore Meeka balanna | Surprise!*`)
    return reply(`${top}${'\u200e'.repeat(4000)}\n${bot}`)
  }
}
