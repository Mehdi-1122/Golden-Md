# 📱 Golden MD — Termux ke saare commands

Android phone par bot chalane ke liye. Har command copy karo aur Termux mein paste kar ke Enter dabao.

---

## 1. Termux lo (sirf pehli dafa)

- **F-Droid** ya **GitHub** se Termux download karo: https://github.com/termux/termux-app/releases
  (Play Store wala Termux purana hai, us mein install fail hota hai.)
- Termux kholo aur kuch second ruko.

---

## 2. Bot install (ek command)

```bash
bash <(curl -fsSL https://raw.githubusercontent.com/Mehdi-1122/Golden-Md/main/install.sh)
```

1. Number poochega → apna WhatsApp number likho, misal `03001234567`
2. 5-10 minute install hoga
3. **🔗 Pairing code** aayega (8 huroof)
4. WhatsApp → **Linked Devices** → **Link a Device** → **Link with phone number instead** → code daal do
5. `🟢 Connected` aa gaya = bot chal gaya ✅

> Number seedha command ke saath bhi de sakte ho:
> ```bash
> bash <(curl -fsSL https://raw.githubusercontent.com/Mehdi-1122/Golden-Md/main/install.sh) 03001234567
> ```

---

## 3. Roz ke commands

| Kaam | Command |
|---|---|
| Bot chalao | `cd ~/Golden-Md && npm start` |
| Bot band karo | `Ctrl + C` (keyboard par CTRL phir C) |
| Naya update lo | `cd ~/Golden-Md && git pull && npm install --omit=dev --ignore-scripts` |
| Settings kholo | `cd ~/Golden-Md && nano .env` |
| Gaane/video wala tool update | `pip install -U "yt-dlp[default]"` |

> `nano` mein save: **Ctrl + O** phir **Enter**, bahar nikalna: **Ctrl + X**

---

## 4. Bot ko 24 ghante chalao (Termux band ho tab bhi)

Pehli dafa **pm2** lagao:

```bash
npm install -g pm2
```

Phir:

| Kaam | Command |
|---|---|
| Background mein chalao | `cd ~/Golden-Md && pm2 start index.js --name golden` |
| Log (kya ho raha hai) dekho | `pm2 logs golden` (bahar: Ctrl + C) |
| Restart | `pm2 restart golden` |
| Band | `pm2 stop golden` |
| Hamesha ke liye hatao | `pm2 delete golden` |
| Chal raha hai ya nahi | `pm2 list` |

> ⚠️ Pairing code wala pehla run hamesha `npm start` se karo (pm2 mein code dikhna mushkil hai). Connect hone ke baad Ctrl + C, phir pm2 se chalao.

**Phone bot ko na maare, is ke liye:**
1. `termux-wake-lock` chalao (ya Termux ki notification mein **Acquire wakelock** dabao)
2. Phone Settings → Apps → Termux → Battery → **Unrestricted / No restrictions**

---

## 5. Number badalna / dobara pair

```bash
cd ~/Golden-Md && rm -rf session && nano .env
```

`.env` mein yeh do lines apne naye number se badlo, save karo:

```
OWNER_NUMBER=923001234567
PAIRING_NUMBER=923001234567
```

Phir `npm start` → naya pairing code aayega.

> Ya seedha installer dobara chala do, woh sab khud kar dega (upar wali ek command).

---

## 6. Zaroori settings (`nano .env`)

| Setting | Matlab |
|---|---|
| `BOT_PREFIX=.` | Command ka nishan |
| `MODE=public` | `public` = sab use karein, `private` = sirf aap |
| `GROQ_API_KEY=` | Free AI key (console.groq.com) — `.vtt` aur `.antinsfw` ke liye |
| `AUTOBLOCK_ALLOW=92` | `.autoblock` in codes ko block nahi karta |

Badalne ke baad bot restart karo.

---

## 7. Masle aur hal

| Masla | Hal |
|---|---|
| Pairing code nahi aaya | `rm -rf session` phir `npm start` |
| `Connection band ... dobara jur raha hai` | Internet check karo, bot khud dobara judta hai |
| `Logged out` | Phone se device hata diya gaya — `rm -rf session` aur dobara pair |
| `Session doosri jagah chal rahi hai` | Yahi bot kahin aur (Heroku/PC) bhi chal raha hai — ek jagah band karo |
| Sticker commands nahi chalti | Termux par `sharp` library nahi banti, baqi bot theek chalta hai |
| Gaana/video download fail | `pip install -U "yt-dlp[default]"` |
| `npm install` fail | `pkg upgrade -y && pkg install -y nodejs-lts` phir dobara |

---

## 8. Bot poora hatana

```bash
pm2 delete golden 2>/dev/null; rm -rf ~/Golden-Md
```

Phir WhatsApp → **Linked Devices** mein se bot wala device bhi hata do.
