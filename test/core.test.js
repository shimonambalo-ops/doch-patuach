/* בדיקות ללוגיקת החישוב. מריצים: npm test */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const C = require('../js/core.js');

function dataString(file, name) {
  const src = fs.readFileSync(path.join(__dirname, '..', 'data', file), 'utf8');
  const win = {};
  new Function('window', src)(win);
  return win[name];
}
const RATES = C.makeRates(dataString('rates.js', 'DOCH_RATES'));
const SAMPLE = dataString('sample.js', 'DOCH_SAMPLE');
const close = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} != ${b}`);

/* ---------- רווח ריאלי: ארבע הדוגמאות מנספח חוזר מס הכנסה 10/2025 ---------- */
test('דוגמה 1: גם המניה וגם הדולר עלו (כ-9)', () => {
  const r = C.realGain(1000, 3.4, 1200, 3.7);
  close(r.nominal, 1040); close(r.inflation, 300); close(r.taxable, 740);
  assert.equal(r.rule, 'כ-9');
});
test('דוגמה 1ב: עליית הדולר גדולה מהרווח, הכל פטור (כ-9)', () => {
  const r = C.realGain(1000, 3.4, 800, 5);
  close(r.taxable, 0); assert.equal(r.loss, 0);
});
test('דוגמה 2: הפסד בשקלים והדולר עלה, ההפסד כולו מותר (כ-11)', () => {
  const r = C.realGain(1000, 3.4, 800, 3.7);
  close(r.loss, -440); assert.equal(r.rule, 'כ-11');
});
test('דוגמה 3: המניה עלתה והדולר ירד, כל הרווח חייב (כ-10)', () => {
  const r = C.realGain(1000, 3.7, 1200, 3.4);
  close(r.taxable, 380); assert.equal(r.rule, 'כ-10');
});
test('דוגמה 4: הפסד שחלקו מירידת הדולר (כ-12)', () => {
  const r = C.realGain(1000, 3.7, 900, 3.4);
  close(r.loss, -340); assert.equal(r.rule, 'כ-12');
});
test('מקרה שנוי במחלוקת: נרשם 0 ומסומן (כ-13)', () => {
  const r = C.realGain(1000, 3.7, 1050, 3.4);
  assert.ok(r.nominal < 0);
  assert.equal(r.taxable, 0); assert.equal(r.loss, 0);
  assert.equal(r.ambiguous, true); assert.equal(r.rule, 'כ-13');
});

/* ---------- שערים ---------- */
test('שער: יום מסחר רגיל, וסוף שבוע לוקח את השער הקודם (כ-2)', () => {
  const r = C.rateFor(RATES, '2024-01-02');
  assert.equal(r.src, 'boi'); close(r.rate, 3.618);
  const w = C.rateFor(RATES, '2024-01-06');
  assert.equal(w.src, 'boi-prev'); assert.equal(w.on, '2024-01-05');
});
test('שער: פורים 14.03.2025 לוקח את השער של 13.03', () => {
  const r = C.rateFor(RATES, '2025-03-14');
  assert.equal(r.src, 'boi-prev'); assert.equal(r.on, '2025-03-13');
});
test('שער: לפני הטבלה או אחרי סופה אין שער (כ-3)', () => {
  assert.equal(C.rateFor(RATES, '2023-12-29'), null);
  const after = new Date(Date.parse(RATES.last) + 2 * 86400000).toISOString().slice(0, 10);
  assert.equal(C.rateFor(RATES, after), null);
});
test('שער ידני גובר על הטבלה', () => {
  const r = C.rateFor(RATES, '2023-06-01', { '2023-06-01': 3.7 });
  assert.equal(r.src, 'manual'); close(r.rate, 3.7);
});

/* ---------- מספרים, תאריכים ו-CSV ---------- */
test('parseNumber: סוגריים, מטבע, אלפים בפורמט אירופי', () => {
  assert.equal(C.parseNumber('(1,234.50)'), -1234.5);
  assert.equal(C.parseNumber('$12.30'), 12.3);
  assert.equal(C.parseNumber('1.234,56'), 1234.56);
  assert.ok(Number.isNaN(C.parseNumber('--')));
});
test('parseDate: ISO, Excel serial, יום/חודש וחודש/יום', () => {
  assert.equal(C.parseDate('2025-03-05, 10:00:00'), '2025-03-05');
  assert.equal(C.parseDate('45658'), '2025-01-01');
  assert.equal(C.parseDate('05/03/2025', 'dmy'), '2025-03-05');
  assert.equal(C.parseDate('05/03/2025', 'mdy'), '2025-05-03');
  assert.equal(C.parseDate('31/02/2025'), null);
});
test('parseCSV: מרכאות, פסיקים בתוך שדה ו-BOM', () => {
  const rows = C.parseCSV('﻿a,"b,c","d ""q"""\n1,2,3\n');
  assert.deepEqual(rows, [['a', 'b,c', 'd "q"'], ['1', '2', '3']]);
});
test('sideFrom: מילה שלמה בלבד', () => {
  assert.equal(C.sideFrom('Buy'), 'BUY');
  assert.equal(C.sideFrom('S'), 'SELL');
  assert.equal(C.sideFrom('מכירה'), 'SELL');
  assert.equal(C.sideFrom('Split'), '');
  assert.equal(C.sideFrom('Bonus'), '');
  assert.equal(C.sideFrom('Dividend'), 'DIV');
});
test('זיהוי אופציות לפי סימול', () => {
  assert.ok(C.isOptionSymbol('AAPL 20JUN25 250 C'));
  assert.ok(C.isOptionSymbol('WMT250815C00095000'));
  assert.ok(C.isOptionSymbol('AAPL 06/20/2025 250.00 C'));
  assert.ok(!C.isOptionSymbol('AAPL'));
});

/* ---------- קובץ הדוגמה (IBKR) ---------- */
test('IBKR: קובץ הדוגמה מזוהה ונקרא', () => {
  const res = C.parseFile(SAMPLE, 'sample.csv');
  assert.equal(res.format, 'ibkr');
  assert.ok(res.txns.some((t) => t.kind === 'BUY'));
  assert.ok(res.txns.some((t) => t.kind === 'SELL'));
  assert.ok(res.txns.some((t) => t.kind === 'DIV'));
  assert.ok(res.txns.filter((t) => t.kind === 'WHT').every((t) => t.amount > 0));
  const out = C.compute(res.txns, RATES, {});
  assert.equal(out.issues.length, 0);
  assert.equal(out.missingRates.length, 0);
  const s = C.summarize(out, '2025', 0);
  close(s.net, s.gains + s.losses);
  assert.ok(s.count > 0);
});

/* ---------- FIFO, עמלות, אופציות ---------- */
function tx(o) {
  return Object.assign({ id: 'x#' + Math.random(), src: 'a.csv', order: 0, kind: 'BUY', date: '2025-01-02', symbol: 'AAA', qty: 0, price: 0, comm: 0, amount: 0, mult: 1, cur: 'USD', note: '', dup: false, excluded: false, manual: false }, o);
}
test('FIFO: מכירה סוגרת קודם את הקנייה הוותיקה, עמלות לפי כמות (כ-6, כ-7)', () => {
  const txns = [
    tx({ order: 1, kind: 'BUY', date: '2025-01-02', qty: 10, price: 100, comm: 2 }),
    tx({ order: 2, kind: 'BUY', date: '2025-02-03', qty: 10, price: 120, comm: 2 }),
    tx({ order: 3, kind: 'SELL', date: '2025-03-03', qty: 15, price: 130, comm: 3 })
  ];
  const out = C.compute(txns, RATES, {});
  assert.equal(out.realizations.length, 2);
  const [a, b] = out.realizations;
  assert.equal(a.buyDate, '2025-01-02'); assert.equal(a.qty, 10);
  close(a.costUSD, 1002); close(a.proceedsUSD, 1300 - 2);
  assert.equal(b.qty, 5); close(b.costUSD, 600 + 1); close(b.proceedsUSD, 650 - 1);
  assert.equal(out.holdings[0].qty, 5);
});
test('מכירה בלי קנייה: עוצרים ולא מניחים עלות 0 (כ-8)', () => {
  const out = C.compute([tx({ kind: 'SELL', qty: 3, price: 10 })], RATES, {});
  assert.equal(out.realizations.length, 0);
  assert.equal(out.issues[0].type, 'missing-buy');
  close(out.issues[0].qty, 3);
});
test('אופציה: מכפיל 100, עמלה פעם אחת, פקיעה במחיר 0 (כ-6א)', () => {
  const sym = 'AAPL 20JUN25 250 C';
  const out = C.compute([
    tx({ symbol: sym, order: 1, kind: 'BUY', date: '2025-01-02', qty: 2, price: 1.5, comm: 1.3, mult: 100, note: 'option' }),
    tx({ symbol: sym, order: 2, kind: 'SELL', date: '2025-06-20', qty: 2, price: 0, comm: 0, mult: 100, note: 'option' })
  ], RATES, {});
  const r = out.realizations[0];
  close(r.costUSD, 301.3); close(r.proceedsUSD, 0);
  assert.ok(r.calc.loss < 0);
});
test('FIFO נפרד לכל חשבון מול משותף (כ-7א)', () => {
  const txns = [
    tx({ src: 'a.csv', order: 1, kind: 'BUY', date: '2025-01-02', qty: 1, price: 100 }),
    tx({ src: 'b.csv', order: 2, kind: 'BUY', date: '2025-02-03', qty: 1, price: 200 }),
    tx({ src: 'b.csv', order: 3, kind: 'SELL', date: '2025-03-03', qty: 1, price: 250 })
  ];
  const per = C.compute(txns, RATES, {}, { fifo: 'account' }).realizations[0];
  const all = C.compute(txns, RATES, {}, { fifo: 'all' }).realizations[0];
  assert.equal(per.buyPrice, 200); assert.equal(per.cross, false);
  assert.equal(all.buyPrice, 100); assert.equal(all.cross, true);
});

/* ---------- כפילויות ---------- */
test('כפילות בין שני קבצים של אותו חשבון מסומנת פעם אחת', () => {
  const a = tx({ src: 'a.csv', order: 1, qty: 5, price: 10 });
  const b = tx({ src: 'b.csv', order: 1, qty: 5, price: 10 });
  C.markDuplicates([a, b]);
  assert.equal(a.dup, false); assert.equal(b.dup, true);
});
test('שתי עסקאות זהות בשני חשבונות מזוהים שונים אינן כפילות', () => {
  const a = tx({ src: 'a.csv', order: 1, qty: 5, price: 10 });
  const b = tx({ src: 'b.csv', order: 1, qty: 5, price: 10 });
  const ids = { 'a.csv': 'U111', 'b.csv': 'U222' };
  C.markDuplicates([a, b], (t) => ids[t.src]);
  assert.equal(a.dup, false); assert.equal(b.dup, false);
});
test('שתי עסקאות זהות באותו קובץ אינן כפילות', () => {
  const a = tx({ order: 1, qty: 5, price: 10 }), b = tx({ order: 2, qty: 5, price: 10 });
  C.markDuplicates([a, b]);
  assert.equal(a.dup || b.dup, false);
});

/* ---------- סיכום וקיזוז ---------- */
function fakeResult(vals, divILS, whtILS) {
  return {
    realizations: vals.map((v) => ({ sellDate: '2025-05-01', calc: { taxable: v > 0 ? v : 0, loss: v < 0 ? v : 0, exempt: 0, ambiguous: false } })),
    income: [
      ...(divILS ? [{ kind: 'DIV', date: '2025-06-01', ils: divILS }] : []),
      ...(whtILS ? [{ kind: 'WHT', date: '2025-06-01', ils: whtILS }] : [])
    ]
  };
}
test('הפסד נטו מקוזז מול דיבידנד, והשאר עובר לשנה הבאה (כ-15)', () => {
  const s = C.summarize(fakeResult([500, -1500], 300, 75), '2025', 0);
  close(s.net, -1000); close(s.lossVsDiv, 300); close(s.carryOut, 700);
  close(s.cgTax, 0); close(s.divDue, 0);
});
test('הפסד מועבר מקוזז רק מול רווח הון, לא מול דיבידנד (כ-16)', () => {
  const s = C.summarize(fakeResult([1000], 400, 0), '2025', 1500);
  close(s.useCarry, 1000); close(s.carryOut, 500); close(s.cgTax, 0);
  close(s.divDue, 100);
});
test('זיכוי מס זר עד גובה המס בישראל, והעודף מסומן (כ-18)', () => {
  const s = C.summarize(fakeResult([], 1000, 300), '2025', 0);
  close(s.divIsraeli, 250); close(s.credit, 250); close(s.excessForeign, 50); close(s.divDue, 0);
});

/* ---------- התראת דיבידנדים חסרים ---------- */
test('dividendGaps: חשבון שהחזיק מניה 30 יום ובלי דיבידנד מקבל התראה (כ-19א)', () => {
  const txns = [tx({ kind: 'BUY', date: '2025-01-02', qty: 1, price: 10 })];
  const out = C.compute(txns, RATES, {});
  const g = C.dividendGaps(out, txns, '2025');
  assert.equal(g.length, 1); assert.deepEqual(g[0].symbols, ['AAA']);
});
