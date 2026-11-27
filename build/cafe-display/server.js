// Café Kitchen Display — local server.
// No installs needed: just Node.js. Start with `node server.js` (or double-click "Start Kitchen Display.bat").
// Serves the display from ./public and keeps every screen on the café network in sync.
//
// Storage: every order is its own small file in ./data/orders/<id>.json, so a bump rewrites one
// tiny file instead of the whole service. Out-of-stock items are in ./data/out.json.
// "Clear service" moves the day's order files into ./data/archive/service_<date>/.

const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');

const PORT = Number(process.env.PORT) || 7774;
const ROOT = __dirname;
const PUB = path.join(ROOT, 'public');
const DATA = path.join(ROOT, 'data');
const ORDERS = path.join(DATA, 'orders');
const OUT_FILE = path.join(DATA, 'out.json');
const ARCHIVE = path.join(DATA, 'archive');
const OLD_FILE = path.join(DATA, 'orders.json'); // single-file format from the first version
const COUNTER_FILE = path.join(DATA, 'order-number.json');
const ID = /^[A-Za-z0-9_.-]{1,60}$/;
const ensureDirs = () => { fs.mkdirSync(ORDERS, { recursive: true }); fs.mkdirSync(ARCHIVE, { recursive: true }); };
ensureDirs();

