// Social fun — shaadi game (.marry .qubool .inkaar .divorce .partner) + GIF reactions (.hug .slap .kiss ...)
import fs from 'fs'
import store from '../../lib/store.js'
import { num, getContextInfo } from '../../lib/helpers.js'
import { tmp, clean, ff } from '../../lib/media-tools.js'

const target = (msg) => { const ci = getContextInfo(msg); return ci.mentionedJid?.[0] || ci.participant || null }

// ---------- Shaadi ----------
const PROPOSAL_MS = 120000
const proposals = new Map()   // "group|target" -> { from, t }
const couples = () => store.obj('married')   // num -> { jid, with, withJid, t }
const daysSince = (t) => Math.max(0, Math.floor((Date.now() - t) / 86400000))

function pendingFor (from, me) {
  const p = proposals.get(from + '|' + me)
  if (p && Date.now() - p.t < PROPOSAL_MS) return p
  proposals.delete(from + '|' + me)
  return null
}

const marryCmds = [
  { name: 'marry', aliases: ['shaadi', 'propose'], category: 'fun', group: true, desc: 'Shaadi ka paigham (.marry @user)',
    async run ({ msg, from, sender, reply, config }) {
      const to = target(msg)
      if (!to) return reply('.marry @user  💍')
      if (num(to) === num(sender)) return reply('Apne aap se shaadi? 😂 Koi aur dhoondo.')
      const c = couples()
      if (c[num(sender)]) return reply(`Tum pehle se @${c[num(sender)].with} ke saath shaadi-shuda ho! 😤 Pehle ${config.prefix}divorce`, { mentions: [c[num(sender)].withJid] })
      if (c[num(to)]) return reply(`@${num(to)} pehle se shaadi-shuda hai 💔`, { mentions: [to] })
      proposals.set(from + '|' + num(to), { from: sender, t: Date.now() })
      await reply(`💍 @${num(sender)} ne @${num(to)} ko shaadi ka paigham bheja hai!\n\n@${num(to)}, 2 minute mein jawab do:\n✅ ${config.prefix}qubool\n❌ ${config.prefix}inkaar`, { mentions: [sender, to] })
    } },
  { name: 'qubool', aliases: ['kabool', 'acceptmarry'], category: 'fun', group: true, desc: 'Shaadi ka paigham qubool',
    async run ({ from, sender, reply }) {
      const p = pendingFor(from, num(sender))
      if (!p) return reply('Tumhe koi paigham nahi aaya (ya 2 minute guzar gaye).')
      proposals.delete(from + '|' + num(sender))
      const c = couples()
      if (c[num(p.from)] || c[num(sender)]) return reply('Der ho gayi, koi pehle hi shaadi kar chuka 💔')
      const t = Date.now()
      c[num(p.from)] = { jid: p.from, with: num(sender), withJid: sender, t }
      c[num(sender)] = { jid: sender, with: num(p.from), withJid: p.from, t }
      store.save()
      await reply(`🎉💒 *Mubarak ho!*\n\n@${num(p.from)} ❤️ @${num(sender)}\nab shaadi-shuda hain! Qubool hai, qubool hai, qubool hai 💍\n\n🥳 Sab mithai khao! 🍬`, { mentions: [p.from, sender] })
    } },
  { name: 'inkaar', aliases: ['rejectmarry', 'nahi'], category: 'fun', group: true, desc: 'Shaadi ka paigham thukrao',
    async run ({ from, sender, reply }) {
      const p = pendingFor(from, num(sender))
      if (!p) return reply('Tumhe koi paigham nahi aaya.')
      proposals.delete(from + '|' + num(sender))
      await reply(`💔 @${num(sender)} ne @${num(p.from)} ka rishta thukra diya!\nKoi baat nahi, aur bhi hain duniya mein 😅`, { mentions: [sender, p.from] })
    } },
  { name: 'divorce', aliases: ['talaq', 'breakup'], category: 'fun', desc: 'Shaadi khatam',
    async run ({ sender, reply }) {
      const c = couples(); const me = c[num(sender)]
      if (!me) return reply('Tumhari shaadi hi nahi hui 😂')
      delete c[num(sender)]; delete c[me.with]; store.save()
      await reply(`💔 @${num(sender)} aur @${me.with} ki ${daysSince(me.t)} din ki shaadi khatam.\nAllah dono ko sabr de 😢`, { mentions: [sender, me.withJid] })
    } },
  { name: 'partner', aliases: ['spouse', 'mypartner', 'couple'], category: 'fun', desc: 'Kis ke saath shaadi hai',
    async run ({ msg, sender, reply }) {
      const who = target(msg) || sender
      const m = couples()[num(who)]
      if (!m) return reply(`@${num(who)} abhi kunwara/kunwari hai 😎`, { mentions: [who] })
      await reply(`💑 @${num(who)} ❤️ @${m.with}\n📅 Shaadi ko ${daysSince(m.t)} din ho gaye`, { mentions: [who, m.withJid] })
    } }
]

