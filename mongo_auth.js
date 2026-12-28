import { MongoClient } from 'mongodb'
import { initAuthCreds, BufferJSON, proto } from 'baileys'

let db = null

export async function initMongo(uri) {
  if (!uri || db) return db
  const client = new MongoClient(uri)
  await client.connect()
  db = client.db('crash_delta')
  console.log('🗄️ Connected to MongoDB!')
  return db
}

export async function loadAllMongoSettings(defaultSettings) {
  const map = new Map()
  if (!db) return map
  const rows = await db.collection('bot_settings').find({}).toArray()
  for (const r of rows) map.set(r._id, { ...defaultSettings, ...r.settings })
  return map
}

export function saveMongoSettings(num, settings) {
  if (!db) return
  db.collection('bot_settings').updateOne({ _id: num }, { $set: { settings } }, { upsert: true }).catch(() => {})
}

export async function getRegisteredMongoNumbers() {
  if (!db) return []
  const rows = await db.collection('auth_sessions').find({ key: 'creds' }).toArray()
  const nums = []
  for (const r of rows) {
    try {
      const c = JSON.parse(r.data, BufferJSON.reviver)
      if (c?.registered) nums.push(r.number)
    } catch {}
  }
  return nums
}

export async function clearMongoAuth(number) {
  if (!db) return
  await db.collection('auth_sessions').deleteMany({ number })
}

export async function useMongoAuthState(number) {
  const col = db.collection('auth_sessions')
  const readData = async (id) => {
    const doc = await col.findOne({ _id: `${number}:${id}` })
    return doc ? JSON.parse(doc.data, BufferJSON.reviver) : null
  }
  const writeData = async (id, data) => {
    await col.updateOne(
      { _id: `${number}:${id}` },
      { $set: { number, key: id, data: JSON.stringify(data, BufferJSON.replacer) } },
      { upsert: true }
    )
  }
  const creds = (await readData('creds')) || initAuthCreds()

  return {
    state: {
      creds,
      keys: {
        get: async (type, ids) => {
          const out = {}
          if (!ids.length) return out
          const docs = await col.find({ _id: { $in: ids.map(id => `${number}:${type}-${id}`) } }).toArray()
          const byId = new Map(docs.map(d => [d.key, d.data]))
          for (const id of ids) {
            const raw = byId.get(`${type}-${id}`)
            if (raw) {
              let val = JSON.parse(raw, BufferJSON.reviver)
              if (type === 'app-state-sync-key' && val) val = proto.Message.AppStateSyncKeyData.fromObject(val)
              out[id] = val
            }
          }
          return out
        },
        set: async (data) => {
          const ops = []
          for (const cat in data) {
            for (const id in data[cat]) {
              const val = data[cat][id]
              const key = `${cat}-${id}`
              if (val) {
                ops.push({
                  updateOne: {
                    filter: { _id: `${number}:${key}` },
                    update: { $set: { number, key, data: JSON.stringify(val, BufferJSON.replacer) } },
                    upsert: true
                  }
                })
              } else {
                ops.push({ deleteOne: { filter: { _id: `${number}:${key}` } } })
              }
            }
          }
          if (ops.length) await col.bulkWrite(ops)
        }
      }
    },
    saveCreds: () => writeData('creds', creds)
  }
}
