# Vazifa Nazorati — Telegram Mini App

O'quvchilarning uy vazifalarini tekshirish, statistika yuritish va Telegram guruhlariga tayyor hisobot yuborish uchun zamonaviy **Telegram Mini App** (React 18 + Tailwind CSS).

## Imkoniyatlar

1. **Tekshirish (Asosiy oyna)**
   - Guruh tanlash chipsi va sana tanlash (default: bugungi sana).
   - Jonli kunlik statistika: bajarilish foizi, progress bar va `✅ / ⚠️ / ❌ / ➖` sonlari.
   - Qidiruv, holat bo'yicha filtrlar va bir bosishda **`Hammasini ✅`** tugmasi.
   - Har bir o'quvchi uchun 4 ta tezkor tugma (`✅ Bajardi`, `⚠️ Chala`, `❌ Bajarmadi`, `➖ Kelmadi`) + `Telegram.WebApp.HapticFeedback` vibratsiyasi.
   - Izoh yozish maydoni va tezkor izohlar (`Daftar qolib ketgan`, `Yarmini qilgan`, `Juda yaxshi`).
2. **Guruhlar**
   - 3 ta boshlang'ich guruh: **Foundation**, **Intermediate**, **8-sinf**.
   - Guruh yaratish, nomini tahrirlash va o'chirish.
   - O'quvchini **bittalab** yoki **ko'plab (Bulk add)** qo'shish, tahrirlash va o'chirish.
3. **Statistika**
   - Guruh bo'yicha jami tekshirilgan kunlar soni va o'rtacha bajarilish foizi.
   - O'quvchilar reytingi (progress bar bilan) va 50% dan past natijali o'quvchilar uchun **`⚠️ Nazorat kerak`** belgisi.
4. **Hisobot**
   - Telegram guruhiga yuborish uchun tayyor formatlangan hisobot.
   - **`Faqat bajarmaganlarni ajratish`** toggle tugmasi.
   - **`Nusxalash`** (clipboard + toast) va **`CSV yuklab olish`** (Excelda o'zbek harflari buzilmasligi uchun UTF-8 BOM bilan).

## Loyiha fayllari

- `index.html`, `styles.css`, `app.js` — React 18 + Tailwind CSS Mini App (hech qanday build bosqichisiz to'g'ridan-to'g'ri ishlaydi).
- `storage.js` — barcha `localStorage` operatsiyalari (keyinchalik backend yoki `Telegram.WebApp.CloudStorage` ga o'tish oson).
- `vercel.json` — Vercel'ga 1 bosishda joylash sozlamasi.
- `bot.py` & `run.py` — Telegram bot va lokal server.

## Lokal ishga tushirish

```powershell
python run.py
```
So'ng brauzerda **http://127.0.0.1:8000** manzilini oching.

## Vercel yoki GitHub Pages ga joylash (Deploy)

### 1. Vercel (eng tez va bepul HTTPS)
1. Loyihani GitHub repozitoriyasiga yuklang (`index.html`, `app.js`, `storage.js`, `styles.css`, `vercel.json`).
2. [vercel.com](https://vercel.com) saytida **Add New Project** → repozitoriyani tanlang → **Deploy** tugmasini bosing (Framework Preset: `Other`, Build Command: bo'sh).
3. Sizga `https://sizning-loyiha.vercel.app` HTTPS havolasi beriladi.

### 2. GitHub Pages
1. GitHub repozitoriyasida **Settings → Pages → Source: Deploy from a branch (`main` / `root`)** ni tanlang.
2. 1 daqiqada `https://<username>.github.io/<repo>/` manzilida ishga tushadi.

### 3. Telegram botga ulash (`@BotFather`)
1. `@BotFather` da `/mybots` → botingiz → **Bot Settings → Menu Button → Configure menu button** → yuqoridagi HTTPS havolani kiriting.
2. Yoki `.env` faylida `BOT_TOKEN` va `WEBAPP_URL` ni yozib `python run.py` orqali botni ishga tushiring.
