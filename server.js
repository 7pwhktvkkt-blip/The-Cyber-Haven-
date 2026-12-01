// THE CYBER HAVEN — Real WhatsApp Bot Server
// Stack: Node.js + Express + @whiskeysockets/baileys (WhatsApp Linked Devices)
// HONEST WARNING (README-teo ache): eta UNOFFICIAL WhatsApp automation.
// WhatsApp-er official API eta na. Unofficial bot use korle number BAN hote pare.
// Tai dokaner ALADA number use koro, personal main number na.
// Official safe rasta holo Meta WhatsApp Cloud API — kintu tate real-time QR/pairing
// linking hoyna, ar bot chalate server + token lage. User sei risk jene ei code chaiche.
//
// Run:  npm install  ->  npm start  ->  http://localhost:3000 kholo, QR scan koro.
// Deploy: Render free web service-e ei folder upload koro, Start Command: npm start
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const express = require('express');
const QRCode = require('qrcode');
const pino = require('pino');
const {
  default: makeWASocket,
  useMultiFileAuthState,
  DisconnectReason,
  fetchLatestBaileysVersion,
} = require('@chaeulso/baileys'); // fork: upstream Baileys-er endless 408 loop + pairing 515 bug fix kora

const PORT = process.env.PORT || 3000;
const UPI_ID = process.env.UPI_ID || 'tomar-upi@okhdfcbank'; // <-- ekhane tor UPI ID bosao (.env-e)
const SHOP_NAME = 'THE CYBER HAVEN';
const SHOP_PHONE = process.env.SHOP_PHONE || ''; // dokaner WhatsApp number, jemon 919876543210

// ---- Service list + rate (site-er sathe miliye rakha, dorkar hole ekhane bodlao) ----
// rate = taka. Customer-ke bot ei list-i pathabe.
const SERVICES = [
  { id: 1, name: 'Print (Black & White)', name_bn: 'Print (Sada-Kalo)', rate: 2, unit: 'per page' },
  { id: 2, name: 'Print (Colour)', name_bn: 'Colour Print', rate: 10, unit: 'per page' },
  { id: 3, name: 'Xerox / Photocopy', name_bn: 'Xerox', rate: 2, unit: 'per page' },
  { id: 4, name: 'Passport Photo', name_bn: 'Passport Photo', rate: 30, unit: '4 copy' },
  { id: 5, name: 'PAN Card Apply', name_bn: 'PAN Card', rate: 250, unit: 'per apply' },
  { id: 6, name: 'Aadhaar Update / Print', name_bn: 'Aadhaar Update', rate: 50, unit: 'per service' },
  { id: 7, name: 'Online Form Fill-up', name_bn: 'Online Form Fill-up', rate: 50, unit: 'per form' },
  { id: 8, name: 'Train / Bus Ticket Booking', name_bn: 'Ticket Booking', rate: 50, unit: 'service charge + ticket' },
  { id: 9, name: 'Money Transfer', name_bn: 'Money Transfer', rate: 10, unit: 'per Rs.1000 (min Rs.10)' },
  { id: 10, name: 'Mobile / DTH Recharge', name_bn: 'Recharge', rate: 0, unit: 'no extra charge' },
  { id: 11, name: 'Lamination', name_bn: 'Lamination', rate: 20, unit: 'per page' },
  { id: 12, name: 'Resume / CV Making', name_bn: 'Resume / CV', rate: 100, unit: 'per CV' },
];

const BOOKINGS_FILE = path.join(__dirname, 'bookings.json');
function loadBookings() {
  try { return JSON.parse(fs.readFileSync(BOOKINGS_FILE, 'utf8')); } catch { return []; }
}
function saveBookings(list) {
  fs.writeFileSync(BOOKINGS_FILE, JSON.stringify(list, null, 2));
}
let bookings = loadBookings();
let nextNum = bookings.length ? Math.max(...bookings.map(b => parseInt(String(b.id).replace('TCH', ''), 10) || 1000)) + 1 : 1001;