// ---------- GIF reactions (nekos.best, free) ----------
const REACTIONS = {
  hug: ['ko gale lagaya 🤗', ['jhappi']], kiss: ['ko kiss ki 😘', ['chumma']], slap: ['ko thappar mara 👋😵', ['thappar', 'chamaat']],
  punch: ['ko mukka mara 👊', ['mukka']], pat: ['ke sar par haath phera 🥰', ['patpat']], cuddle: ['ko pyar se lipta liya 🥹', []],
  poke: ['ko ungli ki 👉', []], bite: ['ko kaat liya 😬', []], laat: ['ko laat maari 🦵', []], wave: ['ko hath hilaya 👋', []],
  highfive: ['ke saath high-five 🙌', ['hi5']], cry: ['ke saamne ro diya 😭', []], dance: ['ke saath naacha 💃', []],
  smile: ['ko dekh kar muskuraya 😊', []], wink: ['ko aankh maari 😉', []], tickle: ['ko gudgudi ki 🤭', []], handhold: ['ka haath pakra 🤝', []],
  bonk: ['ke sar par danda mara 🔨', []], yeet: ['ko utha kar phenk diya 🚀', []], feed: ['ko khana khilaya 🍔', ['khilao']]
}
// nekos.best ke asal naam (kuch alag hain)
const API_NAME = { bonk: 'baka', laat: 'kick' }

async function reactionGif (kind) {
  const r = await fetch(`https://nekos.best/api/v2/${API_NAME[kind] || kind}`, { signal: AbortSignal.timeout(15000) })
  if (!r.ok) throw new Error('GIF nahi mila, thori der baad koshish karo.')
  const url = (await r.json()).results?.[0]?.url
  if (!url) throw new Error('GIF nahi mila.')
  const gif = Buffer.from(await (await fetch(url, { signal: AbortSignal.timeout(20000) })).arrayBuffer())
  // WhatsApp GIF asal mein chhota mp4 hota hai
  const inp = tmp('gif'); const out = tmp('mp4')
  try {
    fs.writeFileSync(inp, gif)
    await ff(['-i', inp, '-movflags', 'faststart', '-pix_fmt', 'yuv420p', '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', '-an', out])
    return fs.readFileSync(out)
  } finally { clean(inp, out) }
}

const reactionCmds = Object.entries(REACTIONS).map(([kind, [action, aliases]]) => ({
  name: kind, aliases, category: 'fun', desc: `GIF: kisi ${action.replace(/ [^\s]*$/, '')}`,
  async run ({ sock, msg, from, sender, reply }) {
    const to = target(msg)
    const text = to && num(to) !== num(sender)
      ? `@${num(sender)} ne @${num(to)} ${action}`
      : `@${num(sender)} ne sab ${action}`
    let video
    try { video = await reactionGif(kind) } catch (e) { return reply(text + `\n(${e.message})`, { mentions: [sender, to].filter(Boolean) }) }
    await sock.sendMessage(from, { video, gifPlayback: true, caption: text, mentions: [sender, to].filter(Boolean) }, { quoted: msg })
  }
}))

export default [...marryCmds, ...reactionCmds]
