// Fun extras — ludo (dice race), confess, couple, wasted/jail/triggered, fakeinfo, battle
import fs from 'fs'
import path from 'path'
import { fileURLToPath } from 'url'
import { downloadMediaMessage } from '@whiskeysockets/baileys'
import store from '../../lib/store.js'
import { toggleRun } from '../../lib/buttons.js'
import { tmp, clean, ff } from '../../lib/media-tools.js'
import { num, getContextInfo, getQuoted } from '../../lib/helpers.js'

const pick = (a) => a[Math.floor(Math.random() * a.length)]
const rnd = (a, b) => a + Math.floor(Math.random() * (b - a + 1))
const FONTS = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'assets', 'fonts')
const esc = (p) => p.replace(/\\/g, '/').replace(/:/g, '\\:')
const fontAnton = esc(path.join(FONTS, 'Anton-Regular.ttf'))
const fontText = esc(path.join(FONTS, 'Righteous-Regular.ttf'))
const target = (msg) => { const ci = getContextInfo(msg); return ci.mentionedJid?.[0] || ci.participant || null }
const me = (ctx) => ctx.msg.key.participantPn || ctx.sender   // asal number (lid groups mein bhi)
const same = (a, b) => num(a) === num(b)

// ================= LUDO (dice race) =================
// Sab 0 se shuru, 30 par pehle pohnchne wala jeetta. 6 aaye to ek aur bari. Kisi ke ghar par utro to woh wapas 0 par.
const LUDO_END = 30
const ludo = new Map()   // group -> { players: [{ jid, pos, color }], turn, started, t }
const COLORS = ['🔴', '🟢', '🟡', '🔵']
function ludoBoard (g) {
  return g.players.map(p => {
    const filled = Math.round(p.pos / LUDO_END * 10)
    return `${p.color} @${num(p.jid)}  ${'▰'.repeat(filled)}${'▱'.repeat(10 - filled)} ${p.pos}/${LUDO_END}`
  }).join('\n')
}
async function ludoCmd (ctx) {
  const { from, args, reply } = ctx
  const v = (args[0] || '').toLowerCase()
  let g = ludo.get(from)
  const who = me(ctx)
  const mentions = () => g.players.map(p => p.jid)
  if (!v || v === 'help') return reply('🎲 *Ludo (dice race)*\n\n.ludo new — naya game\n.ludo join — shamil ho (2-4 log)\n.ludo start — shuru\n.ludo roll (ya .lr) — dice phenko\n.ludo board — haal\n.ludo end — khatam\n\nQawaid: 30 par pehle pohncho. 6 = ek aur bari. Kisi ke ghar par utro to woh wapas 0 par 💥')
  if (v === 'new') {
    if (g && Date.now() - g.t < 600000) return reply('Pehle se game chal raha hai. .ludo end se khatam karo.')
    g = { players: [{ jid: who, pos: 0, color: COLORS[0] }], turn: 0, started: false, t: Date.now() }
    ludo.set(from, g)
    return reply(`🎲 Naya Ludo game! @${num(who)} shamil.\nBaqi log *.ludo join* likhein (2-4), phir *.ludo start*`, { mentions: [who] })
  }
  if (!g) return reply('Koi game nahi. *.ludo new* se shuru karo.')
  g.t = Date.now()
  if (v === 'join') {
    if (g.started) return reply('Game shuru ho chuka.')
    if (g.players.some(p => same(p.jid, who))) return reply('Tum pehle se shamil ho.')
    if (g.players.length >= 4) return reply('4 log poore ho gaye.')
    g.players.push({ jid: who, pos: 0, color: COLORS[g.players.length] })
    return reply(`✅ @${num(who)} shamil (${g.players.length}/4). Shuru: *.ludo start*`, { mentions: [who] })
  }
  if (v === 'start') {
    if (g.started) return reply('Pehle se chal raha hai.')
    if (g.players.length < 2) return reply('Kam az kam 2 log chahiye.')
    g.started = true
    return reply(`🎲 Game shuru!\n\n${ludoBoard(g)}\n\nPehli bari: ${g.players[0].color} @${num(g.players[0].jid)} — *.lr*`, { mentions: mentions() })
  }
  if (v === 'board') return reply(`🎲 *Ludo*\n\n${ludoBoard(g)}`, { mentions: mentions() })
  if (v === 'end') { ludo.delete(from); return reply('🛑 Ludo game khatam.') }
  if (v === 'roll') {
    if (!g.started) return reply('Game abhi shuru nahi hua (*.ludo start*).')
    const cur = g.players[g.turn]
    if (!same(cur.jid, who)) return reply(`Abhi ${cur.color} @${num(cur.jid)} ki bari hai.`, { mentions: [cur.jid] })
    const d = rnd(1, 6)
    let note = ''
    if (cur.pos + d > LUDO_END) note = `\n(${LUDO_END} se aage nahi ja sakte, exact chahiye)`
    else cur.pos += d
    for (const p of g.players) {
      if (p !== cur && p.pos === cur.pos && cur.pos > 0 && cur.pos < LUDO_END) { p.pos = 0; note += `\n💥 ${p.color} @${num(p.jid)} ko maar diya — wapas 0 par!` }
    }
    if (cur.pos === LUDO_END) {
      ludo.delete(from)
      return reply(`🎲 ${cur.color} ne *${d}* phenka...\n\n🏆 *@${num(cur.jid)} JEET GAYA!* 🎉\n\n${ludoBoard(g)}`, { mentions: mentions() })
    }
    if (d !== 6) g.turn = (g.turn + 1) % g.players.length
    const next = g.players[g.turn]
    return reply(`🎲 ${cur.color} @${num(cur.jid)} ne *${d}* phenka!${note}${d === 6 ? '\n✨ 6 aaya — ek aur bari!' : ''}\n\n${ludoBoard(g)}\n\nAgli bari: ${next.color} @${num(next.jid)} — *.lr*`, { mentions: mentions() })
  }
  return reply('.ludo help')
}