// ---- Bot state ----
let sock = null;
let lastQR = null;          // raw QR string from Baileys
let lastQRImage = null;     // data URL for browser
let qrUpdatedAt = null;
let connStatus = 'starting'; // starting | qr_ready | connected | disconnected
let connectedNumber = '';
let pairingCode = null;
let pairingPhone = '';
let lastPairAt = 0; // pairing code chaoyar por 90 sec socket restart koro na — nahole code more jay
const sessions = new Map(); // senderJid -> { step, service, name }

function serviceListText() {
  let t = `*${SHOP_NAME} — Service List*\n\n`;
  for (const s of SERVICES) t += `${s.id}. ${s.name_bn} — Rs.${s.rate} (${s.unit})\n`;
  t += `\nService-er number ba naam likho, jemon: *1* ba *PAN*\nRate jante: *rate*\nBooking track korte: *track TCH1001*`;
  return t;
}

function newBookingId() { return 'TCH' + (nextNum++); }

async function sendText(jid, text) {
  if (!sock) return;
  try { await sock.sendMessage(jid, { text }); } catch (e) { console.log('send fail', e.message); }
}

// ---- Message handling: auto query + booking + payment confirm ----
async function handleMessage(msg) {
  if (!msg.message || msg.key.fromMe) return;
  const jid = msg.key.remoteJid;
  if (!jid || jid === 'status@broadcast' || jid.endsWith('@g.us')) return; // sudhu 1-to-1 chat
  const text = (msg.message.conversation || msg.message.extendedTextMessage?.text || '').trim();
  if (!text) return;
  const low = text.toLowerCase();
  const sender = jid.split('@')[0];
  console.log(`[${sender}] ${text}`);

  // Session (booking flow)
  let s = sessions.get(jid) || { step: 'idle' };

  // 0. Track booking
  const trackMatch = low.match(/track\s+(tch\d+)/i);
  if (trackMatch) {
    const id = trackMatch[1].toUpperCase();
    const b = bookings.find(x => x.id === id);
    if (b) await sendText(jid, `*Booking ${b.id}*\nService: ${b.service}\nNaam: ${b.name}\nAmount: Rs.${b.amount}\nStatus: *${b.status}*\nPayment: ${b.payment || '-'}`);
    else await sendText(jid, `Booking ${id} khuje pelam na. Sothik ID dao, jemon: track TCH1001`);
    return;
  }

  // 1. Greeting / menu
  if (['hi', 'hello', 'hey', 'hii', 'namaste', 'menu', 'list', 'rate', 'dam', 'service'].includes(low) || low === 'services') {
    sessions.set(jid, { step: 'idle' });
    await sendText(jid, `Namaskar! ${SHOP_NAME}-e swagoto. 🙏\n\n${serviceListText()}`);
    return;
  }

  // 2. Payment done / UTR (12 digit)
  const utrMatch = text.match(/\b\d{12}\b/);
  if (low.includes('payment done') || low.includes('pay korechi') || low.includes('payment korechi') || utrMatch) {
    const pending = bookings.filter(b => b.phone === sender && (b.status === 'Payment Pending' || b.status === 'Booking Created'));
    if (pending.length) {
      const b = pending[pending.length - 1];
      b.status = 'Payment Verification';
      b.payment = utrMatch ? 'UTR: ' + utrMatch[0] : 'Customer boleche payment done';
      b.updatedAt = new Date().toISOString();
      saveBookings(bookings);
      sessions.set(jid, { step: 'idle' });
      await sendText(jid, `Dhonnobad! Tomar payment peyechi. 🙏\nBooking *${b.id}* ekhon *Payment Verification*-e ache.\nVerify holei booking *CONFIRMED* hobe, ar ekhanei janiye debo.\nTrack: track ${b.id}`);
    } else {
      await sendText(jid, `Payment-er UTR pele, kintu kono pending booking pelam na.\nAge service beche booking koro, tarpor UTR dao.\n${serviceListText()}`);
    }
    return;
  }

  // 3. Booking flow steps
  if (s.step === 'ask_name') {
    s.name = text.slice(0, 60);
    s.step = 'ask_pay';
    sessions.set(jid, s);
    const svc = SERVICES.find(x => x.id === s.serviceId);
    await sendText(jid, `Dhonnobad ${s.name}! 👍\nService: ${svc.name_bn} — Rs.${svc.rate}\n\nPayment koro ei UPI-te:\n*${UPI_ID}*\n\nPayment kore 12-digit UTR number-ta ekhane pathao, ba *payment done* likho.\nBooking ID: *${s.bookingId}* (payment-er por confirm hobe)`);
    return;
  }

  // 4. Service select by number or name
  const numMatch = low.match(/^(\d{1,2})$/);
  let svc = null;
  if (numMatch) svc = SERVICES.find(x => x.id === parseInt(numMatch[1], 10));
  if (!svc) svc = SERVICES.find(x => low.includes(x.name.toLowerCase().split(' ')[0]) || low.includes(x.name_bn.toLowerCase()));
  if (svc) {
    const id = newBookingId();
    const booking = {
      id, service: svc.name_bn, amount: svc.rate, name: '',
      phone: sender, status: 'Booking Created', payment: '',
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    };
    bookings.push(booking); saveBookings(bookings);
    sessions.set(jid, { step: 'ask_name', serviceId: svc.id, bookingId: id });
    await sendText(jid, `Tumi bechle: *${svc.name_bn} — Rs.${svc.rate}* (${svc.unit})\nBooking ID: *${id}*\n\nTomar naam-ta likho:`);
    return;
  }

  // 5. Fallback — bujhte na parle list dao
  await sendText(jid, `Bujhte parlam na, dukkhito! 😊\n${serviceListText()}`);
}

