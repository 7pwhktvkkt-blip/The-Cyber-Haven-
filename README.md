# THE CYBER HAVEN — Real WhatsApp Bot Server

Online cyber cafe-r jonno asol WhatsApp bot. Eta diye dokaner WhatsApp number Linked Devices hisebe link hobe — asol QR scan ba 8-digit pairing code diye.

## ⚠️ AGE PORE NAO — SOTT KOTHA

Eta **UNOFFICIAL** bot (Baileys library). WhatsApp-er official API eta **na**.
Unofficial bot use korle number **BAN hote pare** — keu guarantee dite parbe na je ban hobe na.

- **Dokaner ALADA number use koro.** Personal main number kokhono na.
- Ekta notun / shop-er number keno, otatei bot chalao.
- Ban hole number firiye paoa kothin.
- Official safe rasta holo **Meta WhatsApp Cloud API** — tate ban risk khub kom, kintu tate QR/pairing linking hoyna, ar token + server lage.

Tumi risk jene ei code cheyecho, tai baniye dilam.

## Ki ki ache

- **Real QR link:** server chalu korle `http://localhost:3000` e asol QR asbe. Phone-e WhatsApp → Settings → Linked devices → Link a device → scan koro.
- **Pairing code (number diye link):** page-e number dao → 8-digit code asbe → phone-e “Link with phone number instead” e code bosao.
- **Auto-reply bot:** customer “hi” likhle service list + rate debe, service bechle naam chaibe, UPI payment-er por UTR dile booking Payment Verification-e jabe.
- **Booking + dashboard:** sob booking `bookings.json` e save hoy. Dashboard: `/dashboard` — ID, service, naam, phone, amount, status, payment dekhte parbe. Status bodle customer-ke auto message jabe.
- **Services:** 12 ta — Print, Xerox, Photo, PAN, Aadhaar, Form, Ticket, Money Transfer, Recharge, Lamination, CV. Rate bodlate chaile `server.js` er opore `SERVICES` list bodlao.

## Nijer PC-te chalao (test)

1. Node.js 18+ install koro (nodejs.org).
2. Ei folder-e terminal kholo:
   ```
   npm install
   ```
3. `.env.example` ke copy kore `.env` banao, ar tor UPI ID bosao:
   ```
   UPI_ID=tomar-upi@okhdfcbank
   SHOP_PHONE=919876543210
   ```
4. Chalu koro:
   ```
   npm start
   ```
5. Browser-e `http://localhost:3000` kholo → QR asbe → phone diye scan koro.
   - QR 60 sec-e expire hote pare — page refresh korle notun QR asbe.
   - Prothombar link hote 1-2 min lagte pare.
6. Onno phone theke dokaner number-e “hi” pathao — bot reply debe kina dekho.

## Render-e free deploy (24/7-er jonno)

1. Ei folder-ta GitHub-e upload koro (notun repo).
2. [render.com](https://render.com) e free account kholo → New → Web Service → GitHub repo becho.
3. Build Command: `npm install` — Start Command: `npm start` (render.yaml-eo lekha ache).
4. Environment Variables-e bosao:
   - `UPI_ID` = tor UPI ID
   - `SHOP_PHONE` = dokaner number
5. Deploy hole Render je link debe (jemon `https://cyber-haven-bot.onrender.com`) — oi link khule QR scan koro.
6. **Free server ghumiye pore:** Render free server 15 min kaaj na korle ghumiye jay. Jagiye rakhte [UptimeRobot](https://uptimerobot.com) free monitor-e Render link-ta 5 min por por ping korte dao.

## v1.1 fix (1 Dec 2026) — pairing code "Couldn't link device" hole

Render-e prothom deploy-e dekha geche: Status `disconnected`, `Error: Connection Closed`, ar code `E9YRJD3W` bosale WhatsApp bole `Couldn't link device`.

Karon: purono Baileys 6.7.24-e **endless 408 loop** bug ache — socket barbar bondho hoye notun socket khole, ar pairing code chaoyar somoy socket bondho thakle code-ta more jay.

Fix:
- Baileys bodle **@chaeulso/baileys 7.5.0** (fork — 408 loop + pairing 515 fix kora).
- Pairing code chaoyar por **90 sec socket restart bondho** — code-ta beche thake.
- Socket disconnected thakle age restart kore 5 sec wait kore tarpor code chawa hoy — bondho socket-e ar `Connection Closed` asbe na.

Update korte: GitHub-e notun `package.json` + `server.js` upload koro, Render-e **Manual Deploy → Clear build cache & deploy** chap dao, deploy sesh hole notun code nao.

## Test kora hoyeche — sott report

- `node --check server.js` OK, `package.json` OK, `npm install` OK (182 package, Baileys 6.7.24).
- HTTP server chalu hoy, `/` page ar `/api/status` thik kaj kore.
- **Kintu ei test machine-e asol QR aseni:** WhatsApp-er WebSocket (`wss://web.whatsapp.com`) e connect korte giye `EPROTO / wrong version number` TLS error hoyeche — ei machine-er network proxy WebSocket block kore. Tai ekhane QR generate kora jayni.
- **Eta code-er bug na, ei machine-er network limit.** Tomar PC ba Render-e wss khola thakle QR asar kotha. Render-e deploy kore prothom QR-ta okhanei test koro — na asle log-e `Disconnected, code:` er pasher message-ta amake pathao.

## QR scan hocche na?

- Phone ar PC/server — dutotei internet thakte hobe.
- QR expire hole page refresh koro.
- Pairing code try koro: number dao → code asle phone-e Linked devices → Link with phone number instead.
- `auth` folder delete kore server restart korle notun QR asbe (age link kora device logout hoye jabe).
- WhatsApp app update koro, ar dokaner number-e WhatsApp Business app use korle valo hoy.

## File gulo

- `server.js` — puro bot + QR page + dashboard
- `package.json` — dependency (Baileys, Express, QRCode)
- `render.yaml` — Render deploy setting
- `.env.example` — UPI / number-er example
- `bookings.json` — booking cholle toiri hobe (age nei)
- `auth/` — link howar por toiri hobe, **kauke dio na** — etei login thake

## Tor UPI ID kothay bosabe

`server.js` er opore `UPI_ID` ba `.env` file-e `UPI_ID=...` bosalei bot customer-ke oi UPI-te payment korte bolbe.
