#!/usr/bin/env node
/*
 * מעדכן את data/rates.js עם השערים היציגים החדשים של בנק ישראל (RER_USD_ILS).
 * מושך רק מהיום שאחרי השער האחרון בטבלה, ומוסיף. שערים קיימים לא משתנים.
 *
 *   node scripts/update-rates.mjs            # עדכון עד היום
 *   node scripts/update-rates.mjs --check    # רק בודק, יוצא עם 1 אם יש שערים חדשים
 */
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'data', 'rates.js');
const API = 'https://edge.boi.gov.il/FusionEdgeServer/sdmx/v2/data/dataflow/BOI.STATISTICS/EXR/1.0/RER_USD_ILS';

const src = await readFile(FILE, 'utf8');
const m = src.match(/window\.DOCH_RATES = "([^"]*)"/);
if (!m) throw new Error('לא נמצא DOCH_RATES ב-' + FILE);
const rates = new Map(m[1].trim().split(/\s+/).map((p) => p.split(':')));
const lastKey = [...rates.keys()].sort().pop();
const iso = (k) => `${k.slice(0, 4)}-${k.slice(4, 6)}-${k.slice(6, 8)}`;

const start = new Date(Date.parse(iso(lastKey)) + 86400000).toISOString().slice(0, 10);
const end = new Date().toISOString().slice(0, 10);
if (start > end) { console.log('הטבלה מעודכנת עד', iso(lastKey)); process.exit(0); }

const url = `${API}?startperiod=${start}&endperiod=${end}&format=csv`;
const res = await fetch(url, { headers: { accept: 'text/csv' } });
if (!res.ok) throw new Error(`בנק ישראל החזיר ${res.status}`);
const lines = (await res.text()).trim().split(/\r?\n/);
const head = lines.shift().split(',').map((h) => h.trim().replace(/^"|"$/g, ''));
const iT = head.indexOf('TIME_PERIOD'), iV = head.indexOf('OBS_VALUE');
if (iT < 0 || iV < 0) throw new Error('עמודות לא צפויות: ' + head.join(','));

let added = 0;
for (const line of lines) {
  const c = line.split(',').map((x) => x.trim().replace(/^"|"$/g, ''));
  const date = c[iT], v = parseFloat(c[iV]);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !(v > 1 && v < 10)) continue;
  const k = date.replace(/-/g, '');
  if (!rates.has(k)) { rates.set(k, String(+v.toFixed(4))); added++; }
}
if (!added) { console.log('אין שערים חדשים אחרי', iso(lastKey)); process.exit(0); }
if (process.argv.includes('--check')) { console.log('יש', added, 'שערים חדשים'); process.exit(1); }

const compact = [...rates.keys()].sort().map((k) => `${k}:${rates.get(k)}`).join(' ');
await writeFile(FILE, src.replace(m[0], `window.DOCH_RATES = "${compact}"`));
const newLast = [...rates.keys()].sort().pop();
console.log(`נוספו ${added} שערים. הטבלה עכשיו עד ${iso(newLast)} (${rates.size} ימים).`);
