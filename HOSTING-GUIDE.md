# 📘 Golden MD — Poora Setup (Aasaan Lafzon Mein)

Is guide ke baad aapke paas yeh hoga:

- **Ek website** (Vercel par). Log apna number daalein, code lein, aur un ka bot chal jaye.
- **Ek server** (Heroku par), jahan sab ke bot 24 ghante chalte hain.
- **Ek database** (MongoDB), jo sab ke sessions sambhaal kar rakhta hai, taake restart par koi bot band na ho.

Shuru se aakhir tak taqreeban **20-30 minute** lagenge.

---

## 🧾 Pehle yeh cheezein ready rakho

| Cheez | Kis liye | Kharcha |
|---|---|---|
| Gmail account | Sab jagah sign up ke liye | Free |
| GitHub account (jis par Golden-Md hai) | Code yahin se jata hai | Free |
| MongoDB account | Sessions save karne ke liye | **Free** |
| Heroku account | Bot server | Basic dyno ~$7 mahina |
| Vercel account | Website | **Free** |

> 📝 Ek notepad khol lo. Is guide mein 3 link milenge, unhein wahan likhte jao:
> 1. **MongoDB link**
> 2. **Heroku link**
> 3. **Vercel link**

---

## 🍃 Hissa 1: MongoDB (sessions ka store)

1. Is link par jao: **https://www.mongodb.com/cloud/atlas/register**
2. **"Sign up with Google"** dabao aur apna Gmail chuno.
3. Kuch sawal poochega (kis liye use karoge waghera). Kuch bhi chun kar **Finish** kar do.
4. **Cluster banao:**
   - **M0 (Free)** wala dabba chuno. Yeh zaroori hai, warna paise lagenge.
   - Provider: **AWS**. Region: jo pehle se chuna ho wahi theek hai.
   - **Create Deployment** dabao.
5. **User banao.** Ek dabba khulega "Connect to Cluster0":
   - Username: `goldenmd` (ya jo marzi)
   - Password: sirf **English huroof aur number** rakho, jaise `Golden12345`. `@ : / # %` jaise nishan mat dalo.
   - Password notepad mein likh lo.
   - **Create Database User** dabao.
6. **Connect karne ka link lo:**
   - **Choose a connection method** dabao, phir **Drivers** chuno.
   - Ek link nazar aayega jo is tarah ka hoga:
     ```
     mongodb+srv://goldenmd:<db_password>@cluster0.abcd123.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0
     ```
   - Copy karo. Notepad mein `<db_password>` mita kar apna password likho (`<` aur `>` bhi mitao):
     ```
     mongodb+srv://goldenmd:Golden12345@cluster0.abcd123.mongodb.net/?retryWrites=true&w=majority&appName=Cluster0
     ```
   - ✅ Yeh aapka **MongoDB link** hai.
7. **Har jagah se connection ki ijazat do** (yeh step bohot zaroori hai):
   - Baen taraf menu mein **Network Access** dabao.
   - **+ Add IP Address**, phir **Allow Access from Anywhere** dabao. `0.0.0.0/0` likha aayega.
   - **Confirm** dabao. Thori der mein "Active" ho jayega.

> ⚠️ MongoDB link kisi ko mat dena. Is mein sab users ke WhatsApp sessions ki chaabi hai.

---

## 🟣 Hissa 2: Heroku (bot server)

1. **https://heroku.com** par login karo.
2. Account par **payment method** laga hona chahiye (Heroku is ke baghair app nahi banata).
3. Is link ko browser mein kholo:
   ```
   https://www.heroku.com/deploy?template=https://github.com/Mehdi-1122/Golden-Md
   ```
   (GitHub par README mein **"Deploy on Heroku"** wala button bhi yahi kaam karta hai.)
4. Form bharo:
   - **App name:** chhota naam, jaise `goldenmd-server` (agar le liya gaya ho to aage number laga do)
   - **Region:** Europe (Pakistan ke qareeb hai)
   - **MONGODB_URI:** Hissa 1 wala **MongoDB link** paste karo
   - **PUBLIC_URL** aur **ALLOWED_ORIGINS** abhi khali chhod do, baad mein bharenge
   - Baqi khane jaise hain waise hi rehne do
5. Neeche **Deploy app** dabao. Pehli dafa build mein **5-10 minute** lagte hain. Intezar karo.
6. Jab "Your app was successfully deployed" aaye to **Manage App** dabao.
7. **Dyno Basic karo** (zaroori hai):
   - Upar **Resources** tab kholo.
   - Agar **Eco** likha ho to **Change Dyno Type**, phir **Basic** chuno aur **Save** karo.
   - Eco wala server 30 minute baad so jata hai, aur so jaye to sab bot band ho jaate hain.
8. **Heroku link lo:**
   - Upar daen taraf **Open app** dabao. Golden MD ka page khulega.
   - Browser ke upar wala link copy karo, jaise `https://goldenmd-server-a1b2c3.herokuapp.com`
   - Aakhir ka `/` hata do.
   - ✅ Yeh aapka **Heroku link** hai.
9. **Check karo ke sab theek hai:**
   - Browser mein kholo: `https://goldenmd-server-a1b2c3.herokuapp.com/health`
   - Aisa likha aana chahiye: `{"ok":true,"bots":0}` ✅
10. **Logs dekho:**
    - Upar daen taraf **More**, phir **View logs**.
    - `🍃 MongoDB connected` likha hona chahiye.

---

## ▲ Hissa 3: Vercel (website)

