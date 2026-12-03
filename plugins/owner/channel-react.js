// WhatsApp channel post par react — .chreact <post link> [emoji]
// Note: WhatsApp mein ek number ek post par sirf EK react kar sakta hai (naya react purane ko badal deta hai).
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
      await sock.newsletterReactMessage(ch.jid, postId, emoji || undefined)
      await reply(remove ? `✅ *${ch.name}* ki post #${postId} se react hata diya.` : `✅ *${ch.name}* ki post #${postId} par ${emoji} laga diya.`)
    } }
]
