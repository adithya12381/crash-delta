import { FFMPEG_BIN, getYtDlpBin, getMediaInfo, synthEdgeVoice, ensureYtDlp } from './bins.js'
import fs from 'fs'
import path from 'path'
import dns from 'dns/promises'
import { execFile } from 'child_process'
import { promisify } from 'util'
import ytSearch from 'yt-search'
import { normalizeMessageContent, downloadMediaMessage } from 'baileys'

const execFileAsync = promisify(execFile)
const searchYT = ytSearch.default || ytSearch

export const ultraAliases = [
  '8d', 'nightcore', 'boomerang', 'sketch', 'news', 'movie', 'trailer', 'anime', 'ss', 'ringtone', 'dns'
]

function getTargetMsg(content, m, jid) {
  const ctx = content?.extendedTextMessage?.contextInfo
  if (ctx?.quotedMessage) {
    return {
      key: { remoteJid: jid, id: ctx.stanzaId, participant: ctx.participant || undefined },
      message: normalizeMessageContent(ctx.quotedMessage)
    }
  }
  return { key: m.key, message: content }
}

function cleanXml(str) {
  return str
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim()
}

export async function handleUltraCommand(ctx) {
  const { sock, m, jid, content, cmd, args, fullArg, prefix, TMP_DIR, logger } = ctx
  const reply = (text) => sock.sendMessage(jid, { text }, { quoted: m })
  const p = prefix
  const ts = Date.now()

  if (cmd === '8d' || cmd === 'nightcore') {
    const tMsg = getTargetMsg(content, m, jid)
    if (!tMsg.message?.audioMessage && !tMsg.message?.videoMessage) return reply(`🎧 Audio/Song ekakata reply karala *${p}${cmd}* gahanna.`)
    const inFile = path.join(TMP_DIR, `ul_in_${ts}.mp4`)
    const outFile = path.join(TMP_DIR, `ul_out_${ts}.mp3`)
    const af = cmd === '8d'
      ? 'aformat=channel_layouts=stereo,apulsator=hz=0.125'
      : 'asetrate=44100*1.2,aresample=44100'
    try {
      const buf = await downloadMediaMessage(tMsg, 'buffer', {}, { logger, reuploadRequest: sock.updateMediaMessage })
      fs.writeFileSync(inFile, buf)
      await reply(`🎧 *Creating ${cmd.toUpperCase()} Audio...* ⏳`)
      await execFileAsync(FFMPEG_BIN, ['-y', '-i', inFile, '-vn', '-af', af, '-b:a', '128k', outFile], { timeout: 90000 })
      return await sock.sendMessage(jid, { audio: fs.readFileSync(outFile), mimetype: 'audio/mpeg', fileName: `${cmd}.mp3` }, { quoted: m })
    } catch (e) { return reply(`❌ Fail: ${e.message}`) }
    finally { try { fs.unlinkSync(inFile) } catch {} try { fs.unlinkSync(outFile) } catch {} }
  }

  if (cmd === 'boomerang') {
    const tMsg = getTargetMsg(content, m, jid)
    if (!tMsg.message?.videoMessage) return reply(`🔁 Podi video ekakata reply karala *${p}boomerang* gahanna.`)
    const inFile = path.join(TMP_DIR, `bm_in_${ts}.mp4`)
    const outFile = path.join(TMP_DIR, `bm_out_${ts}.mp4`)
    try {
      const buf = await downloadMediaMessage(tMsg, 'buffer', {}, { logger, reuploadRequest: sock.updateMediaMessage })
      fs.writeFileSync(inFile, buf)
      await reply('🔁 *Making Boomerang...* ⏳')
      await execFileAsync(FFMPEG_BIN, [
        '-y', '-i', inFile, '-t', '5', '-filter_complex', '[0:v]reverse[r];[0:v][r]concat=n=2:v=1[v]',
        '-map', '[v]', '-an', '-vcodec', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', outFile
      ], { timeout: 90000 })
      return await sock.sendMessage(jid, { video: fs.readFileSync(outFile), gifPlayback: true }, { quoted: m })
    } catch (e) { return reply(`❌ Boomerang fail: ${e.message}`) }
    finally { try { fs.unlinkSync(inFile) } catch {} try { fs.unlinkSync(outFile) } catch {} }
  }

  if (cmd === 'sketch') {
    const tMsg = getTargetMsg(content, m, jid)
    if (!tMsg.message?.imageMessage) return reply(`✏️ Photo ekakata reply karala *${p}sketch* gahanna.`)
    const inFile = path.join(TMP_DIR, `sk_in_${ts}.jpg`)
    const outFile = path.join(TMP_DIR, `sk_out_${ts}.jpg`)
    try {
      const buf = await downloadMediaMessage(tMsg, 'buffer', {}, { logger, reuploadRequest: sock.updateMediaMessage })
      fs.writeFileSync(inFile, buf)
      await execFileAsync(FFMPEG_BIN, ['-y', '-i', inFile, '-vf', 'format=gray,edgedetect=low=0.08:high=0.35,negate', outFile], { timeout: 30000 })
      return await sock.sendMessage(jid, { image: fs.readFileSync(outFile), caption: '✏️ *Crash Delta Pencil Sketch*' }, { quoted: m })
    } catch (e) { return reply(`❌ Sketch fail: ${e.message}`) }
    finally { try { fs.unlinkSync(inFile) } catch {} try { fs.unlinkSync(outFile) } catch {} }
  }

  if (cmd === 'news') {
    const isSi = args[0]?.toLowerCase() === 'si'
    const rssUrl = isSi ? 'https://sinhala.adaderana.lk/rss.php' : 'https://www.adaderana.lk/rss.php'
    try {
      const xml = await (await fetch(rssUrl, { headers: { 'User-Agent': 'Mozilla/5.0' } })).text()
      const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, 5)
      if (!items.length) return reply('❌ News ganna bari una.')
      const list = items.map((it, i) => {
        const block = it[1]
        const title = cleanXml((block.match(/<title>([\s\S]*?)<\/title>/) || [])[1] || '')
        const link = cleanXml((block.match(/<link>([\s\S]*?)<\/link>/) || [])[1] || '')
        return `*${i + 1}.* ${title}\n🔗 ${link}`
      }).join('\n\n')
      return reply(`📰 *SRI LANKA BREAKING NEWS (${isSi ? 'සිංහල' : 'EN'})*\n\n${list}`)
    } catch { return reply('❌ News fetch error.') }
  }

  if (cmd === 'movie') {
    if (!fullArg) return reply(`🎬 Usage: *${p}movie Leo* ho *${p}movie Ben 10*`)
    try {
      await reply('🎬 *Searching Movie / Cartoon...* ⏳')
      const [imdbRes, itunesRes, ytRes] = await Promise.allSettled([
        fetch(`https://v3.sg.media-imdb.com/suggestion/x/${encodeURIComponent(fullArg)}.json`).then(r => r.json()),
        fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(fullArg)}&media=movie&limit=1`).then(r => r.json()),
        searchYT(`${fullArg} official trailer`)
      ])
      const imdbHit = imdbRes.status === 'fulfilled'
        ? (imdbRes.value?.d?.find(x => x.id?.startsWith('tt')) || imdbRes.value?.d?.[0])
        : null
      const itHit = itunesRes.status === 'fulfilled' ? itunesRes.value?.results?.[0] : null
      const trailerUrl = ytRes.status === 'fulfilled' ? ytRes.value?.videos?.[0]?.url : ''

      if (!imdbHit && !itHit) return reply('❌ Movie/Cartoon eka hoyaganna bari una.')

      const title = imdbHit?.l || itHit?.trackName || fullArg
      const year = imdbHit?.y || (itHit?.releaseDate ? itHit.releaseDate.slice(0, 4) : '-')
      const cast = imdbHit?.s || itHit?.artistName || '-'
      const kind = imdbHit?.qid || itHit?.primaryGenreName || 'Movie / Series'
      const poster = imdbHit?.i?.imageUrl || (itHit?.artworkUrl100 ? itHit.artworkUrl100.replace('100x100bb', '600x600bb') : '')

      let story = itHit?.longDescription || itHit?.shortDescription || ''
      if (!story) {
        try {
          const w = await (await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title.replace(/\s+/g, '_'))}`, {
            headers: { 'User-Agent': 'CrashDeltaBot/1.0' }
          })).json()
          if (w?.extract) story = w.extract
        } catch {}
      }

      const cap =
        `🎬 *${title}* (${year})\n` +
        `📌 *Type:* ${kind}\n` +
        `🎭 *Cast / Info:* ${cast}\n` +
        (story ? `\n📝 *Story:*\n${story.slice(0, 450)}${story.length > 450 ? '...' : ''}\n` : '') +
        (imdbHit?.id ? `\n🔗 *IMDb:* https://www.imdb.com/title/${imdbHit.id}/` : '') +
        (trailerUrl ? `\n▶️ *Trailer:* ${trailerUrl}` : '')

      if (poster) {
        try {
          return await sock.sendMessage(jid, { image: { url: poster }, caption: cap }, { quoted: m })
        } catch {}
      }
      return reply(cap)
    } catch (e) {
      return reply(`❌ Movie search error: ${e.message}`)
    }
  }

  if (cmd === 'trailer') {
    if (!fullArg) return reply(`🎞️ Usage: *${p}trailer Leo*`)
    const outFile = path.join(TMP_DIR, `trl_${ts}.mp4`)
    try {
      const res = await searchYT(`${fullArg} official trailer`)
      const v = res?.videos?.[0]
      if (!v) return reply('❌ Trailer eka hambune naha.')
      if (v.seconds > 360) return reply('❌ Trailer eka godak digai.')
      await reply(`🎞️ *Downloading Trailer...*\n📌 ${v.title}`)
      await execFileAsync(getYtDlpBin(), [
        '--no-playlist', '--force-ipv4', '--js-runtimes', 'node', '--remote-components', 'ejs:github',
        '-f', 'bestvideo[height<=480][ext=mp4]+bestaudio[ext=m4a]/best[height<=480][ext=mp4]/best[ext=mp4]',
        '--merge-output-format', 'mp4', '-o', outFile, v.url
      ], { timeout: 150000 })
      if (!fs.existsSync(outFile)) throw new Error('Download bari una.')
      return await sock.sendMessage(jid, { video: fs.readFileSync(outFile), caption: `🎞️ *${v.title}*` }, { quoted: m })
    } catch (e) {
      return reply(`❌ Trailer fail: ${e.message}`)
    } finally {
      try { fs.unlinkSync(outFile) } catch {}
    }
  }

  if (cmd === 'anime') {
    if (!fullArg) return reply(`⛩️ Usage: *${p}anime Naruto*`)
    try {
      const d = await (await fetch(`https://api.jikan.moe/v4/anime?q=${encodeURIComponent(fullArg)}&limit=1`)).json()
      const a = d?.data?.[0]
      if (!a) return reply('❌ Anime eka hoyaganna bari una.')
      const cap =
        `⛩️ *${a.title}* (${a.year || '-'})\n` +
        `⭐ *Score:* ${a.score || '-'} | 📺 *Episodes:* ${a.episodes || '-'}\n` +
        `📌 *Status:* ${a.status || '-'}\n\n` +
        `${(a.synopsis || '').slice(0, 350)}...`
      const imgUrl = a.images?.jpg?.large_image_url || a.images?.jpg?.image_url
      return imgUrl ? sock.sendMessage(jid, { image: { url: imgUrl }, caption: cap }, { quoted: m }) : reply(cap)
    } catch { return reply('❌ Anime error.') }
  }

  if (cmd === 'ss') {
    if (!fullArg) return reply(`📸 Usage: *${p}ss https://github.com/adithya12381/crash-delta*`)
    const target = /^https?:\/\//i.test(fullArg) ? fullArg : `https://${fullArg}`
    try {
      await reply('📸 *Taking Website Screenshot...* ⏳')
      const res = await fetch(`https://api.microlink.io/?url=${encodeURIComponent(target)}&screenshot=true&meta=false&embed=screenshot.url`)
      const ct = res.headers.get('content-type') || ''
      if (!res.ok || !ct.includes('image')) throw new Error('Screenshot ganna bari una.')
      const buf = Buffer.from(await res.arrayBuffer())
      return sock.sendMessage(jid, { image: buf, caption: `📸 *Screenshot:* ${target}` }, { quoted: m })
    } catch (e) { return reply(`❌ ${e.message}`) }
  }

  if (cmd === 'ringtone') {
    if (!fullArg) return reply(`📱 Usage: *${p}ringtone lelena*`)
    const base = `rt_${ts}`
    const outTpl = path.join(TMP_DIR, `${base}.%(ext)s`)
    const mp3File = path.join(TMP_DIR, `${base}.mp3`)
    try {
      const res = await searchYT(fullArg)
      const v = res?.videos?.[0]
      if (!v) return reply('❌ Song eka hambune naha.')
      if (v.seconds > 600) return reply('❌ Winadi 10ta adu ekak denna.')
      const sec = v.seconds > 50 ? '*00:20-00:45' : '*00:00-00:25'
      await reply(`📱 *Cutting 25s Ringtone...*\n🎵 ${v.title}`)
      await execFileAsync(getYtDlpBin(), [
        '--no-playlist', '--force-ipv4', '--download-sections', sec,
        '-x', '--audio-format', 'mp3', '--audio-quality', '128K', '-o', outTpl, v.url
      ], { timeout: 120000 })
      if (!fs.existsSync(mp3File)) throw new Error('Ringtone hadanna bari una.')
      return await sock.sendMessage(jid, { audio: fs.readFileSync(mp3File), mimetype: 'audio/mpeg', fileName: `${v.title.slice(0, 30)}_ringtone.mp3` }, { quoted: m })
    } catch (e) { return reply(`❌ ${e.message}`) }
    finally { try { for (const f of fs.readdirSync(TMP_DIR)) if (f.startsWith(base)) fs.unlinkSync(path.join(TMP_DIR, f)) } catch {} }
  }

  if (cmd === 'dns') {
    if (!args[0]) return reply(`🌐 Usage: *${p}dns github.com*`)
    const host = args[0].replace(/^https?:\/\//i, '').split('/')[0]
    try {
      const ips = await dns.resolve4(host)
      const info = await (await fetch(`http://ip-api.com/json/${ips[0]}`)).json()
      return reply(`🌐 *DNS: ${host}*\n🔢 *IP:* ${ips[0]}\n🏳️ *Country:* ${info.country || '-'}\n🏢 *Host/ISP:* ${info.isp || '-'}`)
    } catch { return reply('❌ Domain eka resolve karanna bari una.') }
  }
}