// ================= CONFESS =================
const confessCool = new Map()
async function confessGroups (sock, who) {
  const on = Object.keys(store.obj('confess')).filter(g => store.is('confess', g))
  const mine = []
  for (const g of on) {
    try {
      const meta = await sock.groupMetadata(g)
      if (meta.participants.some(p => [p.id, p.phoneNumber, p.lid].filter(Boolean).some(j => who.includes(num(j))))) mine.push({ id: g, name: meta.subject })
    } catch {}
  }
  return mine
}

// ================= DP EFFECTS =================
async function avatarBuf (ctx) {
  const { sock, msg } = ctx
  const q = getQuoted(msg)
  if (q?.message?.imageMessage) return downloadMediaMessage(q, 'buffer', {}, { logger: sock.logger, reuploadRequest: sock.updateMediaMessage })
  const who = target(msg) || me(ctx)
  const url = await sock.profilePictureUrl(who, 'image').catch(() => null)
  if (!url) throw new Error('Is bande ki DP nahi mili (chhupi hui hai). Kisi photo ko reply kar ke try karo.')
  const b = Buffer.from(await (await fetch(url, { signal: AbortSignal.timeout(15000) })).arrayBuffer())
  if (!isImg(b)) throw new Error('DP download nahi hui, dobara koshish karo.')
  return b
}
// sach mein tasveer hai? (jpg/png/webp/gif) — warna ffmpeg atak sakta hai
export const isImg = (b) => b?.length > 100 && (b[0] === 0xff && b[1] === 0xd8 || b[0] === 0x89 && b[1] === 0x50 || b.slice(8, 12).toString() === 'WEBP' || b.slice(0, 3).toString() === 'GIF')
const SQUARE = 'scale=512:512:force_original_aspect_ratio=increase,crop=512:512'
async function effect (kind, buf) {
  const inp = tmp('jpg'); const out = tmp(kind === 'triggered' ? 'mp4' : 'jpg')
  try {
    fs.writeFileSync(inp, buf)
    if (kind === 'wasted') {
      await ff(['-i', inp, '-vf', `${SQUARE},hue=s=0,eq=brightness=-0.06,drawbox=x=0:y=206:w=512:h=100:c=black@0.55:t=fill,` +
        `drawtext=fontfile='${fontAnton}':text='WASTED':fontsize=96:fontcolor=0xd63031:borderw=4:bordercolor=black:x=(w-text_w)/2:y=210`, '-frames:v', '1', '-q:v', '3', out])
    } else if (kind === 'jail') {
      let bars = ''
      for (let x = 20; x < 512; x += 62) bars += `,drawbox=x=${x}:y=0:w=16:h=512:c=0x2d3436@0.92:t=fill`
      await ff(['-i', inp, '-vf', `${SQUARE},hue=s=0.2${bars},drawbox=x=0:y=0:w=512:h=22:c=0x2d3436:t=fill,drawbox=x=0:y=490:w=512:h=22:c=0x2d3436:t=fill`, '-frames:v', '1', '-q:v', '3', out])
    } else {
      await ff(['-loop', '1', '-t', '2', '-i', inp, '-vf',
        `${SQUARE},colorchannelmixer=rr=1:gg=0.6:bb=0.6,fps=20,crop=470:470:'20+20*sin(n*2.7)':'20+20*cos(n*3.9)',scale=512:512,` +
        `drawbox=x=0:y=420:w=512:h=92:c=0xd63031:t=fill,drawtext=fontfile='${fontAnton}':text='TRIGGERED':fontsize=74:fontcolor=white:x='(w-text_w)/2+6*sin(n*5)':y=428`,
        '-pix_fmt', 'yuv420p', '-movflags', 'faststart', '-an', out])
    }
    return fs.readFileSync(out)
  } finally { clean(inp, out) }
}