1. **https://vercel.com/signup** par jao aur **Continue with GitHub** dabao.
2. **Add New...**, phir **Project** dabao.
3. List mein **Golden-Md** dhoondo aur **Import** dabao.
   - Agar list mein nazar na aaye to "Adjust GitHub App Permissions" se Golden-Md ko ijazat do.
4. Settings:
   - **Framework Preset:** `Other`
   - Baqi kuch mat chhedo (Build command aur folder `vercel.json` khud set kar deta hai).
5. **Environment Variables** khol kar yeh daalo:
   - **Key:** `GMD_SERVER_URL`
   - **Value:** Hissa 2 wala **Heroku link** (aakhir mein `/` nahi)
   - **Add** dabao.
6. **Deploy** dabao. 1 minute lagega.
7. Jab "Congratulations" aaye to **Continue to Dashboard** dabao.
8. **Domains** ke neeche link hoga, jaise `https://golden-md.vercel.app`
   - ✅ Yeh aapka **Vercel link** hai.

---

## 🔗 Hissa 4: Heroku aur Vercel ko jodo

Abhi Heroku Vercel wali website ko pehchanta nahi hai. Usay batana hai:

1. Heroku mein apni app kholo, phir **Settings** tab.
2. **Reveal Config Vars** dabao.
3. Yeh do cheezein daalo (KEY likho, VALUE likho, phir **Add**):

| KEY | VALUE |
|---|---|
| `ALLOWED_ORIGINS` | aapka **Vercel link**, jaise `https://golden-md.vercel.app` |
| `PUBLIC_URL` | aapka **Heroku link**, jaise `https://goldenmd-server-a1b2c3.herokuapp.com` |

4. Save karte hi Heroku khud restart ho jayega (30 second).

> ❗ Links ke aakhir mein `/` **nahi** hona chahiye, warna website par "Failed to fetch" aayega.

---

## ✅ Hissa 5: Test karo

1. Phone ya computer par apna **Vercel link** kholo.
2. Apna number likho, country code ke saath aur shuru mein `0` ya `+` ke baghair: `923001234567`
3. **Get Pairing Code** dabao. 8 huroof ka code aayega, jaise `ABCD-1234`.
4. Usi number wale phone par WhatsApp kholo:
   - **⋮ (teen nuqte)**, phir **Linked devices**, phir **Link a device**
   - Neeche **"Link with phone number instead"** dabao
   - Code likh do
5. Website par 🎉 **"Connect ho gaya!"** aayega.
6. WhatsApp par kisi bhi chat mein `.menu` likho. Bot jawab dega. 🥳

**Restart ka test (yeh pakka karta hai ke MongoDB kaam kar raha hai):**
- Heroku mein upar daen taraf **More**, phir **Restart all dynos**.
- 1 minute baad `.menu` dobara likho. Bot phir jawab de to sab theek hai. ✅
- Logs mein `🍃 MongoDB se 1 sessions wapas aayi` likha hoga.

---

## 🔄 Code update karna ho to

- **Heroku:** app mein **Deploy** tab kholo. GitHub connect karo (pehli dafa), phir neeche **Deploy Branch** dabao.
  - Ya **Enable Automatic Deploys** laga do, phir har GitHub update par khud deploy ho jayega.
- **Vercel:** GitHub par update aate hi khud naya deploy ho jata hai. Kuch nahi karna.
- Deploy ke baad sab users ke bot khud wapas on ho jaate hain (MongoDB ki wajah se).

---

## 🆘 Masle aur un ka hal

| Masla | Hal |
|---|---|
| Website par **"Failed to fetch"** | Heroku ke `ALLOWED_ORIGINS` mein Vercel link bilkul sahi likho, aakhir mein `/` nahi. Vercel ka `GMD_SERVER_URL` bhi check karo. |
| Heroku logs mein **"MongoDB se connect nahi hua"** | MongoDB mein **Network Access** par `0.0.0.0/0` lagao. Link mein password sahi hai aur `<` `>` hat gaye hain, yeh check karo. |
| **"bad auth : authentication failed"** | MongoDB link mein username ya password ghalat hai. MongoDB mein **Database Access** par naya password set karo aur link mein badlo. |
| `/health` khulta hi nahi | Build abhi chal raha hai ya fail hua. Heroku mein **Activity** tab mein dekho. |
| **Vercel build fail:** "GMD_SERVER_URL sahi nahi" | Vercel mein **Settings**, phir **Environment Variables**, mein `GMD_SERVER_URL` daalo. Link `https://` se shuru ho. Phir **Deployments**, **⋮**, **Redeploy**. |
| Code aaya lekin WhatsApp mein **"Couldn't link device"** | Code sirf ~1 minute chalta hai. Website par naya code lo aur jaldi daalo. |
| "Bohot zyada koshishen" | Ek jagah se 10 minute mein 5 dafa hi code mil sakta hai. 10 minute ruk jao. |
| Bot kuch der baad **band ho jata hai** | Heroku mein **Resources** par jao. Dyno **Basic** hona chahiye, Eco nahi. |
| Heroku account **band ho gaya** | Naya account banao, Hissa 2 aur 4 dobara karo, **wahi MongoDB link** daalo. Sab bot khud wapas aa jayenge. |

---

## 📌 Yaad rakhne wali baatein

- **MongoDB link** sab se qeemti cheez hai. Isay sambhaal kar rakho aur kisi ko mat do.
- Heroku dyno hamesha **Basic** rakho.
- Ek WhatsApp number ek waqt mein ek hi jagah chalao: ya Heroku, ya Termux, ya PC. Do jagah chalaoge to dono baar baar band hote rahenge.
- MongoDB free mein 512MB milta hai, jo saikron users ke liye kaafi hai.

Bas! 🎉 Ab aapki website aur bot dono online hain.
