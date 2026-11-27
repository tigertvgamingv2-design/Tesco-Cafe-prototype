// Add Photos: matches pictures in ./photos-inbox to kiosk menu items by their file name,
// and copies them into ./public/images with the name the kiosk looks for.
// Run it by double-clicking "Add Photos.bat" (or: node add-photos.js).
// Matched pictures are moved into ./photos-inbox/done so you can see what's been used.

const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const INBOX = path.join(ROOT, 'photos-inbox');
const DONE = path.join(INBOX, 'done');
const IMAGES = path.join(ROOT, 'public', 'images');
const KIOSK = path.join(ROOT, 'public', 'order.html');
const EXTS = ['.jpg', '.jpeg', '.png', '.webp'];

fs.mkdirSync(DONE, { recursive: true });
fs.mkdirSync(IMAGES, { recursive: true });

// Menu item names, from the menu managers edit (data/menu.json), or the starting menu if it hasn't been edited yet.
let items = [];
for (const f of [path.join(ROOT, 'data', 'menu.json'), path.join(ROOT, 'public', 'menu-default.json')]) {
  try { const m = JSON.parse(fs.readFileSync(f, 'utf8')); if (m && Array.isArray(m.items)) { items = m.items.map(i => i.name).filter(Boolean); break; } } catch (e) { /* try the next one */ }
}
if (!items.length) { // last resort: the list built into the kiosk page
  const html = fs.readFileSync(KIOSK, 'utf8');
  const block = html.slice(html.search(/(const|let) ITEMS=\[/), html.search(/(const|let) ITEM=/));
  items = [...block.matchAll(/\[(["'])((?:(?!\1).)+)\1,'(boh|foh)'/g)].map(m => m[2]);
}

const slug = n => n.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const STOP = new Set(['and', 'the', 'with', 'on', 'of', 'a', 'kids', 'tesco', 'cafe', 'jpg', 'png', 'webp', 'jpeg', 'image', 'img', 'photo', 'menu', 'v', 'vg']);
const words = s => s.toLowerCase().replace(/&/g, ' and ').replace(/'/g, '').split(/[^a-z0-9]+/).filter(w => w && !STOP.has(w) && !/^\d+$/.test(w));

// Score: share of the item's words found in the file name (kids items must say "kid" somewhere).
function bestMatch(file) {
  const fw = new Set(words(file)), isKid = /kid/i.test(file);
  let best = null;
  for (const name of items) {
    const iw = words(name); if (!iw.length) continue;
    if (/^kids/i.test(name) !== isKid) continue;
    const hit = iw.filter(w => fw.has(w) || [...fw].some(f => f.length > 3 && (f.startsWith(w) || w.startsWith(f)))).length;
    const score = hit / iw.length - (fw.size - hit) * 0.01; // fewer stray words wins a tie
    if (hit && (!best || score > best.score)) best = { name, score, full: hit === iw.length };
  }
  return best;
}

const files = fs.readdirSync(INBOX).filter(f => EXTS.includes(path.extname(f).toLowerCase()));
if (!files.length) {
  console.log('\nNo pictures found in the photos-inbox folder.');
  console.log('Save the photos you are allowed to use there (any file name, .jpg .png or .webp), then run this again.\n');
  process.exit(0);
}

// A shorter name still counts if it can only mean one item (e.g. "kids-fish-fingers" → Kids Omega 3 Fish Fingers).
function onlyOne(file) {
  const fw = words(file), isKid = /kid/i.test(file);
  if (!fw.length) return null;
  const fits = items.filter(n => /^kids/i.test(n) === isKid && fw.every(w => words(n).includes(w)));
  return fits.length === 1 ? fits[0] : null;
}

const matched = [], unsure = [], none = [];
for (const f of files) {
  const base = path.basename(f, path.extname(f));
  const m = bestMatch(base);
  if (m && m.full && m.score >= 0.99) { matched.push([f, m.name]); continue; }
  const one = onlyOne(base);
  if (one) { matched.push([f, one]); continue; }
  if (m) unsure.push([f, m.name]); else none.push(f);
}

for (const [f, name] of matched) {
  let ext = path.extname(f).toLowerCase(); if (ext === '.jpeg') ext = '.jpg';
  const base = slug(name);
  for (const e of ['.jpg', '.png', '.webp']) fs.rmSync(path.join(IMAGES, base + e), { force: true }); // replace any older photo
  fs.copyFileSync(path.join(INBOX, f), path.join(IMAGES, base + ext));
  fs.renameSync(path.join(INBOX, f), path.join(DONE, f));
}

console.log(`\nAdded ${matched.length} photo${matched.length === 1 ? '' : 's'} to the kiosk:`);
matched.forEach(([f, n]) => console.log(`  ✓ ${n}   (from ${f})`));
if (unsure.length) {
  console.log(`\nNot added — the name was only a partial match. Rename the file to the item's name and run again:`);
  unsure.forEach(([f, n]) => console.log(`  ? ${f}   → maybe "${n}"?`));
}
if (none.length) {
  console.log(`\nNot added — no menu item matches these names:`);
  none.forEach(f => console.log(`  ✗ ${f}`));
}
const have = new Set(fs.readdirSync(IMAGES).map(f => path.basename(f, path.extname(f))));
const missing = items.filter(n => !have.has(slug(n)));
console.log(`\n${items.length - missing.length} of ${items.length} menu items now have a photo.`);
if (missing.length && missing.length <= 20) console.log('Still without a photo: ' + missing.join(', '));
console.log('Reload the kiosk screen to see them.\n');