// ---- Baileys connect ----
async function startBot() {
  const { state, saveCreds } = await useMultiFileAuthState(path.join(__dirname, 'auth'));
  const { version } = await fetchLatestBaileysVersion();
  sock = makeWASocket({
    version,
    auth: state,
    logger: pino({ level: 'info' }),
    printQRInTerminal: false,
    browser: ['THE CYBER HAVEN', 'Chrome', '1.0'],
    syncFullHistory: false,
    markOnlineOnConnect: false,
    qrTimeout: 60000,
    connectTimeoutMs: 60000,
    keepAliveIntervalMs: 25000,
  });

  sock.ev.on('creds.update', saveCreds);

  sock.ev.on('connection.update', async (u) => {
    const { connection, lastDisconnect, qr } = u;
    if (qr) {
      lastQR = qr; qrUpdatedAt = Date.now(); connStatus = 'qr_ready'; pairingCode = null;
      try { lastQRImage = await QRCode.toDataURL(qr); } catch { lastQRImage = null; }
      console.log('QR ready — http://localhost:' + PORT + ' kholo, scan koro.');
    }
    if (connection === 'open') {
      connStatus = 'connected';
      connectedNumber = sock.user?.id?.split(':')[0] || sock.user?.id?.split('@')[0] || '';
      lastQR = null; lastQRImage = null;
      console.log('CONNECTED as', connectedNumber);
    }
    if (connection === 'close') {
      const code = lastDisconnect?.error?.output?.statusCode;
      const msg = lastDisconnect?.error?.message || '';
      const loggedOut = code === DisconnectReason.loggedOut;
      connStatus = 'disconnected';
      console.log('Disconnected, code:', code, '|', msg.slice(0, 200), loggedOut ? '(logged out)' : '');
      // Pairing cholakalin restart korle code-ta more jay — 90 sec wait koro.
      if (!loggedOut && Date.now() - lastPairAt < 90000) {
        console.log('Pairing cholche — 90 sec porjonto restart korchi na, code-ta beche thakbe.');
        setTimeout(startBot, 90000 - (Date.now() - lastPairAt));
        return;
      }
      // 408 loop-e QR noshto koro na: QR na scan hole 10 sec wait, tarpor retry.
      // 515 (restartRequired) scan-er por normal — tokhon taratari retry.
      if (!loggedOut) setTimeout(startBot, code === 515 ? 1000 : 10000);
      else console.log('Logged out — auth folder delete kore abar QR scan koro.');
    }
  });

  sock.ev.on('messages.upsert', async ({ messages }) => {
    for (const m of messages) await handleMessage(m);
  });
}