// ================= FAKE INFO (sirf mazaq) =================
const F = {
  first: ['Pappu', 'Chintu', 'Bablu', 'Guddu', 'Munna', 'Pinky', 'Sweety', 'Golu', 'Bunty', 'Laddu'],
  last: ['Khan', 'Butt', 'Malik', 'Chaudhry', 'Sheikh', 'Mirza', 'Qureshi', 'Rajput'],
  city: ['Lahore', 'Karachi', 'Multan', 'Pindi', 'Faisalabad', 'Sialkot', 'Peshawar', 'Hyderabad'],
  job: ['Professional sone wala', 'Chai taster', 'WhatsApp group admin', 'Full-time crush dekhna', 'Part-time philosopher', 'Biryani inspector', 'Status updater', 'Meme engineer'],
  food: ['Biryani', 'Gol gappay', 'Nihari', 'Pakoray', 'Samosay', 'Chai + paapay', 'Halwa puri'],
  skill: ['Bina wajah hansna', 'Ghanton online rehna', 'Ammi se bach nikalna', 'Har baat par "acha"', 'Sirf stickers bhejna']
}
async function funCard (fields, avatar) {
  const txt = tmp('txt'); const av = tmp('jpg'); const out = tmp('jpg')
  try {
    fs.writeFileSync(txt, fields.map(([a, b]) => `${a}: ${b}`).join('\n'))
    const bg = 'gradients=s=900x580:c0=0xfd79a8:c1=0x6c5ce7:x0=0:y0=0:x1=900:y1=580:nb_colors=2:speed=0.00001:r=1,format=rgb24'
    const draw = `drawbox=x=20:y=20:w=860:h=540:c=white@0.85:t=6,` +
      `drawtext=fontfile='${fontAnton}':text='MAZAQ CARD - NOT REAL':fontsize=48:fontcolor=white:borderw=3:bordercolor=0x2d3436:x=(w-text_w)/2:y=34,` +
      `drawtext=fontfile='${fontText}':textfile='${esc(txt)}':expansion=none:fontsize=28:fontcolor=white:borderw=2:bordercolor=0x2d3436:line_spacing=14:x=300:y=130`
    if (avatar) {
      fs.writeFileSync(av, avatar)
      await ff(['-i', av, '-filter_complex', `${bg},${draw}[bg];[0:v]scale=230:230:force_original_aspect_ratio=increase,crop=230:230[a];[bg][a]overlay=45:140`, '-frames:v', '1', '-q:v', '3', out])
    } else {
      await ff(['-filter_complex', `${bg},${draw},drawbox=x=45:y=140:w=230:h=230:c=white@0.4:t=fill`, '-frames:v', '1', '-q:v', '3', out])
    }
    return fs.readFileSync(out)
  } finally { clean(txt, av, out) }
}

