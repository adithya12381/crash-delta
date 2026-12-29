import { FFMPEG_BIN, getYtDlpBin, getMediaInfo, synthEdgeVoice, ensureYtDlp } from './bins.js'
import fs from 'fs'
import path from 'path'
import { execFile } from 'child_process'
import { promisify } from 'util'
import PDFDocument from 'pdfkit'
import { normalizeMessageContent, downloadMediaMessage } from 'baileys'

const execFileAsync = promisify(execFile)
const pdfQueue = new Map()

export const proAliases = ['ai', 'topdf', 'addpdf', 'makepdf', 'compress', 'adscript']

export async function askGemini(apiKey, prompt) {
  const models = ['gemini-3.6-flash', 'gemini-3.5-flash']
  for (const model of models) {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
        body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }] })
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

function imagesToPdf(buffers) {
  return new Promise((resolve, reject) => {
    try {
      const doc = new PDFDocument({ autoFirstPage: false })
      const chunks = []
      doc.on('data', c => chunks.push(c))
      doc.on('end', () => resolve(Buffer.concat(chunks)))
      doc.on('error', reject)
      for (const buf of buffers) {
        const img = doc.openImage(buf)
        doc.addPage({ size: [img.width, img.height] })
        doc.image(img, 0, 0)
      }
      doc.end()
    } catch (e) { reject(e) }
  })
}