// ---- Web: QR page + pairing + dashboard API ----
const app = express();
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.get('/', (req, res) => {
  res.send(`<!DOCTYPE html><html lang="bn"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>THE CYBER HAVEN — WhatsApp Bot</title><style>
body{font-family:system-ui,sans-serif;background:#0b1220;color:#e5e7eb;margin:0;padding:20px}
.card{max-width:560px;margin:0 auto;background:#111827;border:1px solid #1f2937;border-radius:14px;padding:20px}
h1{margin:0 0 4px;font-size:22px;color:#22d3ee}.muted{color:#9ca3af;font-size:14px}
.qr{background:#fff;padding:14px;border-radius:12px;text-align:center;margin:16px 0}
.qr img{max-width:280px;width:100%}
input,button{padding:11px 12px;border-radius:9px;border:1px solid #374151;font-size:15px}
input{width:60%;background:#0b1220;color:#fff}button{background:#22d3ee;color:#04222b;border:0;font-weight:700;cursor:pointer}
.badge{display:inline-block;padding:4px 10px;border-radius:99px;background:#065f46;font-size:13px}
.warn{background:#451a03;border:1px solid #92400e;color:#fde68a;padding:12px;border-radius:10px;font-size:13px;margin-top:14px}
a{color:#22d3ee}
</style></head><body><div class="card">
<h1>THE CYBER HAVEN</h1><div class="muted">WhatsApp Bot — Linked Devices (real QR / pairing code)</div>
<p>Status: <span class="badge" id="st">loading…</span> <span id="num"></span></p>
<div class="qr" id="qrbox">QR load hochhe…</div>
<p class="muted">Phone-e: WhatsApp → Settings → Linked devices → Link a device → QR scan koro.<br>
Ba number diye link korte chaile niche number dao, tarpor phone-e “Link with phone number instead” e code bosao.</p>
<form id="pairform"><input name="phone" placeholder="919876543210 (country code soho)" required>
<button type="submit">Pairing Code Nao</button></form>
<p id="paircode" style="font-size:22px;letter-spacing:4px;font-weight:800"></p>
<p><a href="/dashboard">Order Dashboard →</a> &nbsp; <a href="/api/status">API status</a></p>
<div class="warn"><b>Sott kotha:</b> eta UNOFFICIAL bot (Baileys). Number BAN hote pare. Dokaner alada number use koro, personal main number na. QR scan-er por bot 24/7 cholbe jotokkhon server cholbe (Render free server majhe majhe ghumiye pore — UptimeRobot diye jagiye rakhte hobe, README dekho).</div>
</div><script>
async function refresh(){const r=await fetch('/api/status');const d=await r.json();
document.getElementById('st').textContent=d.status+(d.connectedNumber?' — '+d.connectedNumber:'');
document.getElementById('num').textContent='';
const q=document.getElementById('qrbox');
if(d.qrImage) q.innerHTML='<img src="'+d.qrImage+'"><div style="color:#111">Scan koro — 60 sec-e expire hote pare, na hole refresh koro</div>';
else if(d.status==='connected') q.innerHTML='<b style="color:#065f46;font-size:18px">✓ Connected — bot cholche</b>';
else q.innerHTML='QR asche… page refresh koro';
}
document.getElementById('pairform').addEventListener('submit',async e=>{e.preventDefault();
const phone=new FormData(e.target).get('phone');
const r=await fetch('/api/pair',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({phone})});
const d=await r.json();
document.getElementById('paircode').textContent=d.code?('Code: '+d.code):('Error: '+(d.error||''));
if(d.code) alert('Phone-e WhatsApp > Linked devices > Link a device > Link with phone number instead-e giye code-ta bosao: '+d.code);
});
refresh(); setInterval(refresh,5000);
</script></body></html>`);
});

