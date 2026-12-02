# Panduan Deploy Website MONOFLOW ke Vercel (Gratis)

Seluruh kode MONOFLOW (Frontend React + Backend FastAPI) sudah dikonfigurasi agar bisa langsung di-deploy sebagai **1 project utuh di Vercel** tanpa memerlukan server tambahan.

---

## Cara 1: Deploy Langsung dari Laptop Tanpa GitHub (`npx vercel` — Paling Cepat!)

1. Buka **PowerShell / Terminal** di dalam folder:
   `c:\Users\User\Documents\Dzikra\MONOFLOW\MONOFLOW`
2. Jalankan perintah berikut:
   ```powershell
   npx vercel
   ```
3. Ikuti pertanyaan singkat di layar:
   - Login ke akun Vercel di browser jika diminta.
   - `Set up and deploy?` → Ketik **`Y`**
   - `Which scope?` → Tekan **Enter**
   - `Link to existing project?` → Ketik **`N`**
   - `What’s your project’s name?` → Ketik `monoflow` lalu **Enter**
   - `In which directory is your code located?` → Tekan **Enter** (`./`)
   - `Want to modify these settings?` → Ketik **`N`** *(otomatis mengikuti `vercel.json`)*
4. Untuk mempublikasikan ke domain utama (`.vercel.app`), jalankan:
   ```powershell
   npx vercel --prod
   ```

---

## Cara 2: Deploy Lewat GitHub (Otomatis Update Setiap Push)

1. Buat repository baru (disarankan **Private**) di GitHub.
2. Buka PowerShell di dalam folder `c:\Users\User\Documents\Dzikra\MONOFLOW\MONOFLOW` lalu jalankan:
   ```powershell
   git init
   git add .
   git commit -m "Deploy MONOFLOW Website to Vercel"
   git branch -M main
   git remote add origin https://github.com/USERNAME_KAMU/NAMA_REPO.git
   git push -u origin main
   ```
   *(Tenang: file `.gitignore` dan `.vercelignore` sudah otomatis menahan `backend/browser.json`, `venv`, dan `node_modules` supaya aman).*
3. Buka [https://vercel.com/new](https://vercel.com/new) → klik **Import** pada repository tersebut → langsung klik **Deploy**.
   *(Catatan: Jika kamu meng-upload dari satu tingkat folder di atasnya, pastikan pengaturan **Root Directory** di Vercel mengarah ke folder yang berisi `vercel.json`).*

---

## (Opsional) Biar Otomatis Login YouTube Music di Semua Device + Kunci PIN Pribadi

Di dashboard project **Vercel** kamu, buka tab **Settings → Environment Variables**, lalu kamu bisa menambahkan:

1. **`YTM_AUTH_JSON`** *(Opsional tapi sangat direkomendasikan)*:
   - Buka file `backend/browser.json` di laptop kamu menggunakan Notepad, *copy* seluruh isinya, lalu *paste* ke kolom **Value**.
   - **Manfaatnya:** Begitu kamu membuka website `.vercel.app` dari **HP, Tablet, atau Laptop mana pun**, akun YouTube Music, *Liked Songs*, *History*, dan *Playlist* kamu otomatis sudah tersambung tanpa perlu klik *Connect YouTube Music* manual!
   *(Atau kamu juga tetap bisa login langsung dari tombol **Connect YouTube Music** di dalam website—sesinya otomatis dijaga tetap awet di browser tersebut).*

2. **`APP_PASSCODE`** *(Opsional)*:
   - Isi dengan PIN/password pilihanmu (misal `123456`) jika kamu ingin website `.vercel.app`-mu meminta PIN saat pertama kali dibuka agar tidak dipakai orang lain.

*(Setelah menambah Environment Variables di Vercel, klik **Deployments → Redeploy** sekali agar aktif).*