export async function handleProCommand(ctx) {
  const { sock, m, jid, content, cmd, fullArg, prefix, curSettings, TMP_DIR, logger } = ctx
  const reply = (text) => sock.sendMessage(jid, { text }, { quoted: m })
  const p = prefix
  const ts = Date.now()

  if (cmd === 'ai') {
    if (!fullArg) return reply(`🧠 Usage: *${p}ai Lankawe pradana nagaraya mokakda?*`)
    const key = curSettings.geminiKey || process.env.GEMINI_API_KEY
    if (!key) return reply('🔑 Website eke Settings walata gihin free *Gemini API Key* eka danna (aistudio.google.com).')
    try {
      await reply('🧠 *Thinking...* ⏳')
      const ans = await askGemini(key, fullArg)
      return reply(`🤖 *${curSettings.botName} AI:*\n\n${ans}`)
    } catch (e) { return reply(`❌ AI error: ${e.message}`) }
  }

  if (cmd === 'topdf' || cmd === 'addpdf') {
    const tMsg = getTargetMsg(content, m, jid)
    if (!tMsg.message?.imageMessage) return reply(`📄 Photo ekakata reply karala *${p}${cmd}* gahanna.`)
    try {
      const buf = await downloadMediaMessage(tMsg, 'buffer', {}, { logger, reuploadRequest: sock.updateMediaMessage })
      if (cmd === 'topdf') {
        const pdfBuf = await imagesToPdf([buf])
        const name = (fullArg || `CrashDelta_${ts}`).replace(/[^a-zA-Z0-9_-]/g, '')
        return sock.sendMessage(jid, { document: pdfBuf, mimetype: 'application/pdf', fileName: `${name}.pdf` }, { quoted: m })
      }
      const list = pdfQueue.get(jid) || []
      if (list.length >= 15) return reply(`❌ Max 15 pages! Dan *${p}makepdf* gahanna.`)
      list.push(buf)
      pdfQueue.set(jid, list)
      return reply(`📄 *Page ${list.length}* ekathu una! Thawa add karanna ho *${p}makepdf* gahanna.`)
    } catch (e) { return reply(`❌ PDF error: ${e.message}`) }
  }

  if (cmd === 'makepdf') {
    const list = pdfQueue.get(jid)
    if (!list?.length) return reply(`📄 Mulinma photos walata reply karala *${p}addpdf* gahanna.`)
    try {
      const pdfBuf = await imagesToPdf(list)
      pdfQueue.delete(jid)
      const name = (fullArg || `CrashDelta_${ts}`).replace(/[^a-zA-Z0-9_-]/g, '')
      return sock.sendMessage(jid, { document: pdfBuf, mimetype: 'application/pdf', fileName: `${name}.pdf` }, { quoted: m })
    } catch (e) { return reply(`❌ PDF fail: ${e.message}`) }
  }

  if (cmd === 'compress') {
    const tMsg = getTargetMsg(content, m, jid)
    if (!tMsg.message?.videoMessage) return reply(`🗜️ Video ekakata reply karala *${p}compress* gahanna.`)
    const inFile = path.join(TMP_DIR, `cmp_in_${ts}.mp4`)
    const outFile = path.join(TMP_DIR, `cmp_out_${ts}.mp4`)
    try {
      const buf = await downloadMediaMessage(tMsg, 'buffer', {}, { logger, reuploadRequest: sock.updateMediaMessage })
      if (buf.length > 60 * 1024 * 1024) return reply('❌ 60MB walata adu video ekak denna.')
      fs.writeFileSync(inFile, buf)
      const beforeMB = (buf.length / (1024 * 1024)).toFixed(2)
      await reply(`🗜️ *Compressing (${beforeMB} MB)...* ⏳`)
      await execFileAsync(FFMPEG_BIN, [
        '-y', '-i', inFile, '-vcodec', 'libx264', '-crf', '30', '-preset', 'ultrafast',
        '-vf', "scale='min(720,iw)':-2", '-acodec', 'aac', '-b:a', '64k', '-movflags', '+faststart', outFile
      ], { timeout: 150000 })
      const outBuf = fs.readFileSync(outFile)
      const afterMB = (outBuf.length / (1024 * 1024)).toFixed(2)
      return sock.sendMessage(jid, { video: outBuf, caption: `🗜️ *Compressed:* ${beforeMB} MB ➔ *${afterMB} MB*` }, { quoted: m })
    } catch (e) { return reply(`❌ Compress fail: ${e.message}`) }
    finally { try { fs.unlinkSync(inFile) } catch {} try { fs.unlinkSync(outFile) } catch {} }
  }

  if (cmd === 'adscript') {
    if (!fullArg) return reply(`✍️ Usage: *${p}adscript Smart Watch Rs. 3500*`)
    const key = curSettings.geminiKey || process.env.GEMINI_API_KEY
    if (key) {
      try {
        await reply('✍️ *Writing Ad Scripts with AI...* ⏳')
        const prompt = `Write 3 short, energetic 15-second advertisement voiceover scripts for "${fullArg}" (2 in natural Sinhala Unicode script, 1 in English). Return ONLY the ready-to-read scripts cleanly numbered 1, 2, 3.`
        const ans = await askGemini(key, prompt)
        return reply(`🎙️ *AD SCRIPTS FOR:* ${fullArg}\n\n${ans}\n\n💡 _Copy karala *${p}ad* ekata danna!_`)
      } catch {}
    }
    return reply(
      `🎙️ *AD SCRIPTS FOR: ${fullArg}*\n\n` +
      `1️⃣ *(සිංහල):*\nසුපිරිම තත්ත්වයේ ${fullArg} දැන් අපෙන්! විශේෂ වට්ටම් සහිතව අදම ඇණවුම් කරන්න. වගකීමක් සහිතව ඔබේ අතටම!\n\n` +
      `2️⃣ *(සිංහල - Fast):*\nඔබත් හොයන්නේ හොඳම ${fullArg} ද? එහෙනම් දැන්ම අපව අමතන්න! සීමිත තොග පමණයි — අදම වෙන් කරගන්න!\n\n` +
      `3️⃣ *(English):*\nUpgrade your style today with our brand new ${fullArg}! Best quality at an unbeatable price. Order yours now while stocks last!\n\n` +
      `💡 _Meeka copy karala *${p}ad* ekata danna!_`
    )
  }
}