app.get('/api/status', (req, res) => {
  res.json({ status: connStatus, connectedNumber, qrImage: lastQRImage, pairingCode, shop: SHOP_NAME, upi: UPI_ID });
});

app.post('/api/pair', async (req, res) => {
  try {
    const phone = String(req.body.phone || '').replace(/\D/g, '');
    if (phone.length < 10) return res.status(400).json({ error: 'Sothik number dao, country code soho, jemon 919876543210' });
    // Socket bondho thakle age restart kore connecting howa porjonto wait koro —
    // bondho socket-e code chailei "Connection Closed" ase, ar code-ta kaaj kore na.
    if (!sock || connStatus === 'disconnected') {
      console.log('Pair chawa hoyeche, kintu socket disconnected — restart korchi...');
      startBot().catch(() => {});
      await new Promise(r => setTimeout(r, 5000));
      if (!sock) return res.status(503).json({ error: 'Bot restart hochhe, 10 sec por abar try koro' });
    }
    lastPairAt = Date.now();
    const code = await sock.requestPairingCode(phone);
    pairingCode = code; pairingPhone = phone;
    res.json({ code, phone });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/dashboard', (req, res) => {
  const rows = bookings.slice().reverse().map(b =>
    `<tr><td>${b.id}</td><td>${b.service}</td><td>${b.name || '-'}</td><td>${b.phone}</td><td>Rs.${b.amount}</td><td>${b.status}</td><td>${b.payment || '-'}</td><td>${b.createdAt.slice(0, 16).replace('T', ' ')}</td></tr>`).join('');
  res.send(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Dashboard — THE CYBER HAVEN</title><style>
body{font-family:system-ui;background:#0b1220;color:#e5e7eb;padding:20px}table{width:100%;border-collapse:collapse;background:#111827}td,th{border:1px solid #1f2937;padding:8px;font-size:13px;text-align:left}
</style></head><body><h1>THE CYBER HAVEN — Order Dashboard</h1><p>Total bookings: ${bookings.length} | UPI: ${UPI_ID}</p>
<table><tr><th>ID</th><th>Service</th><th>Naam</th><th>Phone</th><th>Amount</th><th>Status</th><th>Payment</th><th>Time</th></tr>${rows || '<tr><td colspan=8>Ek hono kono booking nei</td></tr>'}</table>
<p>Payment verify kore status bodlate: <a style="color:#22d3ee" href="/api/bookings">API dekho</a> — POST /api/bookings/:id/status {status:"Confirmed"}</p></body></html>`);
});

app.get('/api/bookings', (req, res) => res.json(bookings));
app.post('/api/bookings/:id/status', (req, res) => {
  const b = bookings.find(x => x.id === req.params.id.toUpperCase());
  if (!b) return res.status(404).json({ error: 'Booking paini' });
  b.status = req.body.status || b.status; b.updatedAt = new Date().toISOString(); saveBookings(bookings);
  // customer-ke janiye dao
  if (sock && (b.status === 'Confirmed' || b.status === 'Completed')) {
    sendText(b.phone + '@s.whatsapp.net', `*${SHOP_NAME}*\nBooking *${b.id}* ekhon *${b.status}* ✅\nService: ${b.service}\nDhonnobad! 🙏`);
  }
  res.json(b);
});

app.listen(PORT, () => console.log(`${SHOP_NAME} bot server cholche: http://localhost:${PORT}`));
startBot().catch(e => { console.error('Bot start fail:', e); });
