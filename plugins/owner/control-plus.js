// Control plus — .disable/.enable (group mein command band), .ban/.unban (bot use se roko), .cmdstats
import store from '../../lib/store.js'
import { commands } from '../../lib/core.js'
import { num, getContextInfo, findPart } from '../../lib/helpers.js'

const LOCKED = new Set(['enable', 'disable', 'menu', 'ban', 'unban'])   // inhein band nahi kar sakte

// mention / reply / number se bande ke saare numbers (lid + asal number dono)
async function targetNums (ctx) {
  const ci = getContextInfo(ctx.msg)
  let jid = ci.mentionedJid?.[0] || ci.participant
  if (!jid) { const d = (ctx.text || '').replace(/\D/g, ''); if (d.length >= 8) jid = d + '@s.whatsapp.net' }
  if (!jid) return null
  const ids = new Set([num(jid)])
  if (ctx.isGroup) {
    try { const p = findPart(await ctx.sock.groupMetadata(ctx.from), jid); for (const x of [p?.id, p?.jid, p?.lid, p?.phoneNumber]) if (x) ids.add(num(x)) } catch {}
  }
  return { jid, ids: [...ids] }
}

const cmdName = (t) => commands.get(String(t || '').toLowerCase().replace(/^[^\w]+/, ''))?.name

export default [
  { name: 'disable', aliases: ['disablecmd', 'cmdoff'], category: 'group', group: true, admin: true, desc: 'Is group mein koi command band (.disable play)',
    async run (ctx) {
      const all = store.obj('disabled'); const list = (all[ctx.from] ||= [])
      if (!ctx.text) return ctx.reply(`.disable <command>\nMisal: ${ctx.config.prefix}disable play\n\n🚫 Band: ${list.length ? list.map(n => ctx.config.prefix + n).join(', ') : 'koi nahi'}`)
      const done = []; const bad = []
      for (const w of ctx.text.split(/[\s,]+/).filter(Boolean)) {
        const n = cmdName(w)
        if (!n || LOCKED.has(n)) { bad.push(w); continue }
        if (!list.includes(n)) list.push(n)
        done.push(ctx.config.prefix + n)
      }
      store.save()
      await ctx.reply((done.length ? `🚫 Band: ${done.join(', ')}\n(Owner ke liye chalti rahegi. Wapas: ${ctx.config.prefix}enable ${done[0].slice(ctx.config.prefix.length)})` : '') +
        (bad.length ? `\n⚠️ Nahi mili ya band nahi ho sakti: ${bad.join(', ')}` : ''))
    } },
  { name: 'enable', aliases: ['enablecmd', 'cmdon'], category: 'group', group: true, admin: true, desc: 'Band command wapas chalu (.enable play / .enable all)',
    async run (ctx) {
      const all = store.obj('disabled'); const list = (all[ctx.from] ||= [])
      if (!ctx.text) return ctx.reply(`.enable <command>   ya   .enable all\n\n🚫 Band: ${list.length ? list.map(n => ctx.config.prefix + n).join(', ') : 'koi nahi'}`)
      if (/^all$/i.test(ctx.text.trim())) { delete all[ctx.from]; store.save(); return ctx.reply('✅ Saari commands is group mein chalu.') }
      const names = ctx.text.split(/[\s,]+/).map(cmdName).filter(Boolean)
      all[ctx.from] = list.filter(n => !names.includes(n)); store.save()
      await ctx.reply(names.length ? `✅ Chalu: ${names.map(n => ctx.config.prefix + n).join(', ')}` : '⚠️ Command nahi mili.')
    } },

  { name: 'ban', aliases: ['banuser', 'botban'], category: 'owner', owner: true, desc: 'Bande ko bot use karne se roko (.ban @user)',
    async run (ctx) {
      const t = await targetNums(ctx)
      if (!t) return ctx.reply('.ban @user   (ya kisi ke message par reply karke .ban)')
      if (t.ids.includes(ctx.config.owner)) return ctx.reply('Owner ko ban nahi kar sakte 😅')
      const all = store.obj('banned'); const list = (all[ctx.config.scope('global')] ||= [])
      for (const n of t.ids) if (!list.includes(n)) list.push(n)
      store.save()
      await ctx.reply(`⛔ @${num(t.jid)} ab bot use nahi kar sakta.\nWapas: ${ctx.config.prefix}unban @user`, { mentions: [t.jid] })
    } },
  { name: 'unban', aliases: ['unbanuser', 'botunban'], category: 'owner', owner: true, desc: 'Ban hataao (.unban @user)',
    async run (ctx) {
      const t = await targetNums(ctx)
      if (!t) return ctx.reply('.unban @user   ya   .unban 923001234567')
      const all = store.obj('banned'); const key = ctx.config.scope('global')
      const before = (all[key] || []).length
      all[key] = (all[key] || []).filter(n => !t.ids.includes(n)); store.save()
      await ctx.reply(all[key].length < before ? `✅ @${num(t.jid)} ab bot use kar sakta hai.` : 'Yeh banda ban nahi tha.', { mentions: [t.jid] })
    } },
  { name: 'banlist', aliases: ['listban', 'bannedlist'], category: 'owner', owner: true, desc: 'Ban users ki list',
    async run (ctx) {
      const list = store.obj('banned')[ctx.config.scope('global')] || []
      // @lid wale lambe ids (15 digit) chhod kar asal numbers dikhao
      const shown = list.filter(n => n.length <= 13)
      await ctx.reply(list.length ? `⛔ *Ban users (${shown.length || list.length})*\n\n${(shown.length ? shown : list).map((n, i) => `${i + 1}. +${n}`).join('\n')}` : 'Koi ban nahi.')
    } },

  { name: 'cmdstats', aliases: ['topcmds', 'cmdusage'], category: 'owner', owner: true, desc: 'Kaun si command kitni dafa chali',
    async run (ctx) {
      const cs = store.obj('cmdstats')[ctx.config.scope('global')] || {}
      const top = Object.entries(cs).sort((a, b) => b[1] - a[1])
      if (!top.length) return ctx.reply('Abhi koi data nahi.')
      const total = top.reduce((s, [, c]) => s + c, 0)
      const medal = ['🥇', '🥈', '🥉']
      await ctx.reply(`📊 *Command Stats*\nKul: ${total} dafa • ${top.length} commands\n\n` +
        top.slice(0, 15).map(([n, c], i) => `${medal[i] || `${i + 1}.`} ${ctx.config.prefix}${n} — ${c}`).join('\n'))
    } }
]
