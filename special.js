import fs from 'fs'
import path from 'path'
import { execFile } from 'child_process'
import { promisify } from 'util'
import { normalizeMessageContent, downloadMediaMessage } from 'baileys'

const execFileAsync = promisify(execFile)

export const specialAliases = [
  'vsplit', 'trim', 'tiktok', 'tt', 'bass', 'chipmunk', 'speed', 'togif', 'mutevid', 'blur', 'bw', 'ttinfo', 'hashtags', 'tags'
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

export async function handleSpecialCommand(ctx) {
  const { sock, m, jid, content, cmd, args, fullArg, prefix, TMP_DIR, logger } = ctx
  const reply = (text) => sock.sendMessage(jid, { text }, { quoted: m })
  const p = prefix
  const ts = Date.now()

  if (cmd === 'vsplit') {
    const tMsg = getTargetMsg(content, m, jid)
    if (!tMsg.message?.videoMessage) return reply(`✂️ Video ekakata reply karala *${p}vsplit 3* ho *${p}vsplit status* gahanna.`)
    const inFile = path.join(TMP_DIR, `vs_in_${ts}.mp4`)
    const created = [inFile]
    try {
      const buf = await downloadMediaMessage(tMsg, 'buffer', {}, { logger, reuploadRequest: sock.updateMediaMessage })
      if (buf.length > 60 * 1024 * 1024) return reply('❌ Video eka 60MB walata wada adu wenna ona.')
      fs.writeFileSync(inFile, buf)

      const { stdout } = await execFileAsync('ffprobe', [
        '-v', 'error', '-show_entries', 'format=duration',
        '-of', 'default=noprint_wrappers=1:nokey=1', inFile
      ])
      const totalDur = parseFloat(stdout.trim())
      if (!totalDur || totalDur < 2) return reply('❌ Video length eka kiyawanna bari una.')

      const isStatus = args[0]?.toLowerCase() === 'status'
      const parts = isStatus ? Math.min(10, Math.ceil(totalDur / 30)) : Math.min(10, Math.max(2, parseInt(args[0]) || 2))
      const segDur = isStatus ? 30 : totalDur / parts

      await reply(`✂️ *Splitting video into ${parts} parts...* ⏳`)
      for (let i = 0; i < parts; i++) {
        const start = (i * segDur).toFixed(2)
        const dur = (i === parts - 1 ? Math.max(1, totalDur - i * segDur) : segDur).toFixed(2)
        const outPart = path.join(TMP_DIR, `vs_p${i}_${ts}.mp4`)
        created.push(outPart)
        await execFileAsync('ffmpeg', [
          '-y', '-ss', start, '-i', inFile, '-t', dur,
          '-c', 'copy', '-avoid_negative_ts', 'make_zero', outPart
        ], { timeout: 60000 })
        if (fs.existsSync(outPart) && fs.statSync(outPart).size > 1000) {
          await sock.sendMessage(jid, { video: fs.readFileSync(outPart), caption: `✂️ *Part ${i + 1}/${parts}*` })
        }
      }
      return
    } catch (e) {
      return reply(`❌ Split fail: ${e.message}`)
    } finally {
      for (const f of created) try { fs.unlinkSync(f) } catch {}
    }
  }

  if (cmd === 'trim') {
    const start = args[0], end = args[1]
    if (!start || !end || !/^[0-9:]+$/.test(start) || !/^[0-9:]+$/.test(end)) {
      return reply(`Usage: Video/Audio ekakata reply karala *${p}trim 00:10 00:40* gahanna.`)
    }
    const tMsg = getTargetMsg(content, m, jid)
    const isVid = Boolean(tMsg.message?.videoMessage)
    const isAud = Boolean(tMsg.message?.audioMessage)
    if (!isVid && !isAud) return reply('❌ Video ho Audio ekakata reply karanna.')
    const ext = isVid ? 'mp4' : 'mp3'
    const inFile = path.join(TMP_DIR, `tr_in_${ts}.${ext}`)
    const outFile = path.join(TMP_DIR, `tr_out_${ts}.${ext}`)
    try {
      const buf = await downloadMediaMessage(tMsg, 'buffer', {}, { logger, reuploadRequest: sock.updateMediaMessage })
      fs.writeFileSync(inFile, buf)
      await execFileAsync('ffmpeg', [
        '-y', '-ss', start, '-to', end, '-i', inFile, '-c', 'copy', '-avoid_negative_ts', 'make_zero', outFile
      ], { timeout: 60000 })
      const outBuf = fs.readFileSync(outFile)
      return isVid
        ? sock.sendMessage(jid, { video: outBuf, caption: `✂️ *Trimmed (${start} - ${end})*` }, { quoted: m })
        : sock.sendMessage(jid, { audio: outBuf, mimetype: 'audio/mpeg' }, { quoted: m })
    } catch (e) {
      return reply(`❌ Trim fail: ${e.message}`)
    } finally {
      try { fs.unlinkSync(inFile) } catch {}
      try { fs.unlinkSync(outFile) } catch {}
    }
  }

  if (cmd === 'tiktok' || cmd === 'tt') {
    if (!fullArg || !/tiktok\.com/i.test(fullArg)) return reply(`🎵 Usage: *${p}tiktok https://vm.tiktok.com/...*`)
    const outFile = path.join(TMP_DIR, `tt_${ts}.mp4`)
    try {
      await reply('🎬 *Downloading TikTok...* ⏳')
      await execFileAsync('yt-dlp', ['--no-playlist', '--force-ipv4', '-f', 'mp4', '-o', outFile, fullArg], { timeout: 120000 })
      if (!fs.existsSync(outFile)) throw new Error('Download bari una.')
      return await sock.sendMessage(jid, { video: fs.readFileSync(outFile), caption: '🎬 *Crash Delta TikTok*' }, { quoted: m })
    } catch (e) {
      return reply(`❌ TikTok fail: ${e.message}`)
    } finally {
      try { fs.unlinkSync(outFile) } catch {}
    }
  }

  if (cmd === 'togif' || cmd === 'mutevid') {
    const tMsg = getTargetMsg(content, m, jid)
    if (!tMsg.message?.videoMessage) return reply(`❌ Video ekakata reply karala *${p}${cmd}* gahanna.`)
    const inFile = path.join(TMP_DIR, `vm_in_${ts}.mp4`)
    const outFile = path.join(TMP_DIR, `vm_out_${ts}.mp4`)
    try {
      const buf = await downloadMediaMessage(tMsg, 'buffer', {}, { logger, reuploadRequest: sock.updateMediaMessage })
      fs.writeFileSync(inFile, buf)
      const fArgs = cmd === 'togif'
        ? ['-y', '-i', inFile, '-t', '10', '-an', '-c:v', 'copy', outFile]
        : ['-y', '-i', inFile, '-an', '-c:v', 'copy', outFile]
      await execFileAsync('ffmpeg', fArgs, { timeout: 45000 })
      return await sock.sendMessage(jid, {
        video: fs.readFileSync(outFile),
        gifPlayback: cmd === 'togif',
        caption: cmd === 'togif' ? undefined : '🔇 *Muted Video*'
      }, { quoted: m })
    } catch (e) {
      return reply(`❌ Error: ${e.message}`)
    } finally {
      try { fs.unlinkSync(inFile) } catch {}
      try { fs.unlinkSync(outFile) } catch {}
    }
  }

  if (cmd === 'bass' || cmd === 'chipmunk' || cmd === 'speed') {
    const tMsg = getTargetMsg(content, m, jid)
    if (!tMsg.message?.audioMessage && !tMsg.message?.videoMessage) return reply(`🎧 Audio/Voice ekakata reply karala *${p}${cmd}* gahanna.`)
    const spd = Math.min(2.0, Math.max(0.5, Number(args[0]) || 1.5))
    const filter = cmd === 'bass'
      ? 'bass=g=12:f=110:w=0.6'
      : cmd === 'chipmunk'
        ? 'asetrate=44100*1.45,aresample=44100,atempo=0.85'
        : `atempo=${spd}`
    const inFile = path.join(TMP_DIR, `af_in_${ts}.mp4`)
    const outFile = path.join(TMP_DIR, `af_out_${ts}.mp3`)
    try {
      const buf = await downloadMediaMessage(tMsg, 'buffer', {}, { logger, reuploadRequest: sock.updateMediaMessage })
      fs.writeFileSync(inFile, buf)
      await execFileAsync('ffmpeg', ['-y', '-i', inFile, '-vn', '-af', filter, '-b:a', '128k', outFile], { timeout: 60000 })
      return await sock.sendMessage(jid, { audio: fs.readFileSync(outFile), mimetype: 'audio/mpeg', ptt: cmd === 'chipmunk' }, { quoted: m })
    } catch (e) {
      return reply(`❌ Audio effect fail: ${e.message}`)
    } finally {
      try { fs.unlinkSync(inFile) } catch {}
      try { fs.unlinkSync(outFile) } catch {}
    }
  }

  if (cmd === 'blur' || cmd === 'bw') {
    const tMsg = getTargetMsg(content, m, jid)
    if (!tMsg.message?.imageMessage) return reply(`🖼️ Photo ekakata reply karala *${p}${cmd}* gahanna.`)
    const inFile = path.join(TMP_DIR, `im_in_${ts}.jpg`)
    const outFile = path.join(TMP_DIR, `im_out_${ts}.jpg`)
    try {
      const buf = await downloadMediaMessage(tMsg, 'buffer', {}, { logger, reuploadRequest: sock.updateMediaMessage })
      fs.writeFileSync(inFile, buf)
      const vf = cmd === 'blur' ? 'boxblur=15:3' : 'format=gray'
      await execFileAsync('ffmpeg', ['-y', '-i', inFile, '-vf', vf, outFile], { timeout: 30000 })
      return await sock.sendMessage(jid, { image: fs.readFileSync(outFile), caption: `✨ *Crash Delta ${cmd.toUpperCase()}*` }, { quoted: m })
    } catch (e) {
      return reply(`❌ Photo edit fail: ${e.message}`)
    } finally {
      try { fs.unlinkSync(inFile) } catch {}
      try { fs.unlinkSync(outFile) } catch {}
    }
  }

  if (cmd === 'ttinfo') {
    if (!fullArg || !/tiktok\.com/i.test(fullArg)) {
      return reply(`📊 Usage: *${p}ttinfo https://vm.tiktok.com/...*`)
    }
    try {
      await reply('📊 *Fetching TikTok Stats...* ⏳')
      const { stdout } = await execFileAsync(
        'yt-dlp',
        ['--no-playlist', '--force-ipv4', '--dump-single-json', '--no-warnings', fullArg],
        { timeout: 45000, maxBuffer: 10 * 1024 * 1024 }
      )
      const d = JSON.parse(stdout)
      const fmt = (n) => (n != null ? Number(n).toLocaleString('en-US') : 'N/A')
      const cap = (d.description || d.title || '-').slice(0, 180)
      return reply(
        `📊 *TIKTOK VIDEO STATS* 🎬\n\n` +
        `👤 *Creator:* ${d.uploader || d.creator || d.uploader_id || 'Unknown'}\n` +
        `👁️ *Views:* ${fmt(d.view_count)}\n` +
        `❤️ *Likes:* ${fmt(d.like_count)}\n` +
        `💬 *Comments:* ${fmt(d.comment_count)}\n` +
        `🔁 *Shares:* ${fmt(d.repost_count)}\n` +
        `⏱️ *Duration:* ${d.duration_string || (d.duration ? d.duration + 's' : '-')}\n\n` +
        `📝 *Caption:*\n${cap}`
      )
    } catch (e) {
      return reply(`❌ Stats ganna bari una: ${e.message}`)
    }
  }

  if (cmd === 'hashtags' || cmd === 'tags') {
    if (!fullArg) return reply(`#️⃣ Usage: *${p}hashtags sinhala song edit*\n(Topic eka English akuren denna)`)
    const words = fullArg.toLowerCase().replace(/[^a-z0-9\s]/g, '').trim().split(/\s+/).filter(Boolean)
    const joined = words.join('')
    const wordTags = words.map(w => '#' + w)
    const low = fullArg.toLowerCase()

    let niche = ['#contentcreator', '#dailyvideo', '#reels']
    if (/song|music|cover|sing|audio|rap/.test(low)) niche = ['#sinhalasongs', '#slmusic', '#musicedit', '#songstatus', '#lyrics']
    else if (/game|gaming|ff|freefire|pubg|mlbb|cod/.test(low)) niche = ['#gaming', '#freefire', '#slgaming', '#gameplay', '#gamer']
    else if (/tech|code|bot|ai|app|phone|android/.test(low)) niche = ['#tech', '#sltech', '#coding', '#aitools', '#smartphone']
    else if (/car|bike|drift|edit|status|capcut/.test(low)) niche = ['#capcut', '#edit', '#velocity', '#statusvideo', '#4kedit']
    else if (/food|cook|kottu|recipe|eat/.test(low)) niche = ['#slfood', '#foodie', '#cooking', '#streetfood', '#yummy']
    else if (/travel|trip|nature|vlog|beach|hill/.test(low)) niche = ['#visitsrilanka', '#travel', '#nature', '#vlog', '#explore']
    else if (/cricket|match|sport|football|gym/.test(low)) niche = ['#srilankacricket', '#cricket', '#sports', '#highlights', '#fitness']
    else if (/love|sad|heart|crush|couple/.test(low)) niche = ['#love', '#feelings', '#romantic', '#sinhalastatus', '#hearttouching']
    else if (/fun|comedy|meme|joke|prank/.test(low)) niche = ['#slmemes', '#funny', '#comedy', '#sinhala', '#laugh']

    const allTags = [...new Set([
      ...(joined ? ['#' + joined] : []),
      ...wordTags,
      ...niche,
      '#srilanka', '#sltiktok', '#sinhala', '#fyp', '#foryou', '#foryoupage', '#viral', '#trending'
    ])]

    return reply(
      `#️⃣ *VIRAL HASHTAGS: ${fullArg.toUpperCase()}* 🔥\n\n` +
      `📋 *Copy karala danna:*\n${allTags.join(' ')}\n\n` +
      `✍️ *Caption Ideas:*\n` +
      `1️⃣ ${fullArg} ✨ Wait till the end! 👀🔥\n` +
      `2️⃣ Mewage ${fullArg} balanna kamathi kattiya? ❤️👇\n` +
      `3️⃣ Share with someone who needs to see this! 🚀`
    )
  }

}
