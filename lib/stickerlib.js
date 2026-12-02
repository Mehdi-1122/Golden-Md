// wa-sticker-formatter sirf zaroorat par load hoti hai. Is ki sharp library Termux/Android
// par aksar nahi chalti; tab sirf sticker commands band hon, poora bot nahi.
const FAIL = 'Sticker library is device par nahi chal rahi (sharp install nahi hua).'
let lib = null
let failed = false

export async function stickerLib () {
  if (lib) return lib
  if (failed) throw new Error(FAIL)
  try {
    // v5: Sticker/StickerTypes seedha module par; v4: default ke andar
    const mod = await import('wa-sticker-formatter')
    const pick = (k) => mod[k] || mod.default?.[k] || mod.default?.default?.[k]
    lib = { Sticker: pick('Sticker'), StickerTypes: pick('StickerTypes') }
    if (!lib.Sticker || !lib.StickerTypes) throw new Error('\nwa-sticker-formatter mein Sticker nahi mila')
    return lib
  } catch (e) {
    failed = true
    console.error('sticker library load fail:', String(e.message).split('\n')[1] || e.message)
    throw new Error(FAIL)
  }
}