// ================= BATTLE =================
const battles = new Map()   // group -> { a, b, hp: {a,b}, heals: {a,b}, special: {a,b}, turn: 'a'|'b', accepted, t }
const bar = (hp) => '█'.repeat(Math.ceil(hp / 10)) + '░'.repeat(10 - Math.ceil(hp / 10)) + ` ${hp}`
function battleState (b) { return `❤️ @${num(b.a)}  ${bar(b.hp.a)}\n💙 @${num(b.b)}  ${bar(b.hp.b)}` }
function battleFor (ctx) {
  const b = battles.get(ctx.from)
  if (!b || !b.accepted) { ctx.reply('Koi battle nahi chal rahi. *.battle @user* se challenge karo.'); return null }
  if (Date.now() - b.t > 180000) { battles.delete(ctx.from); ctx.reply('⌛ Battle 3 minute se ruki hui thi, khatam.'); return null }
  const side = same(b.a, me(ctx)) ? 'a' : same(b.b, me(ctx)) ? 'b' : null
  if (!side) { ctx.reply('Tum is battle mein nahi ho.'); return null }
  if (b.turn !== side) { ctx.reply(`Abhi @${num(b[b.turn])} ki bari hai.`, { mentions: [b[b.turn]] }); return null }
  b.t = Date.now()
  return { b, side, other: side === 'a' ? 'b' : 'a' }
}
async function battleMove (ctx, kind) {
  const s = battleFor(ctx)
  if (!s) return
  const { b, side, other } = s
  let line
  if (kind === 'heal') {
    if (b.heals[side] <= 0) return ctx.reply('Heals khatam (3 hi milti hain). .attack karo!')
    const h = rnd(10, 20); b.heals[side]--; b.hp[side] = Math.min(100, b.hp[side] + h)
    line = `💚 @${num(b[side])} ne *${h}* HP heal kiya (${b.heals[side]} heal baqi)`
  } else if (kind === 'special') {
    if (b.special[side]) return ctx.reply('Special sirf ek dafa milta hai.')
    b.special[side] = true
    if (Math.random() < 0.5) line = `💨 @${num(b[side])} ka SPECIAL attack miss ho gaya! 😅`
    else { const d = rnd(30, 45); b.hp[other] = Math.max(0, b.hp[other] - d); line = `🌪️ @${num(b[side])} ka SPECIAL — *${d}* damage!! 💥` }
  } else {
    let d = rnd(8, 20); const crit = Math.random() < 0.12
    if (crit) d *= 2
    if (Math.random() < 0.08) line = `🙈 @${num(b[side])} ka waar khali gaya!`
    else { b.hp[other] = Math.max(0, b.hp[other] - d); line = `${pick(['👊', '🗡️', '🔥', '⚡'])} @${num(b[side])} ne *${d}* damage diya${crit ? ' (CRITICAL!)' : ''}` }
  }
  const mentions = [b.a, b.b]
  if (b.hp[other] <= 0) {
    battles.delete(ctx.from)
    return ctx.reply(`${line}\n\n${battleState(b)}\n\n🏆 *@${num(b[side])} JEET GAYA!* 🎉`, { mentions })
  }
  b.turn = other
  await ctx.reply(`${line}\n\n${battleState(b)}\n\nAb @${num(b[other])} ki bari: .attack / .heal / .special`, { mentions })
}

