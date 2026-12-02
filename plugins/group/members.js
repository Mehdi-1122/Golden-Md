import { num, getContextInfo } from '../../lib/helpers.js'

const targets = (msg, args) => {
  const ci = getContextInfo(msg)
  if (ci.mentionedJid?.length) return ci.mentionedJid
  if (ci.participant) return [ci.participant]
  return args.filter(a => /\d{6,}/.test(a)).map(a => a.replace(/\D/g, '') + '@s.whatsapp.net')
}

// groupParticipantsUpdate ka nateeja saaf alfaaz mein (pehle kick/promote/demote khamosh rehti thin)
const STATUS = { 401: '❌ bot ko block kiya hua hai', 403: '❌ privacy ki wajah se add nahi hua (invite link bhejo)', 408: '❌ abhi group chhoda tha, thori der baad', 409: 'ℹ️ pehle se hai', 500: '❌ group full hai' }
async function update (sock, from, t, action, done, reply) {
  const r = await sock.groupParticipantsUpdate(from, t, action)
  const list = Array.isArray(r) ? r : t.map(jid => ({ jid, status: '200' }))
  const lines = list.map(x => `@${num(x.jid)} ${String(x.status) === '200' ? done : (STATUS[x.status] || '❌ ' + x.status)}`)
  await reply(lines.join('\n'), { mentions: list.map(x => x.jid).filter(Boolean) })
}

export default [
  { name: 'tagall', aliases: ['everyone'], category: 'group', group: true, admin: true,
    desc: 'Sab ko tag',
    async run ({ sock, from, text, msg }) {
      const meta = await sock.groupMetadata(from)
      const ids = meta.participants.map(p => p.id)
      const t = `📢 ${text || 'Attention'}\n\n` + meta.participants.map(p => `@${num(p.id)}`).join('\n')
      await sock.sendMessage(from, { text: t, mentions: ids }, { quoted: msg })
    } },
  { name: 'hidetag', aliases: ['htag'], category: 'group', group: true, admin: true,
    desc: 'Bina @ sab ko msg',
    async run ({ sock, from, text }) {
      const meta = await sock.groupMetadata(from)
      await sock.sendMessage(from, { text: text || '📢', mentions: meta.participants.map(p => p.id) })
    } },
  { name: 'kick', aliases: ['remove'], category: 'group', group: true, admin: true,
    desc: 'Member nikaalo',
    async run ({ sock, from, msg, args, reply }) {
      const t = targets(msg, args)
      if (!t.length) return reply('Kisi ko tag/reply karein ya number dein.')
      await update(sock, from, t, 'remove', 'ko nikal diya ✅', reply)
    } },
  { name: 'add', category: 'group', group: true, admin: true, desc: 'Number add karo',
    async run ({ sock, from, args, reply }) {
      const t = args.filter(a => /\d{6,}/.test(a)).map(a => a.replace(/\D/g, '') + '@s.whatsapp.net')
      if (!t.length) return reply('Number dein: .add 923001234567')
      await update(sock, from, t, 'add', 'add ho gaya ✅', reply)
    } },
  { name: 'promote', category: 'group', group: true, owner: true, desc: 'Admin banao (sirf bot owner)',
    async run ({ sock, from, msg, args, reply }) {
      const t = targets(msg, args); if (!t.length) return reply('Tag/reply karein.')
      await update(sock, from, t, 'promote', 'ab admin hai 👑', reply)
    } },
  { name: 'demote', category: 'group', group: true, owner: true, desc: 'Admin hatao (sirf bot owner)',
    async run ({ sock, from, msg, args, reply }) {
      const t = targets(msg, args); if (!t.length) return reply('Tag/reply karein.')
      await update(sock, from, t, 'demote', 'ab admin nahi raha', reply)
    } }
]