// ---- load: { tickets: {id: ticket}, out: {slug: {name, out}} } ----
let state = { tickets: {}, out: {} };
try { state.out = JSON.parse(fs.readFileSync(OUT_FILE, 'utf8')) || {}; } catch (e) { /* none yet */ }
for (const f of fs.readdirSync(ORDERS)) {
  if (!f.endsWith('.json')) continue;
  try { const t = JSON.parse(fs.readFileSync(path.join(ORDERS, f), 'utf8')); state.tickets[f.slice(0, -5)] = t; }
  catch (e) { console.warn(`Skipped unreadable order file ${f}: ${e.message}`); }
}
// One-off move from the old single file to one file per order (the old file is kept as a backup).
if (fs.existsSync(OLD_FILE)) {
  try {
    const old = JSON.parse(fs.readFileSync(OLD_FILE, 'utf8'));
    for (const [id, t] of Object.entries(old.tickets || {})) if (ID.test(id) && !state.tickets[id]) { state.tickets[id] = t; fs.writeFileSync(path.join(ORDERS, id + '.json'), JSON.stringify(t)); }
    if (old.out && !Object.keys(state.out).length) { state.out = old.out; fs.writeFileSync(OUT_FILE, JSON.stringify(state.out)); }
    fs.renameSync(OLD_FILE, path.join(DATA, 'orders-before-split.json'));
    console.log('Moved saved orders to one file per order (backup: data/orders-before-split.json)');
  } catch (e) { console.error('Could not move the old orders file:', e.message); }
}
console.log(`Loaded ${Object.keys(state.tickets).length} orders`);
// ---- the menu: one shared file the kiosk and kitchen screens read, and managers change from /manage ----
const MENU_FILE = path.join(DATA, 'menu.json');
const MENU_DEFAULT = path.join(PUB, 'menu-default.json');
// Option lists (milk, sides, …) that managers edit and attach to items. Menus saved before they existed get the defaults.
const MILKY = ['Latte', 'Cappuccino', 'Flat White', 'Mocha', 'Hot Chocolate', 'Chai Latte'];
function migrateMenu(m) {
  if (!Array.isArray(m.optionLists)) {
    m.optionLists = [
      { id: 'milk', name: 'Milk', question: 'Which milk would you like?', options: ['Standard milk', 'Oat', 'Soya', 'Almond', 'Coconut'], defaultFirst: true },
      { id: 'sides', name: 'Side', question: 'Choose a side', options: [], defaultFirst: false },
    ];
    m.items.forEach(i => { if (!Array.isArray(i.lists)) i.lists = MILKY.includes(i.name) ? ['milk'] : []; });
  }
  m.items.forEach(i => { if (!Array.isArray(i.lists)) i.lists = []; });
  // Options saved with the extra charge typed into the name ("Oat 0.40", "Oat = 0.40", "Oat 40p") → name + charge.
  for (const l of m.optionLists) {
    if (!Array.isArray(l.options)) continue;
    l.prices = l.prices && typeof l.prices === 'object' ? l.prices : {};
    l.options = l.options.map(o => {
      const x = String(o).match(/^(.*?)[\s(=+\-–:]*£?\s*(\d{0,3}\.\d{1,2}|\d{1,3}p|\d{1,3})\)?\s*$/i);
      if (!x || !x[1].trim() || !/[£=+.(p]|\s\d/.test(String(o).slice(x[1].length))) return o;
      const v = /p$/i.test(x[2]) ? parseInt(x[2], 10) / 100 : parseFloat(x[2].startsWith('.') ? '0' + x[2] : x[2]);
      if (!(v >= 0 && v <= 100)) return o;
      const name = x[1].trim(); if (v > 0) l.prices[name] = Math.round(v * 100) / 100; delete l.prices[o]; return name;
    });
  }
  return m;
}
function loadMenu() {
  for (const f of [MENU_FILE, MENU_DEFAULT]) { try { const m = JSON.parse(fs.readFileSync(f, 'utf8')); if (m && Array.isArray(m.items)) return migrateMenu(m); } catch (e) { /* try next */ } }
  return null;
}
let menu = loadMenu();
function validMenu(m) {
  if (!m || typeof m !== 'object' || !Array.isArray(m.items) || !Array.isArray(m.sections)) return 'The menu must have items and sections.';
  const names = new Set();
  for (const i of m.items) {
    if (!i || typeof i.name !== 'string' || !i.name.trim()) return 'Every item needs a name.';
    if (i.name.length > 60) return `"${i.name.slice(0, 20)}…" is too long (60 characters at most).`;
    if (names.has(i.name)) return `"${i.name}" is on the menu twice.`;
    if (!['boh', 'foh'].includes(i.station)) return `"${i.name}" must go to the kitchen or the drinks counter.`;
    if (i.price != null && !(typeof i.price === 'number' && i.price >= 0 && i.price <= 500)) return `"${i.name}" has a price that isn't a number between £0 and £500.`;
    names.add(i.name);
  }
  if (m.optionLists !== undefined) {
    if (!Array.isArray(m.optionLists)) return 'Option lists are broken.';
    const ids = new Set();
    for (const l of m.optionLists) {
      if (!l || typeof l.id !== 'string' || !/^[a-z0-9-]{1,30}$/.test(l.id) || ids.has(l.id)) return 'Each option list needs its own short id.';
      if (typeof l.name !== 'string' || !l.name.trim()) return 'Every option list needs a name.';
      if (!Array.isArray(l.options) || l.options.length > 30) return `"${l.name}" has too many options (30 at most).`;
      if (l.prices != null && (typeof l.prices !== 'object' || Object.values(l.prices).some(p => !(typeof p === 'number' && p >= 0 && p <= 100)))) return `"${l.name}" has an extra charge that isn't a number between £0 and £100.`;
      ids.add(l.id);
    }
  }
  if (m.vatRate != null && !(typeof m.vatRate === 'number' && m.vatRate >= 0 && m.vatRate <= 50)) return 'The VAT rate must be between 0% and 50%.';
  if (JSON.stringify(m).length > 500000) return 'The menu is too big.';
  return '';
}

// ---- manager PIN: protects menu changes and Clear service. Stored as a salted hash, never as the PIN itself. ----
const crypto = require('crypto');
const PIN_FILE = path.join(DATA, 'manager-pin.json');
let pinRec = null; try { pinRec = JSON.parse(fs.readFileSync(PIN_FILE, 'utf8')); } catch (e) { /* not set yet */ }
const hashPin = (pin, salt) => crypto.scryptSync(String(pin), salt, 32).toString('hex');
let pinFails = [], pinLockedUntil = 0;
function pinOk(pin) {
  if (!pinRec) return false;
  if (Date.now() < pinLockedUntil) return false;
  const good = typeof pin === 'string' && /^\d{4,8}$/.test(pin) &&
    crypto.timingSafeEqual(Buffer.from(hashPin(pin, pinRec.salt), 'hex'), Buffer.from(pinRec.hash, 'hex'));
  if (!good) { const t = Date.now(); pinFails = pinFails.filter(x => t - x < 60000).concat(t); if (pinFails.length >= 5) { pinLockedUntil = t + 60000; pinFails = []; } }
  return good;
}

let counter = 1000;
try { counter = JSON.parse(fs.readFileSync(COUNTER_FILE, 'utf8')).last || 1000; } catch (e) { /* first run */ }

// ---- saving: only orders that changed, a fraction of a second after they change ----
const dirty = new Set();
let outDirty = false, flushTimer = null;
function writeAtomic(file, text) { const tmp = file + '.tmp'; fs.writeFileSync(tmp, text); fs.renameSync(tmp, file); }
function flush() {
  flushTimer = null;
  try { ensureDirs(); } catch (e) { /* reported below */ }
  for (const id of dirty) {
    const file = path.join(ORDERS, id + '.json');
    try {
      if (state.tickets[id]) writeAtomic(file, JSON.stringify(state.tickets[id]));
      else fs.rmSync(file, { force: true });
    } catch (e) { console.error(`Could not save order ${id}:`, e.message); continue; }
    dirty.delete(id);
  }
  if (outDirty) { try { writeAtomic(OUT_FILE, JSON.stringify(state.out)); outDirty = false; } catch (e) { console.error('Could not save out-of-stock list:', e.message); } }
  if (dirty.size || outDirty) flushTimer = setTimeout(flush, 2000); // retry anything that failed
}
function markDirty(id) { if (id) dirty.add(id); else outDirty = true; if (!flushTimer) flushTimer = setTimeout(flush, 150); }

// Same rule the display uses: objects merge, everything else (arrays included) replaces.
function merge(a, b) {
  for (const k of Object.keys(b)) {
    const v = b[k];
    if (v && typeof v === 'object' && !Array.isArray(v) && a[k] && typeof a[k] === 'object' && !Array.isArray(a[k])) merge(a[k], v);
    else a[k] = v;
  }
  return a;
}

// ---- live updates to every open screen (Server-Sent Events) ----
const clients = new Set();
const send = (res, event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
const broadcast = (event, data) => { const msg = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`; for (const c of clients) c.write(msg); };

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
};

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []; let size = 0;
    req.on('data', c => { size += c.length; if (size > 4e6) { reject(new Error('Request too large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {}); } catch (e) { reject(e); } });
    req.on('error', reject);
  });
}
function json(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}
function lanAddresses() {
  return Object.values(os.networkInterfaces()).flat()
    .filter(i => i && i.family === 'IPv4' && !i.internal).map(i => i.address);
}
function stamp() {
  const d = new Date(), p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

function clearService() {
  if (flushTimer) { clearTimeout(flushTimer); flush(); }
  const count = Object.keys(state.tickets).length;
  if (count) {
    const dest = path.join(ARCHIVE, `service_${stamp()}`);
    fs.mkdirSync(dest, { recursive: true });
    fs.renameSync(ORDERS, path.join(dest, 'orders'));
    if (Object.keys(state.out).length) fs.writeFileSync(path.join(dest, 'out.json'), JSON.stringify(state.out));
    console.log(`Service cleared. ${count} orders archived to data/archive/${path.basename(dest)}/`);
  }
  state = { tickets: {}, out: {} };
  dirty.clear(); ensureDirs(); markDirty(null);
  broadcast('state', staffState());
}

// Prices and order totals are for managers only: they're taken out of everything the staff screens receive,
// and managers see them in the Sales tab of /manage (PIN protected).
function staffTicket(t) {
  if (!t) return t;
  const c = { ...t }; delete c.total; delete c.unpriced; delete c.pay; delete c.paid; delete c.paidAt;
  if (c.items) c.items = Object.fromEntries(Object.entries(c.items).map(([k, x]) => { const y = { ...x }; delete y.price; return [k, y]; }));
  return c;
}
const staffState = () => ({ tickets: Object.fromEntries(Object.entries(state.tickets).map(([k, t]) => [k, staffTicket(t)])), out: state.out });
// ---- sales history: every kiosk order's takings by day and hour, kept for 400 days (data/sales/YYYY-MM.json) ----
// Recorded when the order is placed, so clearing the service never loses sales. Hours and days use UK time.
const SALES = path.join(DATA, 'sales');
const TZ = process.env.CAFE_TIMEZONE || 'Europe/London';
const KEEP_DAYS = 400;
const tzParts = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' });
function dayHour(ms) {
  const p = Object.fromEntries(tzParts.formatToParts(new Date(ms)).map(x => [x.type, x.value]));
  return { day: `${p.year}-${p.month}-${p.day}`, hour: +p.hour };
}
const ledger = {};           // { 'YYYY-MM': { days: { 'YYYY-MM-DD': { ids: [], hours: { H: { orders, gross, items: { name: { qty, gross } } } } } } } }
const ledgerDirty = new Set();
let ledgerTimer = null;
const round2 = n => Math.round(n * 100) / 100;
function loadLedger() {
  fs.mkdirSync(SALES, { recursive: true });
  const cutoff = dayHour(Date.now() - KEEP_DAYS * 86400000).day.slice(0, 7);
  for (const f of fs.readdirSync(SALES)) {
    const m = f.match(/^(\d{4}-\d{2})\.json$/); if (!m) continue;
    if (m[1] < cutoff) { fs.rmSync(path.join(SALES, f), { force: true }); console.log(`Removed sales older than ${KEEP_DAYS} days: ${f}`); continue; }
    try { ledger[m[1]] = JSON.parse(fs.readFileSync(path.join(SALES, f), 'utf8')); } catch (e) { console.error(`Could not read sales file ${f}:`, e.message); }
  }
}
function saveLedger() {
  ledgerTimer = null;
  try { fs.mkdirSync(SALES, { recursive: true }); } catch (e) { /* reported below */ }
  for (const month of ledgerDirty) {
    try { writeAtomic(path.join(SALES, month + '.json'), JSON.stringify(ledger[month])); ledgerDirty.delete(month); }
    catch (e) { console.error(`Could not save sales for ${month}:`, e.message); }
  }
  if (ledgerDirty.size) ledgerTimer = setTimeout(saveLedger, 5000);
}
function recordSale(t) {
  if (!t || typeof t.total !== 'number' || !t.id) return;
  const { day, hour } = dayHour(t.at || Date.now()), month = day.slice(0, 7);
  const M = ledger[month] = ledger[month] || { days: {} };
  const D = M.days[day] = M.days[day] || { ids: [], hours: {} };
  if (D.ids.includes(t.id)) return; // already counted
  D.ids.push(t.id);
  const H = D.hours[hour] = D.hours[hour] || { orders: 0, gross: 0, items: {} };
  H.orders++; H.gross = round2(H.gross + t.total);
  for (const x of Object.values(t.items || {})) {
    if (typeof x.price !== 'number') continue;
    const r = H.items[x.n] = H.items[x.n] || { qty: 0, gross: 0 };
    r.qty += x.q || 1; r.gross = round2(r.gross + x.price * (x.q || 1));
  }
  ledgerDirty.add(month); if (!ledgerTimer) ledgerTimer = setTimeout(saveLedger, 500);
}
// First run: count any priced orders already saved (current service and archived services).
function backfillLedger() {
  let n = 0;
  const take = t => { if (t && typeof t.total === 'number') { const before = ledgerDirty.size; recordSale(t); n++; return before; } };
  Object.values(state.tickets).forEach(take);
  try {
    for (const d of fs.readdirSync(ARCHIVE)) {
      const dir = path.join(ARCHIVE, d, 'orders'); if (!fs.existsSync(dir)) continue;
      for (const f of fs.readdirSync(dir)) { try { take(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'))); } catch (e) { /* skip unreadable */ } }
    }
  } catch (e) { /* no archive yet */ }
  if (ledgerDirty.size) saveLedger();
}
// Sales between two dates (inclusive, 'YYYY-MM-DD'): gross, net (ex VAT), VAT, by day, by hour and by item.
function salesBetween(from, to) {
  const vatRate = menu && typeof menu.vatRate === 'number' ? menu.vatRate : 20;
  const net = g => round2(g / (1 + vatRate / 100));
  const days = [], hours = Array.from({ length: 24 }, (_, h) => ({ hour: h, orders: 0, gross: 0 })), items = {};
  let orders = 0, gross = 0, trading = 0;
  for (let d = new Date(from + 'T12:00:00Z'); d.toISOString().slice(0, 10) <= to; d.setUTCDate(d.getUTCDate() + 1)) {
    const day = d.toISOString().slice(0, 10), D = (ledger[day.slice(0, 7)] || { days: {} }).days[day];
    let dOrders = 0, dGross = 0;
    if (D) for (const [h, H] of Object.entries(D.hours)) {
      dOrders += H.orders; dGross += H.gross; hours[+h].orders += H.orders; hours[+h].gross += H.gross;
      for (const [name, r] of Object.entries(H.items)) { const it = items[name] = items[name] || { name, qty: 0, gross: 0 }; it.qty += r.qty; it.gross += r.gross; }
    }
    if (dOrders) trading++;
    orders += dOrders; gross += dGross;
    days.push({ day, orders: dOrders, gross: round2(dGross), net: net(dGross) });
    if (days.length > 400) break;
  }
  gross = round2(gross);
  return {
    from, to, vatRate, timezone: TZ, tradingDays: trading,
    orders, gross, net: net(gross), vat: round2(gross - net(gross)), average: orders ? round2(gross / orders) : 0,
    days,
    hours: hours.map(h => ({ ...h, gross: round2(h.gross), net: net(h.gross), avgPerDay: trading ? round2(h.gross / trading) : 0 })),
    items: Object.values(items).map(r => ({ ...r, gross: round2(r.gross), net: net(r.gross) })).sort((a, b) => b.gross - a.gross || b.qty - a.qty),
  };
}

loadLedger(); backfillLedger();

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    const p = url.pathname;

    if (p.startsWith('/api/')) {
      if (p === '/api/state' && req.method === 'GET') return json(res, 200, staffState());
      if (p === '/api/sales' && req.method === 'GET') {
        if (!pinRec || !pinOk(req.headers['x-manager-pin'])) return json(res, 403, { code: 'pin', message: 'Manager PIN needed' });
        const today = dayHour(Date.now()).day, ok = v => /^\d{4}-\d{2}-\d{2}$/.test(v || '');
        let from = url.searchParams.get("from"), to = url.searchParams.get("to");
        if (!ok(to)) to = today; if (!ok(from)) from = to; if (from > to) [from, to] = [to, from];
        return json(res, 200, salesBetween(from, to));
      }
      if (p === '/api/info') return json(res, 200, { addresses: lanAddresses(), port: PORT });

      if (p === '/api/events') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
        res.write('retry: 2000\n\n');
        send(res, 'state', staffState());
        clients.add(res);
        const keepAlive = setInterval(() => res.write(': ping\n\n'), 20000);
        req.on('close', () => { clearInterval(keepAlive); clients.delete(res); });
        return;
      }

      if (p === '/api/clear' && req.method === 'POST') {
        if (pinRec && !pinOk(req.headers['x-manager-pin'])) return json(res, 403, { code: 'pin', message: 'Manager PIN needed' });
        clearService(); return json(res, 200, { ok: true });
      }

      // menu
      if (p === '/api/menu' && req.method === 'GET') return json(res, 200, menu || {});
      if (p === '/api/menu' && req.method === 'PUT') {
        if (!pinRec) return json(res, 403, { code: 'pin', message: 'Set a manager PIN first' });
        if (!pinOk(req.headers['x-manager-pin'])) return json(res, 403, { code: 'pin', message: Date.now() < pinLockedUntil ? 'Too many wrong PINs. Wait a minute.' : 'Wrong manager PIN' });
        const m = await readBody(req); const bad = validMenu(m); if (!bad) migrateMenu(m);
        if (bad) return json(res, 400, { code: 'invalid_argument', message: bad });
        m.updated = new Date().toISOString();
        if (fs.existsSync(MENU_FILE)) fs.copyFileSync(MENU_FILE, path.join(ARCHIVE, `menu_${stamp()}.json`)); // keep the previous menu
        writeAtomic(MENU_FILE, JSON.stringify(m, null, 1)); menu = m;
        broadcast('menu', m); console.log(`Menu updated (${m.items.length} items)`);
        return json(res, 200, { ok: true, updated: m.updated });
      }

      // manager PIN
      if (p === '/api/pin' && req.method === 'GET') return json(res, 200, { set: !!pinRec, locked: Date.now() < pinLockedUntil });
      if (p === '/api/pin/check' && req.method === 'POST') {
        const b = await readBody(req); const ok = pinOk(b.pin);
        return json(res, ok ? 200 : 403, ok ? { ok: true } : { code: 'pin', message: Date.now() < pinLockedUntil ? 'Too many wrong PINs. Wait a minute.' : 'Wrong PIN' });
      }
      if (p === '/api/pin/set' && req.method === 'POST') {
        const b = await readBody(req);
        if (pinRec && !pinOk(b.oldPin)) return json(res, 403, { code: 'pin', message: 'The current PIN is wrong' });
        if (typeof b.pin !== 'string' || !/^\d{4,8}$/.test(b.pin)) return json(res, 400, { code: 'invalid_argument', message: 'The PIN must be 4 to 8 numbers' });
        const salt = crypto.randomBytes(16).toString('hex'); pinRec = { salt, hash: hashPin(b.pin, salt), set: new Date().toISOString() };
        writeAtomic(PIN_FILE, JSON.stringify(pinRec)); console.log('Manager PIN ' + (b.oldPin ? 'changed' : 'set'));
        return json(res, 200, { ok: true });
      }

      // Order numbers for the tills: one shared counter, so two tills never give out the same number.
      if (p === '/api/order-number' && req.method === 'POST') {
        counter = counter >= 9999 ? 1001 : counter + 1;
        try { writeAtomic(COUNTER_FILE, JSON.stringify({ last: counter })); } catch (e) { console.error('Could not save order number:', e.message); }
        return json(res, 200, { number: counter });
      }

      const m = p.match(/^\/api\/(tickets|out)\/([^/]+)$/);
      if (m && ID.test(m[2])) {
        const [, col, id] = m;
        const store = col === 'tickets' ? state.tickets : state.out;
        if (req.method === 'PUT') {
          const b = await readBody(req);
          if (!b || typeof b !== 'object' || Array.isArray(b)) return json(res, 400, { code: 'invalid_argument', message: 'Body must be an object' });
          if (col === 'tickets' && !store[id]) recordSale(b); // new order: add its takings to the sales history
          store[id] = b;
        } else if (req.method === 'PATCH') {
          if (!store[id]) return json(res, 404, { code: 'not_found', message: 'No such order' });
          merge(store[id], await readBody(req));
        } else if (req.method === 'DELETE') {
          delete store[id];
        } else return json(res, 405, { code: 'invalid_argument', message: 'Method not allowed' });
        markDirty(col === 'tickets' ? id : null);
        broadcast(col === 'tickets' ? 'ticket' : 'out', { id, data: (col === 'tickets' ? staffTicket(store[id]) : store[id]) || null });
        return json(res, 200, { ok: true });
      }
      return json(res, 404, { code: 'not_found', message: 'Unknown address' });
    }

    // ---- the display itself ----
    const page = p === '/' ? '/index.html' : ['/order', '/kiosk', '/till', '/pos'].includes(p) ? '/order.html' : ['/manage', '/menu'].includes(p) ? '/manage.html' : p;
    const f = path.normalize(path.join(PUB, decodeURIComponent(page)));
    if (!f.startsWith(PUB)) { res.writeHead(403); return res.end(); }
    fs.readFile(f, (err, buf) => {
      if (err) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found'); }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
      res.end(buf);
    });
  } catch (e) {
    json(res, 400, { code: 'invalid_argument', message: String((e && e.message) || e) });
  }
});

server.on('error', e => {
  if (e.code === 'EADDRINUSE') console.error(`\nPort ${PORT} is already in use. The display may already be running in another window.\nClose that window, or start on another port:  set PORT=8081 && node server.js\n`);
  else console.error(e);
  process.exit(1);
});

server.listen(PORT, '0.0.0.0', () => {
  const lines = lanAddresses().map(a => `   http://${a}:${PORT}`);
  console.log('\n  Café Kitchen Display is running.\n');
  console.log(`  Kitchen screens on this computer:   http://localhost:${PORT}`);
  console.log(`  Self-order kiosk on this computer:  http://localhost:${PORT}/order`);
  console.log(`  Menu editor (managers):            http://localhost:${PORT}/manage`);
  if (lines.length) console.log('  On other screens on the same Wi-Fi (add /order for a self-order kiosk):\n' + lines.join('\n'));
  console.log('\n  Keep this window open during service. Close it to stop the server.\n');
  if (process.argv.includes('--open') && process.platform === 'win32') require('child_process').exec(`start "" http://localhost:${PORT}`);
});

for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(sig, () => { if (flushTimer) clearTimeout(flushTimer); flush(); process.exit(0); });