export default [
  { name: 'ludo', aliases: ['ludu', 'dicerace'], category: 'games', group: true, desc: 'Ludo jaisa dice race (2-4 log)', run: ludoCmd },
  { name: 'lr', aliases: ['ludoroll'], category: 'games', group: true, desc: 'Ludo mein dice phenko',
    run: (ctx) => ludoCmd({ ...ctx, args: ['roll'] }) },

  { name: 'confess', aliases: ['confession', 'secret'], category: 'fun', desc: 'Bina naam ke confession group mein (bot ke inbox se)',
    async run (ctx) {
      const { sock, msg, isGroup, text, reply, from } = ctx
      if (isGroup) {
        if (/^(on|off)$/i.test(ctx.args[0] || '')) {
          const meta = await sock.groupMetadata(from)
          const adm = meta.participants.find(p => [p.id, p.phoneNumber].some(j => same(j, me(ctx))))?.admin
          if (!adm && !ctx.isOwner) return reply('❌ Sirf admin on/off kar sakta hai.')
          return toggleRun(ctx, { key: 'confess', label: 'Confessions', on: '✅ Confessions ON — members bot ke inbox mein *.confess <baat>* likh kar bina naam ke yahan post kar sakte hain.' })
        }
        return reply(`💌 Confession bina naam ke hota hai — bot ke *inbox* mein likho:\n.confess <apni baat>\n\n${store.is('confess', from) ? '✅ Is group mein ON hai.' : 'Admin pehle on kare: .confess on'}`)
      }
      if (!text) return reply('.confess <apni baat>\n(Agar aap kai confession groups mein ho: .confess 2 <baat>)')
      const who = [num(msg.key.senderPn || ''), num(from), num(ctx.sender)].filter(Boolean)
      const left = (confessCool.get(who[0]) || 0) + 120000 - Date.now()
      if (left > 0) return reply(`⏳ ${Math.ceil(left / 1000)} second baad agla confession.`)
      const groups = await confessGroups(sock, who)
      if (!groups.length) return reply('Aap kisi aise group mein nahi jahan confessions ON hon.')
      let body = text; let g = groups[0]
      const m = /^(\d{1,2})\s+([\s\S]+)/.exec(text)
      if (groups.length > 1) {
        if (!m || !groups[+m[1] - 1]) return reply('Kaunse group mein? Number ke saath likho:\n\n' + groups.map((x, i) => `${i + 1}. ${x.name}`).join('\n') + '\n\nMisal: .confess 1 <baat>')
        g = groups[+m[1] - 1]; body = m[2]
      }
      if (body.length > 700) return reply('700 huroof se chhota likho.')
      const cnt = store.obj('confesscount'); cnt[g.id] = (cnt[g.id] || 0) + 1; store.save()
      await sock.sendMessage(g.id, { text: `💌 *Anonymous Confession #${cnt[g.id]}*\n\n${body}\n\n_— bina naam ke (bot ke inbox mein .confess likho)_` })
      confessCool.set(who[0], Date.now())
      await reply(`✅ Aap ka confession *${g.name}* mein bina naam ke post ho gaya 🤫`)
    } },

  { name: 'couple', aliases: ['jodi', 'aajkajodi', 'couplegc'], category: 'fun', group: true, desc: 'Aaj ka group couple 💑',
    async run ({ sock, from, reply }) {
      const day = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' })
      const saved = store.obj('couples')[from]
      if (saved?.day === day) return reply(`💑 *Aaj ka couple* (pehle hi chuna ja chuka)\n\n@${num(saved.a)} ❤️ @${num(saved.b)}\n\nKal naya couple banega 😄`, { mentions: [saved.a, saved.b] })
      const meta = await sock.groupMetadata(from)
      const ppl = meta.participants.map(p => p.id).filter(j => !same(j, sock.user?.id) && !same(j, sock.user?.lid || ''))
      if (ppl.length < 2) return reply('Group mein kam log hain.')
      const a = pick(ppl); let b = pick(ppl); while (b === a) b = pick(ppl)
      store.obj('couples')[from] = { day, a, b }; store.save()
      await reply(`💑 *Aaj ka Couple* 💑\n\n@${num(a)} ❤️ @${num(b)}\n\n${pick(['Mubarak ho! 🎉', 'Rab ne bana di jodi 😍', 'Shaadi ki mithai kab? 🍬', 'Kya baat hai! 🔥'])}`, { mentions: [a, b] })
    } },

  ...['wasted', 'jail', 'triggered'].map(kind => ({
    name: kind, aliases: kind === 'jail' ? ['jailed', 'qaid'] : kind === 'wasted' ? ['gta'] : ['trigger'], category: 'fun',
    desc: `DP par "${kind}" effect (@user / photo reply)`,
    async run (ctx) {
      const out = await effect(kind, await avatarBuf(ctx))
      const t = target(ctx.msg)
      const caption = t ? `@${num(t)} ${kind === 'jail' ? 'jail mein 🚔' : kind === 'wasted' ? 'WASTED 💀' : 'TRIGGERED 😡'}` : undefined
      const opts = { caption, mentions: t ? [t] : [] }
      if (kind === 'triggered') return ctx.sock.sendMessage(ctx.from, { video: out, gifPlayback: true, ...opts }, { quoted: ctx.msg })
      await ctx.sock.sendMessage(ctx.from, { image: out, ...opts }, { quoted: ctx.msg })
    }
  })),

  { name: 'fakeinfo', aliases: ['funcard', 'mazaqcard'], category: 'fun', desc: 'Mazaq wala ID card (asli nahi) 😂',
    async run (ctx) {
      const who = target(ctx.msg) || me(ctx)
      const name = `${pick(F.first)} ${pick(F.last)}`
      const fields = [['Naam', name], ['Umar', rnd(16, 60) + ' saal (dil se 18)'], ['Sheher', pick(F.city)], ['Kaam', pick(F.job)],
        ['Pasandida khana', pick(F.food)], ['Khaas hunar', pick(F.skill)], ['IQ', rnd(3, 250)], ['Shaadi ke chances', rnd(0, 100) + '%']]
      const url = await ctx.sock.profilePictureUrl(who, 'image').catch(() => null)
      let av = null
      if (url) try { av = Buffer.from(await (await fetch(url, { signal: AbortSignal.timeout(15000) })).arrayBuffer()); if (!isImg(av)) av = null } catch {}
      const img = await funCard(fields, av)
      await ctx.sock.sendMessage(ctx.from, { image: img, caption: `😂 @${num(who)} ka *Mazaq Card*\n_Sab kuch random hai, asli nahi!_`, mentions: [who] }, { quoted: ctx.msg })
    } },

  { name: 'battle', aliases: ['fight', 'ladai'], category: 'games', group: true, desc: 'Do log ki HP battle (.battle @user)',
    async run (ctx) {
      const { from, args, reply } = ctx
      const who = me(ctx)
      const b = battles.get(from)
      if (/^(accept|haan|qubool)$/i.test(args[0] || '')) {
        if (!b || b.accepted || !same(b.b, who)) return reply('Tumhe koi challenge nahi mila.')
        b.accepted = true; b.t = Date.now()
        return reply(`⚔️ *Battle shuru!*\n\n${battleState(b)}\n\nPehli bari @${num(b.a)}: .attack / .heal / .special`, { mentions: [b.a, b.b] })
      }
      if (/^(end|stop|khatam)$/i.test(args[0] || '')) { battles.delete(from); return reply('🛑 Battle khatam.') }
      if (b && Date.now() - b.t < 180000) return reply('Pehle se battle chal rahi hai (.battle end).')
      const t = target(ctx.msg)
      if (!t || same(t, who)) return reply('.battle @user — challenge karo\nWoh *.battle accept* likhe\nChalein: .attack (8-20) · .heal (3 dafa) · .special (ek dafa, 30-45, 50% miss)')
      battles.set(from, { a: who, b: t, hp: { a: 100, b: 100 }, heals: { a: 3, b: 3 }, special: { a: false, b: false }, turn: 'a', accepted: false, t: Date.now() })
      await reply(`⚔️ @${num(who)} ne @${num(t)} ko battle ka challenge diya!\n\n@${num(t)}, qubool hai to *.battle accept* likho (3 minute)`, { mentions: [who, t] })
    } },
  { name: 'attack', aliases: ['waar', 'hit'], category: 'games', group: true, desc: 'Battle: waar karo', run: (ctx) => battleMove(ctx, 'attack') },
  { name: 'heal', aliases: ['ilaj'], category: 'games', group: true, desc: 'Battle: HP wapas lo', run: (ctx) => battleMove(ctx, 'heal') },
  { name: 'special', aliases: ['ulti'], category: 'games', group: true, desc: 'Battle: special waar', run: (ctx) => battleMove(ctx, 'special') }
]
