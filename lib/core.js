// Shared registry — plugins aur engine dono yahan se import karte hain.
// (index.js se import karne par circular deadlock ho jata tha, is liye alag.)
import 'dotenv/config'
import http from 'http'
import https from 'https'

// YouTube ab 16KB se lambe response headers bhejta hai; Node ki default had par yt-search
// "Parse Error: Header overflow" deta hai (.play .vid .yts). Har request ki had 64KB.
// (--max-http-header-size flag har jagah nahi lagta: Termux, Heroku, Docker; is liye yahan.)
for (const mod of [http, https]) {
  for (const fn of ['request', 'get']) {
    const orig = mod[fn]
    mod[fn] = function (...args) {
      const i = args.findIndex(a => a && typeof a === 'object' && !(a instanceof URL))
      if (i >= 0) args[i] = { maxHeaderSize: 65536, ...args[i] }
      else args.splice(typeof args[0] === 'function' ? 0 : 1, 0, { maxHeaderSize: 65536 })
      return orig.apply(this, args)
    }
  }
}

// Termux khud PREFIX variable rakhta hai (/data/data/com.termux/files/usr) aur dotenv usay
// badalta nahi. Is liye BOT_PREFIX pehle, aur path jaisa PREFIX ignore.
function readPrefix () {
  const p = (process.env.BOT_PREFIX || process.env.PREFIX || '').trim()
  return p && p.length <= 3 && !p.includes('/') ? p : '.'
}

export const config = {
  name: process.env.BOT_NAME || 'Golden MD',
  prefix: readPrefix(),
  owner: (process.env.OWNER_NUMBER || '').replace(/\D/g, ''),
  pairing: (process.env.PAIRING_NUMBER || '').replace(/\D/g, ''),
  mode: process.env.MODE || 'public',
  start: Date.now()
}

export const commands = new Map()   // name/alias -> command
export const hooks = []             // har message par chalne wale passive hooks
export const groupHooks = []        // group join/leave par chalne wale hooks (plugin: export onGroup)
export const socketHooks = []       // har naye socket par ek dafa (plugin: export onSocket) — call events, timers
export const stats = { cmds: 0, by: {} }   // is run mein kitni commands chali
