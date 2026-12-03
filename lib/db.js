// MongoDB backup — Heroku jaisi hosting jahan restart par files mit jati hain.
// MONGODB_URI ho to: har user ki session (creds + pre-keys + app-state keys) aur bot settings
// (data.json) MongoDB mein. Server start par wapas files bana di jati hain, bot khud on.
// MONGODB_URI na ho to kuch nahi hota (VPS/Termux pehle jaisa).
// Note: yeh file store.js/session.js import nahi karti — unse PEHLE chalti hai.
import fs from 'fs'
import path from 'path'

const URI = (process.env.MONGODB_URI || '').trim()
export const dbOn = !!URI
let sessionsCol = null
let kvCol = null

// session folder ki sirf zaroori files (baqi signal sessions WhatsApp khud dobara bana leta hai)
const KEEP = /^(creds\.json|pre-key-.+\.json|app-state-sync-key-.+\.json|\.sid|\.sid-sent|\.moved)$/

export async function initDb () {
  if (!URI) return false
  const { MongoClient } = await import('mongodb')
  const client = new MongoClient(URI, { serverSelectionTimeoutMS: 15000 })
  await client.connect()
  const db = client.db(process.env.MONGODB_DB || 'goldenmd')
  sessionsCol = db.collection('sessions')
  kvCol = db.collection('kv')
  console.log('🍃 MongoDB connected')
  return true
}

// Server start: MongoDB se sab sessions aur settings wapas disk par
export async function restoreAll (sessDir, dataFile) {
  if (!sessionsCol) return 0
  let n = 0
  for await (const doc of sessionsCol.find({})) {
    if (!/^\d+$/.test(doc._id) || !doc.files?.['creds.json']) continue
    const dir = path.join(sessDir, doc._id)
    fs.mkdirSync(dir, { recursive: true })
    for (const [name, text] of Object.entries(doc.files)) {
      if (KEEP.test(name)) fs.writeFileSync(path.join(dir, name), text)
    }
    n++
  }
  const kv = await kvCol.findOne({ _id: 'data' })
  if (kv?.json && dataFile) fs.writeFileSync(dataFile, kv.json)
  console.log(`🍃 MongoDB se ${n} sessions wapas aayi` + (kv?.json ? ' + settings' : ''))
  return n
}

// Session folder ka snapshot MongoDB mein (debounce: ek number par 3s mein ek dafa)
const timers = new Map()
export function backupSession (number, dir, delay = 3000) {
  if (!sessionsCol || !/^\d+$/.test(number)) return
  clearTimeout(timers.get(number))
  timers.set(number, setTimeout(async () => {
    timers.delete(number)
    try {
      if (!fs.existsSync(path.join(dir, 'creds.json'))) return
      // sirf linked session (adhoori pairing save nahi)
      if (!JSON.parse(fs.readFileSync(path.join(dir, 'creds.json'), 'utf8')).account) return
      const files = {}
      for (const name of fs.readdirSync(dir)) {
        if (KEEP.test(name)) files[name] = fs.readFileSync(path.join(dir, name), 'utf8')
      }
      await sessionsCol.replaceOne({ _id: number }, { _id: number, files, at: new Date() }, { upsert: true })
    } catch (e) { console.error('mongo backup:', number, e.message) }
  }, delay))
}

export async function removeSession (number) {
  if (!sessionsCol) return
  clearTimeout(timers.get(number)); timers.delete(number)
  try { await sessionsCol.deleteOne({ _id: number }) } catch (e) { console.error('mongo delete:', e.message) }
}

// Settings (data.json) — store.js har save par bulata hai; 5s debounce
let kvTimer = null
let kvLatest = null
export function backupData (json) {
  if (!kvCol) return
  kvLatest = json
  if (kvTimer) return
  kvTimer = setTimeout(async () => {
    kvTimer = null
    try { await kvCol.replaceOne({ _id: 'data' }, { _id: 'data', json: kvLatest, at: new Date() }, { upsert: true }) }
    catch (e) { console.error('mongo settings:', e.message) }
  }, 5000)
}
