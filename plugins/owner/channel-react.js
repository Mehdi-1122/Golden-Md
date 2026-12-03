// WhatsApp channel post par react — .chreact <post link> [emoji]
// Note: WhatsApp mein ek number ek post par sirf EK react kar sakta hai (naya react purane ko badal deta hai).
import { generateMessageID } from '@whiskeysockets/baileys'

const LINK = /https?:\/\/(?:www\.)?whatsapp\.com\/channel\/([A-Za-z0-9_-]{10,})\/(\d+)/i
// channel ki setting "BASIC" ho to sirf yeh 6 (WhatsApp ke default reacts)
const BASIC = ['👍', '❤️', '😂', '😮', '😢', '🙏']
const ALL = [...BASIC, '🔥', '💯', '😍', '👏', '🥰', '✨']
const channelCache = new Map()   // invite code -> { jid, name, reactions, t }

async function channelOf (sock, code) {
  const c = channelCache.get(code)
  if (c && Date.now() - c.t < 600000) return c
  const meta = await sock.newsletterMetadata('invite', code)
  if (!meta?.id) throw new Error('Channel nahi mila. Link sahi hai?')
  const info = {
    jid: meta.id,
    name: meta.thread_metadata?.name?.text || meta.name || 'Channel',
    reactions: String(meta.thread_metadata?.settings?.reaction_codes?.value || 'ALL').toUpperCase(),   // ALL / BASIC / NONE
    t: Date.now()
  }
  channelCache.set(code, info)
  return info
}

// Baileys ka newsletterReactMessage jawab ka intezar karta hai (jo aata hi nahi) aur message id ki jagah
// "tag" bhejta hai. Yahan whatsmeow jaisa seedha node, aur WhatsApp ka "ack" padh kar asal nateeja.
function sendChannelReact (sock, jid, serverId, emoji) {
  const id = generateMessageID()
  return new Promise((resolve, reject) => {
    const done = (fn, v) => { clearTimeout(timer); sock.ws.off('CB:ack', onAck); fn(v) }
    const onAck = (node) => {
      if (node?.attrs?.id !== id) return
      const err = node.attrs.error
      if (!err) return done(resolve)
      const why = err === '405' ? 'yeh emoji is channel par allowed nahi' : err === '404' ? 'post nahi mili (link purana ya ghalat)' : 'WhatsApp ne mana kar diya (' + err + ')'
      done(reject, new Error(why))
    }
    const timer = setTimeout(() => done(resolve), 15000)   // ack na aaye to bhi chal gaya maan lo
    sock.ws.on('CB:ack', onAck)
    sock.sendNode({
      tag: 'message',
      attrs: { to: jid, id, server_id: String(serverId), type: 'reaction', ...(emoji ? {} : { edit: '7' }) },
      content: [{ tag: 'reaction', attrs: emoji ? { code: emoji } : {} }]
    }).catch(e => done(reject, e))
  })
}

export default [
  { name: 'chreact', aliases: ['channelreact', 'reactch', 'chr'], category: 'owner', owner: true,
    desc: 'Channel post par react (.chreact <post link> ❤️)',
    async run ({ sock, text, reply, config }) {
      const m = LINK.exec(text || '')
      if (!m) {
        return reply(`${config.prefix}chreact <channel post link> [emoji]\n\nMisal:\n${config.prefix}chreact https://whatsapp.com/channel/0029Va.../123 ❤️\n\nPost ka link: channel mein post par daba kar rakho → *Share* → *Copy link*.\nEmoji na do to random lagega.\n${config.prefix}chreact <link> off — react hata do\n\n⚠️ Bohot se channels par sirf ${BASIC.join(' ')} allowed hote hain.`)
      }
      const [, code, postId] = m
      const rest = text.replace(m[0], '').trim()
      const remove = /^(off|remove|hatao)$/i.test(rest)
      const ch = await channelOf(sock, code)
      if (!remove && ch.reactions === 'NONE') return reply(`❌ *${ch.name}* par reacts band hain (channel admin ne off kiye hue hain).`)

      const allowed = ch.reactions === 'BASIC' ? BASIC : ALL
      let emoji = remove ? '' : rest.split(/\s+/)[0]
      let note = ''
      if (!remove && emoji && (/[A-Za-z0-9]/.test(emoji) || emoji.length > 16)) return reply('❌ Sirf ek emoji do, misal: ❤️')
      if (!remove && ch.reactions === 'BASIC' && emoji && !BASIC.includes(emoji.replace(/️/g, '')) && !BASIC.includes(emoji)) {
        note = `\n(${emoji} is channel par allowed nahi, sirf ${BASIC.join(' ')})`
        emoji = ''
      }
      if (!remove && !emoji) emoji = allowed[Math.floor(Math.random() * allowed.length)]

      await sendChannelReact(sock, ch.jid, postId, emoji)
      await reply(remove ? `✅ *${ch.name}* ki post #${postId} se react hata diya.` : `✅ *${ch.name}* ki post #${postId} par ${emoji} laga diya.${note}`)
    } }
]
