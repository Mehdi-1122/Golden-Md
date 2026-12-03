// WhatsApp channel post par react — .chreact <post link> [emoji]
// Note: WhatsApp mein ek number ek post par sirf EK react kar sakta hai (naya react purane ko badal deta hai).
import { generateMessageID } from '@whiskeysockets/baileys'

// Baileys ka newsletterReactMessage jawab ka intezar karta hai (jo aata hi nahi) aur message id ki
// jagah "tag" bhejta hai — WhatsApp react chup-chaap ignore kar deta tha. whatsmeow jaisa seedha node:
function sendChannelReact (sock, jid, serverId, emoji) {
  return sock.sendNode({
    tag: 'message',
    attrs: { to: jid, id: generateMessageID(), server_id: String(serverId), type: 'reaction', ...(emoji ? {} : { edit: '7' }) },
    content: [{ tag: 'reaction', attrs: emoji ? { code: emoji } : {} }]
  })
}
const LINK = /https?:\/\/(?:www\.)?whatsapp\.com\/channel\/([A-Za-z0-9_-]{10,})\/(\d+)/i
const EMOJIS = ['❤️', '👍', '😂', '😮', '😢', '🙏', '🔥', '💯', '😍', '👏', '🥰', '✨']
const channelCache = new Map()   // invite code -> { jid, name }

async function channelOf (sock, code) {
  if (channelCache.has(code)) return channelCache.get(code)
  const meta = await sock.newsletterMetadata('invite', code)
  if (!meta?.id) throw new Error('Channel nahi mila. Link sahi hai?')
  const info = { jid: meta.id, name: meta.thread_metadata?.name?.text || meta.name || 'Channel' }
  channelCache.set(code, info)
  return info
}

export default [
  { name: 'chreact', aliases: ['channelreact', 'reactch', 'chr'], category: 'owner', owner: true,
    desc: 'Channel post par react (.chreact <post link> 🔥)',
    async run ({ sock, text, reply, config }) {
      const m = LINK.exec(text || '')
      if (!m) {
        return reply(`${config.prefix}chreact <channel post link> [emoji]\n\nMisal:\n${config.prefix}chreact https://whatsapp.com/channel/0029Va.../123 🔥\n\nPost ka link: channel mein post par daba kar rakho → *Share* → *Copy link*.\nEmoji na do to random lagega.\n${config.prefix}chreact <link> off — react hata do`)
      }
      const [, code, postId] = m
      const rest = text.replace(m[0], '').trim()
      const remove = /^(off|remove|hatao)$/i.test(rest)
      const emoji = remove ? '' : (rest.split(/\s+/)[0] || EMOJIS[Math.floor(Math.random() * EMOJIS.length)])
      if (!remove && (/[A-Za-z0-9]/.test(emoji) || emoji.length > 16)) return reply('❌ Sirf ek emoji do, misal: 🔥')
      const ch = await channelOf(sock, code)
      // react sirf follow kiye channel par lagta hai; follow nahi to pehle follow
      if (!ch.followed) {
        try { await sock.newsletterFollow(ch.jid) } catch (e) { if (!/already|409/i.test(e.message)) console.error('chreact follow:', e.message) }
        ch.followed = true
      }
      await sendChannelReact(sock, ch.jid, postId, emoji)
      await reply(remove ? `✅ *${ch.name}* ki post #${postId} se react hata diya.` : `✅ *${ch.name}* ki post #${postId} par ${emoji} laga diya.`)
    } }
]
