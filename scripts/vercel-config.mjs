// Vercel build: GMD_SERVER_URL env se public/config.js banao, taake pairing page
// aapke bot server (Render/VPS/Heroku par "npm run web") se baat kare.
import fs from 'fs'

const url = String(process.env.GMD_SERVER_URL || '').trim().replace(/\/+$/, '')
if (!/^https:\/\/[^/\s]+$/.test(url)) {
  console.error('❌ GMD_SERVER_URL sahi nahi. Vercel → Settings → Environment Variables mein daalo, misal: https://golden-md.onrender.com')
  process.exit(1)
}
fs.writeFileSync('public/config.js', `window.GMD_API = ${JSON.stringify(url)}\n`)
console.log('✅ Pairing page server:', url)
