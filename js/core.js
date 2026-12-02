/* דוח פתוח: לוגיקת החישוב. בלי DOM, כדי שאפשר יהיה לבדוק אותה ב-Node (npm test). */
(function (root) {
  'use strict';

  var EPS = 1e-9;
  var TAX_RATE = 0.25;

  /* ---------- מספרים ותאריכים ---------- */

  function parseNumber(v) {
    if (v === null || v === undefined) return NaN;
    var s = String(v).trim();
    if (!s || s === '--' || s === '-') return NaN;
    var neg = false;
    if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
    s = s.replace(/[$₪€\s‏‎]/g, '').replace(/USD|ILS/gi, '');
    if (s.charAt(0) === '-') { neg = !neg; s = s.slice(1); }
    if (s.charAt(0) === '+') s = s.slice(1);
    if (/^\d{1,3}(\.\d{3})+,\d+$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
    else s = s.replace(/,/g, '');
    var n = parseFloat(s);
    if (isNaN(n)) return NaN;
    return neg ? -n : n;
  }

  function pad(n) { return (n < 10 ? '0' : '') + n; }

  function validYMD(y, m, d) {
    if (y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null;
    var dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCMonth() !== m - 1) return null;
    return y + '-' + pad(m) + '-' + pad(d);
  }

  /* fmt: 'auto' | 'dmy' | 'mdy' */
  function parseDate(v, fmt) {
    if (!v) return null;
    var s = String(v).trim();
    if (/^\d{5}(\.\d+)?$/.test(s)) {
      var serial = parseFloat(s);
      if (serial > 20000 && serial < 80000) {
        var dt0 = new Date(Date.UTC(1899, 11, 30) + Math.floor(serial) * 86400000);
        return validYMD(dt0.getUTCFullYear(), dt0.getUTCMonth() + 1, dt0.getUTCDate());
      }
    }
    var m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
    if (m) return validYMD(+m[1], +m[2], +m[3]);
    m = s.match(/^(\d{4})(\d{2})(\d{2})(?!\d)/);
    if (m) return validYMD(+m[1], +m[2], +m[3]);
    m = s.match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})/);
    if (m) {
      var a = +m[1], b = +m[2], y = +m[3];
      if (y < 100) y += 2000;
      var f = fmt || 'auto';
      if (f === 'auto') f = a > 12 ? 'dmy' : (b > 12 ? 'mdy' : 'dmy');
      return f === 'mdy' ? validYMD(y, a, b) : validYMD(y, b, a);
    }
    return null;
  }

  function guessDateFormat(values) {
    var dmy = 0, mdy = 0;
    values.forEach(function (v) {
      var m = String(v || '').trim().match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})/);
      if (!m) return;
      if (+m[1] > 12) dmy++;
      if (+m[2] > 12) mdy++;
    });
    if (mdy > dmy) return 'mdy';
    return 'dmy';
  }

  /* ---------- CSV ---------- */

  function detectDelimiter(text) {
    var first = text.split(/\r?\n/).slice(0, 5).join('\n');
    var c = (first.match(/,/g) || []).length;
    var sc = (first.match(/;/g) || []).length;
    var t = (first.match(/\t/g) || []).length;
    if (t > c && t > sc) return '\t';
    if (sc > c) return ';';
    return ',';
  }

  function parseCSV(text, delim) {
    if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
    var d = delim || detectDelimiter(text);
    var rows = [], row = [], field = '', inQ = false, i = 0, ch;
    while (i < text.length) {
      ch = text[i];
      if (inQ) {
        if (ch === '"') {
          if (text[i + 1] === '"') { field += '"'; i += 2; continue; }
          inQ = false; i++; continue;
        }
        field += ch; i++; continue;
      }
      if (ch === '"') { inQ = true; i++; continue; }
      if (ch === d) { row.push(field); field = ''; i++; continue; }
      if (ch === '\r') { i++; continue; }
      if (ch === '\n') { row.push(field); rows.push(row); row = []; field = ''; i++; continue; }
      field += ch; i++;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    return rows.filter(function (r) { return r.some(function (c) { return String(c).trim() !== ''; }); });
  }

  /* ---------- זיהוי פורמט ---------- */

  function detectFormat(rows) {
    for (var i = 0; i < Math.min(rows.length, 400); i++) {
      if (rows[i][0] === 'Trades' && rows[i][1] === 'Header') return 'ibkr';
      if (rows[i][0] === 'Statement' && rows[i][1] === 'Header') return 'ibkr';
    }
    for (var j = 0; j < Math.min(rows.length, 10); j++) {
      var h = rows[j].map(function (c) { return String(c).trim().toLowerCase(); });
      if (h.indexOf('action') >= 0 && (h.indexOf('fees & comm') >= 0 || h.indexOf('fees & comm.') >= 0)) return 'schwab';
      if (h.indexOf('open rate') >= 0 && h.indexOf('close rate') >= 0 && h.indexOf('units') >= 0) return 'etoro-closed';
      if (h.some(function (x) { return x.indexOf('net dividend received') >= 0; })) return 'etoro-div';
    }
    return 'generic';
  }

  function txBase(src, order) {
    return { id: src + '#' + order, src: src, order: order, kind: '', date: null, symbol: '', qty: 0, price: 0, comm: 0, amount: 0, mult: 1, cur: 'USD', note: '', dup: false, excluded: false, manual: false };
  }

  /* אופציה: AAPL 20JUN25 250 C, או AAPL250620C00250000, או AAPL 06/20/2025 250.00 C */
  function isOptionSymbol(sym) {
    var x = String(sym || '').trim().toUpperCase();
    return /^\S+\s+\d{1,2}[A-Z]{3}\d{2}\s+[\d.]+\s+[CP]$/.test(x) ||
      /^[A-Z.]{1,6}\s*\d{6}[CP]\d{8}$/.test(x) ||
      /^\S+\s+\d{2}\/\d{2}\/\d{4}\s+[\d.]+\s+[CP]$/.test(x);
  }

  /* Interactive Brokers: Activity Statement בפורמט CSV */
  function parseIBKR(rows, src) {
    var out = [], warnings = [], headers = {}, order = 0, skipped = 0, account = '';
    var sections = {};
    rows.forEach(function (r) {
      var sec = r[0], kind = r[1];
      if (kind === 'Header') { headers[sec] = r; sections[sec] = true; return; }
      if (kind !== 'Data') return;
      if (sec === 'Account Information' && r[2] === 'Account') { account = String(r[3] || '').trim(); return; }
      var h = headers[sec];
      if (!h) return;
      var get = function (name) { var k = h.indexOf(name); return k >= 0 ? r[k] : undefined; };
      if (sec === 'Trades') {
        var disc = get('DataDiscriminator');
        if (disc !== undefined && disc !== 'Order' && disc !== 'Trade') return;
        var cat = get('Asset Category') || '';
        var cur = get('Currency') || 'USD';
        var t = txBase(src, order++);
        t.symbol = String(get('Symbol') || '').trim();
        t.date = parseDate(get('Date/Time'));
        var q = parseNumber(get('Quantity'));
        t.price = parseNumber(get('T. Price'));
        t.comm = Math.abs(parseNumber(get('Comm/Fee')) || 0);
        t.cur = cur;
        var codes = String(get('Code') || '').split(';').map(function (c) { return c.trim(); });
        var isOpt = /option/i.test(cat) || (!/stock/i.test(cat) && isOptionSymbol(t.symbol));
        if (isOpt) {
          var mu = parseNumber(get('Multiplier'));
          t.mult = mu > 0 ? mu : 100;
          t.note = 'option';
          if (codes.indexOf('A') >= 0 || codes.indexOf('Ex') >= 0) { t.note = 'unsupported-exercise'; t.excluded = true; }
          else if (q < 0 && codes.indexOf('O') >= 0) { t.note = 'unsupported-short'; t.excluded = true; }
        } else if (!/stock/i.test(cat)) { t.note = 'unsupported-asset'; skipped++; t.excluded = true; }
        else if (codes.indexOf('A') >= 0 || codes.indexOf('Ex') >= 0) { t.note = 'from-exercise'; }
        if (cur !== 'USD') { t.note = 'unsupported-currency'; t.excluded = true; }
        if (isNaN(q) || q === 0 || !t.date || isNaN(t.price)) { skipped++; return; }
        t.kind = q > 0 ? 'BUY' : 'SELL';
        t.qty = Math.abs(q);
        out.push(t);
      } else if (sec === 'Dividends' || sec === 'Withholding Tax') {
        var c2 = String(get('Currency') || '');
        if (/^total/i.test(c2)) return;
        var d = txBase(src, order++);
        d.kind = sec === 'Dividends' ? 'DIV' : 'WHT';
        d.date = parseDate(get('Date'));
        var desc = String(get('Description') || '');
        d.symbol = desc.split('(')[0].trim().split(' ')[0];
        var amt = parseNumber(get('Amount'));
        if (!d.date || isNaN(amt)) return;
        d.amount = d.kind === 'WHT' ? -amt : amt;
        d.cur = c2 || 'USD';
        d.note = desc;
        if (d.cur !== 'USD') { d.note = 'unsupported-currency'; d.excluded = true; }
        out.push(d);
      }
    });
    if (sections['Corporate Actions']) warnings.push('corporate-actions');
    if (out.some(function (t) { return t.note === 'unsupported-asset'; })) warnings.push('unsupported-asset');
    if (out.some(function (t) { return t.note === 'unsupported-currency'; })) warnings.push('unsupported-currency');
    if (out.some(function (t) { return t.note === 'option'; })) warnings.push('options');
    if (out.some(function (t) { return t.note === 'unsupported-exercise' || t.note === 'from-exercise'; })) warnings.push('exercise');
    if (out.some(function (t) { return t.note === 'unsupported-short'; })) warnings.push('short-options');
    return { txns: out, warnings: warnings, skipped: skipped, account: account };
  }

  /* Charles Schwab: היסטוריית חשבון בפורמט CSV */
  function parseSchwab(rows, src) {
    var hi = 0;
    for (var i = 0; i < Math.min(rows.length, 10); i++) {
      if (rows[i].map(function (c) { return String(c).trim().toLowerCase(); }).indexOf('action') >= 0) { hi = i; break; }
    }
    var h = rows[hi].map(function (c) { return String(c).trim().toLowerCase(); });
    var col = function (n) { return h.indexOf(n); };
    var iD = col('date'), iA = col('action'), iS = col('symbol'), iQ = col('quantity'), iP = col('price');
    var iF = col('fees & comm') >= 0 ? col('fees & comm') : col('fees & comm.');
    var iAm = col('amount');
    var out = [], order = 0, skipped = 0;
    rows.slice(hi + 1).forEach(function (r) {
      var act = String(r[iA] || '').trim().toLowerCase();
      var date = parseDate(String(r[iD] || '').split(' as of ')[0], 'mdy');
      if (!date) { skipped++; return; }
      var t = txBase(src, order++);
      t.date = date;
      t.symbol = String(r[iS] || '').trim();
      if (act === 'buy' || act === 'reinvest shares') t.kind = 'BUY';
      else if (act === 'sell') t.kind = 'SELL';
      else if (/div/.test(act) && !/adj/.test(act)) t.kind = 'DIV';
      else if (/nra|withhold|foreign tax/.test(act)) t.kind = 'WHT';
      else { skipped++; return; }
      if (t.kind === 'BUY' || t.kind === 'SELL') {
        t.qty = Math.abs(parseNumber(r[iQ]));
        t.price = parseNumber(r[iP]);
        t.comm = Math.abs(parseNumber(r[iF]) || 0);
        if (isOptionSymbol(t.symbol)) { t.mult = 100; t.note = 'option'; }
        if (!t.qty || isNaN(t.price)) { skipped++; return; }
      } else {
        var a = parseNumber(r[iAm]);
        if (isNaN(a)) { skipped++; return; }
        t.amount = t.kind === 'WHT' ? -a : a;
      }
      out.push(t);
    });
    return { txns: out, warnings: out.some(function (t) { return t.note === 'option'; }) ? ['options'] : [], skipped: skipped };
  }

  /* קובץ כללי: מיפוי עמודות */
  var FIELD_HINTS = {
    date: ['date', 'trade date', 'תאריך', 'תאריך עסקה', 'date/time', 'time'],
    symbol: ['symbol', 'ticker', 'סימול', 'נייר', 'שם נייר', 'instrument'],
    side: ['side', 'action', 'type', 'buy/sell', 'פעולה', 'סוג', 'סוג פעולה'],
    qty: ['quantity', 'qty', 'units', 'shares', 'כמות'],
    price: ['price', 'trade price', 't. price', 'מחיר', 'שער', 'מחיר ביצוע'],
    comm: ['commission', 'comm', 'fee', 'fees', 'comm/fee', 'עמלה', 'עמלות'],
    amount: ['amount', 'net amount', 'סכום ברוטו', 'סכום', 'תמורה'],
    acct: ['account', 'account id', 'חשבון'],
    asset: ['asset category', 'asset type', 'security type', 'סוג נייר', 'סוג ני"ע'],
    cur: ['currency', 'מטבע']
  };

  function guessMapping(header) {
    var h = header.map(function (c) { return String(c).trim().toLowerCase(); });
    var map = {};
    Object.keys(FIELD_HINTS).forEach(function (f) {
      var idx = -1;
      FIELD_HINTS[f].some(function (hint) { idx = h.indexOf(hint); return idx >= 0; });
      if (idx < 0) FIELD_HINTS[f].some(function (hint) { idx = h.findIndex(function (x) { return x.indexOf(hint) >= 0; }); return idx >= 0; });
      map[f] = idx;
    });
    return map;
  }

  function sideFrom(v, qty) {
    var s = String(v || '').trim().toLowerCase();
    /* מילה שלמה בלבד: "s" לא יתפוס "split", ו-"b" לא יתפוס "bonus" */
    if (/^(buy|bought|bot|b|קנייה|קניה|רכישה)(?![a-z])/.test(s)) return 'BUY';
    if (/^(sell|sold|sld|s|מכירה)(?![a-z])/.test(s)) return 'SELL';
    if (/div|דיבידנד/.test(s)) return 'DIV';
    if (/tax|withhold|מס/.test(s)) return 'WHT';
    if (!s && !isNaN(qty)) return qty > 0 ? 'BUY' : (qty < 0 ? 'SELL' : '');
    return '';
  }

  function parseGeneric(rows, src, mapping, dateFmt) {
    var header = rows[0] || [];
    var map = mapping || guessMapping(header);
    var fmt = dateFmt || guessDateFormat(rows.slice(1).map(function (r) { return r[map.date]; }));
    var out = [], order = 0, skipped = 0;
    rows.slice(1).forEach(function (r) {
      var t = txBase(src, order++);
      t.date = map.date >= 0 ? parseDate(r[map.date], fmt) : null;
      t.symbol = map.symbol >= 0 ? String(r[map.symbol] || '').trim().replace(/\s+/g, ' ') : '';
      if (map.acct >= 0 && String(r[map.acct] || '').trim()) t.acct = String(r[map.acct]).trim();
      if (map.cur >= 0 && String(r[map.cur] || '').trim()) t.cur = String(r[map.cur]).trim().toUpperCase();
      var assetTxt = map.asset >= 0 ? String(r[map.asset] || '') : '';
      var q = map.qty >= 0 ? parseNumber(r[map.qty]) : NaN;
      t.kind = sideFrom(map.side >= 0 ? r[map.side] : '', q);
      if (!t.date || !t.kind) { skipped++; return; }
      if (t.kind === 'BUY' || t.kind === 'SELL') {
        t.qty = Math.abs(q);
        t.price = map.price >= 0 ? parseNumber(r[map.price]) : NaN;
        t.comm = map.comm >= 0 ? Math.abs(parseNumber(r[map.comm]) || 0) : 0;
        if (/option|אופצי/i.test(assetTxt) || isOptionSymbol(t.symbol)) { t.mult = 100; t.note = 'option'; }
        else if (/future|cfd|חוזה|forex|מט"ח/i.test(assetTxt)) { t.note = 'unsupported-asset'; t.excluded = true; }
        if (!t.qty || isNaN(t.price)) { skipped++; return; }
      } else {
        var a = map.amount >= 0 ? parseNumber(r[map.amount]) : NaN;
        if (isNaN(a)) { skipped++; return; }
        /* דיבידנד: הסכום כמו שהוא (שלילי הוא ביטול). מס: שלילי הוא ניכוי, חיובי הוא החזר */
        t.amount = t.kind === 'WHT' ? -a : a;
      }
      if (t.cur && t.cur !== 'USD') { t.note = 'unsupported-currency'; t.excluded = true; }
      out.push(t);
    });
    /* קובץ שבו כל המס שנוכה רשום בסכום חיובי: אז החיובי הוא הניכוי */
    var wh = out.filter(function (t) { return t.kind === 'WHT'; });
    if (wh.length && wh.every(function (t) { return t.amount < 0; })) wh.forEach(function (t) { t.amount = -t.amount; });
    var dv = out.filter(function (t) { return t.kind === 'DIV'; });
    if (dv.length && dv.every(function (t) { return t.amount < 0; })) dv.forEach(function (t) { t.amount = -t.amount; });
    var ok = map.date >= 0 && (map.side >= 0 || map.qty >= 0) && map.qty >= 0 && map.price >= 0;
    var gw = ok ? [] : ['needs-mapping'];
    if (out.some(function (t) { return t.note === 'option'; })) gw.push('options');
    return { txns: out, warnings: gw, skipped: skipped, mapping: map, dateFmt: fmt, header: header };
  }


  function headerAt(rows, test) {
    for (var i = 0; i < Math.min(rows.length, 10); i++) {
      var h = rows[i].map(function (c) { return String(c).trim().toLowerCase(); });
      if (test(h)) return { i: i, h: h };
    }
    return null;
  }
  function findCol(h, names) {
    for (var k = 0; k < names.length; k++) { var x = h.indexOf(names[k]); if (x >= 0) return x; }
    for (var k2 = 0; k2 < names.length; k2++) { var y = h.findIndex(function (c) { return c.indexOf(names[k2]) >= 0; }); if (y >= 0) return y; }
    return -1;
  }

  /* eToro: גיליון פוזיציות סגורות. כל שורה היא קנייה ומכירה. */
  function parseEtoroClosed(rows, src) {
    var hd = headerAt(rows, function (h) { return h.indexOf('open rate') >= 0 && h.indexOf('close rate') >= 0; });
    var h = hd.h, out = [], order = 0, skipped = 0, flagged = 0;
    var iAct = findCol(h, ['action']), iUnits = findCol(h, ['units']), iOD = findCol(h, ['open date']), iCD = findCol(h, ['close date']);
    var iOR = findCol(h, ['open rate']), iCR = findCol(h, ['close rate']), iLev = findCol(h, ['leverage']), iType = findCol(h, ['type']), iIsin = findCol(h, ['isin']);
    rows.slice(hd.i + 1).forEach(function (r) {
      var act = String(r[iAct] || '').trim();
      var units = parseNumber(r[iUnits]), or = parseNumber(r[iOR]), cr = parseNumber(r[iCR]);
      var od = parseDate(String(r[iOD] || '').split(' ')[0], 'dmy'), cd = parseDate(String(r[iCD] || '').split(' ')[0], 'dmy');
      if (!od || !cd || !(units > 0) || isNaN(or) || isNaN(cr)) { skipped++; return; }
      var sym = (iIsin >= 0 && String(r[iIsin] || '').trim()) || act.replace(/^(buy|sell)\s+/i, '');
      var lev = iLev >= 0 ? parseNumber(r[iLev]) : 1;
      var type = iType >= 0 ? String(r[iType] || '') : '';
      var bad = /^sell/i.test(act) ? 'unsupported-short' : ((lev && lev !== 1) || /cfd/i.test(type) ? 'unsupported-asset' : '');
      var b = txBase(src, order++), s2 = txBase(src, order++);
      b.kind = 'BUY'; b.date = od; b.symbol = sym; b.qty = units; b.price = or;
      s2.kind = 'SELL'; s2.date = cd; s2.symbol = sym; s2.qty = units; s2.price = cr;
      if (bad) { b.note = s2.note = bad; b.excluded = s2.excluded = true; flagged++; }
      out.push(b, s2);
    });
    var w = ['etoro-fees'];
    if (flagged) w.push('unsupported-asset');
    return { txns: out, warnings: w, skipped: skipped };
  }

  /* eToro: גיליון דיבידנדים */
  function parseEtoroDiv(rows, src) {
    var hd = headerAt(rows, function (h) { return h.some(function (x) { return x.indexOf('net dividend received') >= 0; }); });
    var h = hd.h, out = [], order = 0, skipped = 0;
    var iD = findCol(h, ['date of payment', 'date']), iN = findCol(h, ['instrument name', 'instrument']), iNet = findCol(h, ['net dividend received (usd)', 'net dividend received']);
    var iW = findCol(h, ['withholding tax amount (usd)', 'withholding tax amount']), iIsin = findCol(h, ['isin']);
    rows.slice(hd.i + 1).forEach(function (r) {
      var date = parseDate(String(r[iD] || '').split(' ')[0], 'dmy');
      var net = parseNumber(r[iNet]), wht = iW >= 0 ? Math.abs(parseNumber(r[iW]) || 0) : 0;
      if (!date || isNaN(net)) { skipped++; return; }
      var sym = (iIsin >= 0 && String(r[iIsin] || '').trim()) || String(r[iN] || '').trim();
      var dv = txBase(src, order++); dv.kind = 'DIV'; dv.date = date; dv.symbol = sym; dv.amount = net + wht; out.push(dv);
      if (wht) { var w2 = txBase(src, order++); w2.kind = 'WHT'; w2.date = date; w2.symbol = sym; w2.amount = wht; out.push(w2); }
    });
    return { txns: out, warnings: [], skipped: skipped };
  }

  function parseRows(rows, src, opts) {
    opts = opts || {};
    if (!rows.length) return { format: 'empty', txns: [], warnings: ['empty'], skipped: 0 };
    var fmt = opts.forceGeneric ? 'generic' : detectFormat(rows);
    var res;
    if (fmt === 'ibkr') res = parseIBKR(rows, src);
    else if (fmt === 'schwab') res = parseSchwab(rows, src);
    else if (fmt === 'etoro-closed') res = parseEtoroClosed(rows, src);
    else if (fmt === 'etoro-div') res = parseEtoroDiv(rows, src);
    else res = parseGeneric(rows, src, opts.mapping, opts.dateFmt);
    res.format = fmt;
    if (!res.txns.length && res.warnings.indexOf('needs-mapping') < 0) res.warnings.push('no-rows');
    return res;
  }

  /* חוברת Excel: כל הגיליונות המוכרים נקראים יחד. אם אין, הגיליון הגדול ביותר עובר להתאמת עמודות. */
  function parseWorkbook(sheets, src, opts) {
    opts = opts || {};
    if (opts.sheet !== undefined) {
      var sh = sheets[opts.sheet] || sheets[0];
      var r1 = parseRows(sh.rows, src, opts); r1.sheet = opts.sheet; return r1;
    }
    var known = [], order = 0;
    sheets.forEach(function (sh, i) {
      var f = detectFormat(sh.rows);
      if (f !== 'generic') { var r = parseRows(sh.rows, src); r.txns.forEach(function (t) { t.order = order++; t.id = src + '#' + t.order; }); known.push(r); }
    });
    if (known.length) {
      var all = { format: known.map(function (k) { return k.format; }).join('+'), txns: [], warnings: [], skipped: 0 };
      known.forEach(function (k) { all.txns = all.txns.concat(k.txns); all.skipped += k.skipped; k.warnings.forEach(function (w) { if (all.warnings.indexOf(w) < 0 && w !== 'no-rows') all.warnings.push(w); }); });
      return all;
    }
    var best = 0;
    sheets.forEach(function (sh, i) { if (sh.rows.length > sheets[best].rows.length) best = i; });
    var g = parseRows(sheets[best].rows, src, opts); g.sheet = best; return g;
  }

  /* ---------- קריאת xlsx: zip ו-XML, בלי ספריות ---------- */
  function u16(b, o) { return b[o] | (b[o + 1] << 8); }
  function u32(b, o) { return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0; }
  function inflate(bytes) {
    var ds = new DecompressionStream('deflate-raw');
    var stream = new Blob([bytes]).stream().pipeThrough(ds);
    return new Response(stream).arrayBuffer().then(function (ab) { return new Uint8Array(ab); });
  }
  function unzip(buf, want) {
    var b = new Uint8Array(buf), eocd = -1;
    for (var i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) { if (u32(b, i) === 0x06054b50) { eocd = i; break; } }
    if (eocd < 0) return Promise.reject(new Error('not-zip'));
    var n = u16(b, eocd + 10), off = u32(b, eocd + 16), files = {}, jobs = [];
    var dec = new TextDecoder('utf-8');
    for (var k = 0; k < n; k++) {
      if (u32(b, off) !== 0x02014b50) break;
      var method = u16(b, off + 10), csize = u32(b, off + 20), nl = u16(b, off + 28), el = u16(b, off + 30), cl = u16(b, off + 32), lho = u32(b, off + 42);
      var name = dec.decode(b.subarray(off + 46, off + 46 + nl));
      off += 46 + nl + el + cl;
      if (!want(name)) continue;
      var start = lho + 30 + u16(b, lho + 26) + u16(b, lho + 28);
      var data = b.subarray(start, start + csize);
      (function (nm, m, dt) {
        jobs.push((m === 0 ? Promise.resolve(dt) : inflate(dt)).then(function (out) { files[nm] = dec.decode(out); }));
      })(name, method, data);
    }
    return Promise.all(jobs).then(function () { return files; });
  }
  function xmlText(s) { return s.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, function (m, c) { return String.fromCharCode(+c); }).replace(/&amp;/g, '&'); }
  function colIndex(ref) { var m = ref.match(/^[A-Z]+/); if (!m) return 0; var n = 0; for (var i = 0; i < m[0].length; i++) n = n * 26 + (m[0].charCodeAt(i) - 64); return n - 1; }
  function readXlsx(buf) {
    return unzip(buf, function (n) { return /^xl\/(workbook\.xml|sharedStrings\.xml|_rels\/workbook\.xml\.rels|worksheets\/[^/]+\.xml)$/.test(n); }).then(function (f) {
      var shared = [];
      if (f['xl/sharedStrings.xml']) (f['xl/sharedStrings.xml'].match(/<si>[\s\S]*?<\/si>/g) || []).forEach(function (si) {
        shared.push((si.match(/<t[^>]*>[\s\S]*?<\/t>/g) || []).map(xmlText).join(''));
      });
      var rels = {};
      (f['xl/_rels/workbook.xml.rels'] || '').replace(/<Relationship\b[^>]*>/g, function (tag) {
        var id = (tag.match(/Id="([^"]+)"/) || [])[1], t = (tag.match(/Target="([^"]+)"/) || [])[1];
        if (id && t) rels[id] = 'xl/' + t.replace(/^\/?xl\//, '').replace(/^\//, '');
        return tag;
      });
      var sheets = [];
      (f['xl/workbook.xml'] || '').replace(/<sheet\b[^>]*>/g, function (tag) {
        var nm = xmlText((tag.match(/name="([^"]*)"/) || [])[1] || '');
        var rid = (tag.match(/r:id="([^"]+)"/) || [])[1];
        sheets.push({ name: nm, path: rels[rid] });
        return tag;
      });
      if (!sheets.length) Object.keys(f).filter(function (k) { return /worksheets\//.test(k); }).sort().forEach(function (k, i) { sheets.push({ name: 'גיליון ' + (i + 1), path: k }); });
      return sheets.filter(function (s) { return f[s.path]; }).map(function (s) {
        var rows = [];
        (f[s.path].match(/<row\b[\s\S]*?<\/row>/g) || []).forEach(function (rx) {
          var row = [];
          (rx.match(/<c\b[^>]*\/>|<c\b[^>]*>[\s\S]*?<\/c>/g) || []).forEach(function (cx) {
            var ref = (cx.match(/\br="([A-Z]+\d+)"/) || [])[1];
            var t = (cx.match(/\bt="([^"]+)"/) || [])[1];
            var v = (cx.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
            var val = '';
            if (t === 's') val = shared[+v] || '';
            else if (t === 'inlineStr') val = (cx.match(/<t[^>]*>[\s\S]*?<\/t>/g) || []).map(xmlText).join('');
            else if (v !== undefined) val = xmlText(v);
            var ci = ref ? colIndex(ref) : row.length;
            while (row.length < ci) row.push('');
            row[ci] = val;
          });
          if (row.some(function (c) { return String(c).trim() !== ''; })) rows.push(row);
        });
        return { name: s.name, rows: rows };
      });
    });
  }

  function parseFile(text, src, opts) {
    return parseRows(parseCSV(text), src, opts);
  }

  /* ---------- כפילויות בין קבצים ---------- */

  /* idOf: מזהה חשבון ודאי (מספר חשבון מהדוח או עמודת חשבון), או ''.
     עסקאות זהות משני חשבונות שונים ומזוהים אינן כפילות. */
  function txKey(t, idOf) {
    var r = function (x) { return Math.round((x || 0) * 10000); };
    var id = idOf ? (idOf(t) || '') : '';
    return [id, t.kind, t.date, t.symbol.toUpperCase(), r(t.qty), r(t.price), r(t.amount)].join('|');
  }

  function markDuplicates(txns, idOf) {
    var seen = {};
    txns.forEach(function (t) { t.dup = false; });
    txns.slice().sort(function (a, b) { return a.src < b.src ? -1 : a.src > b.src ? 1 : a.order - b.order; }).forEach(function (t) {
      if (t.manual) return;
      var k = txKey(t, idOf);
      if (!seen[k]) { seen[k] = { src: t.src, count: 1, perSrc: {} }; seen[k].perSrc[t.src] = 1; return; }
      var e = seen[k];
      e.perSrc[t.src] = (e.perSrc[t.src] || 0) + 1;
      var maxOther = 0;
      Object.keys(e.perSrc).forEach(function (s) { if (s !== t.src) maxOther = Math.max(maxOther, e.perSrc[s]); });
      if (e.perSrc[t.src] <= maxOther) t.dup = true;
    });
    return txns;
  }

  /* ---------- שערים ---------- */

  function makeRates(compact) {
    var map = {}, keys = [];
    compact.trim().split(/\s+/).forEach(function (p) {
      var a = p.split(':');
      var d = a[0].slice(0, 4) + '-' + a[0].slice(4, 6) + '-' + a[0].slice(6, 8);
      map[d] = parseFloat(a[1]);
      keys.push(d);
    });
    keys.sort();
    return { map: map, keys: keys, first: keys[0], last: keys[keys.length - 1] };
  }

  function daysBetween(a, b) {
    return Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 86400000);
  }

  function rateFor(rates, date, manual) {
    if (manual && manual[date] > 0) return { rate: manual[date], src: 'manual', on: date };
    if (rates.map[date]) return { rate: rates.map[date], src: 'boi', on: date };
    if (date < rates.first) return null;
    /* אחרי סוף הטבלה השער קיים אבל לא אצלנו: לא לוקחים את השער האחרון בטבלה */
    if (date > rates.last) return null;
    var lo = 0, hi = rates.keys.length - 1, best = -1;
    while (lo <= hi) {
      var mid = (lo + hi) >> 1;
      if (rates.keys[mid] < date) { best = mid; lo = mid + 1; } else hi = mid - 1;
    }
    if (best < 0) return null;
    var k = rates.keys[best];
    if (daysBetween(k, date) > 10) return null;
    return { rate: rates.map[k], src: 'boi-prev', on: k };
  }

  /* ---------- רווח ריאלי לפי כללים 9–13 ---------- */

  function realGain(costUSD, buyRate, proceedsUSD, sellRate) {
    var C = costUSD * buyRate;
    var P = proceedsUSD * sellRate;
    var N = P - C;
    var I = costUSD * (sellRate - buyRate);
    var r = { cost: C, proceeds: P, nominal: N, inflation: I, taxable: 0, loss: 0, exempt: 0, rule: '', ambiguous: false };
    if (N >= 0) {
      if (I > 0) {
        r.taxable = Math.max(0, N - I);
        r.exempt = N - r.taxable;
        r.rule = 'כ-9';
      } else {
        r.taxable = N;
        r.rule = 'כ-10';
      }
    } else if (I >= 0) {
      r.loss = N;
      r.rule = 'כ-11';
    } else {
      var x = N - I;
      if (x <= 0) { r.loss = x; r.rule = 'כ-12'; }
      else { r.rule = 'כ-13'; r.ambiguous = true; }
    }
    return r;
  }

  /* ---------- FIFO והחישוב כולו ---------- */

  function compute(txns, rates, manualRates, opts) {
    opts = opts || {};
    var acctOf = opts.acctOf || function (t) { return t.src; };
    var perAcct = opts.fifo !== 'all';
    var active = txns.filter(function (t) { return !t.excluded && !t.dup; });
    var trades = active.filter(function (t) { return t.kind === 'BUY' || t.kind === 'SELL'; });
    trades.sort(function (a, b) {
      if (a.date !== b.date) return a.date < b.date ? -1 : 1;
      if (a.kind !== b.kind) return a.kind === 'BUY' ? -1 : 1;
      return a.order - b.order;
    });
    var queues = {}, realizations = [], issues = [], missingRates = {};
    var rf = function (d) {
      var r = rateFor(rates, d, manualRates);
      if (!r) missingRates[d] = true;
      return r;
    };
    var lotsHeld = [];
    trades.forEach(function (t) {
      var sym = t.symbol.toUpperCase();
      var acct = acctOf(t);
      var key = perAcct ? acct + '\u0001' + sym : sym;
      var q = queues[key] || (queues[key] = []);
      if (t.kind === 'BUY') {
        q.push({ tx: t, left: t.qty, acct: acct });
        return;
      }
      var need = t.qty;
      while (need > EPS && q.length) {
        var lot = q[0];
        var take = Math.min(need, lot.left);
        var m1 = lot.tx.mult || 1, m2 = t.mult || 1;
        var costUSD = take * lot.tx.price * m1 + lot.tx.comm * take / lot.tx.qty;
        var procUSD = take * t.price * m2 - t.comm * take / t.qty;
        var br = rf(lot.tx.date), sr = rf(t.date);
        var rec = {
          symbol: sym, qty: take, buyDate: lot.tx.date, sellDate: t.date, mult: m1, option: m1 !== 1 || t.note === 'option',
          buyAcct: lot.acct, sellAcct: acct, cross: lot.acct !== acct,
          buyPrice: lot.tx.price, sellPrice: t.price,
          buyComm: lot.tx.comm * take / lot.tx.qty, sellComm: t.comm * take / t.qty,
          costUSD: costUSD, proceedsUSD: procUSD, gainUSD: procUSD - costUSD,
          buyRate: br, sellRate: sr, buyTx: lot.tx.id, sellTx: t.id, calc: null
        };
        if (br && sr) rec.calc = realGain(costUSD, br.rate, procUSD, sr.rate);
        realizations.push(rec);
        lot.left -= take;
        need -= take;
        if (lot.left <= EPS) q.shift();
      }
      if (need > EPS) issues.push({ type: 'missing-buy', symbol: sym, date: t.date, qty: need, tx: t.id, acct: acct });
    });
    var holdings = [], hmap = {};
    Object.keys(queues).forEach(function (k) {
      queues[k].forEach(function (l) {
        if (l.left <= EPS) return;
        var sym = l.tx.symbol.toUpperCase(), hk = l.acct + '\u0001' + sym;
        if (!hmap[hk]) { hmap[hk] = { symbol: sym, acct: l.acct, qty: 0, since: l.tx.date }; holdings.push(hmap[hk]); }
        hmap[hk].qty += l.left;
        if (l.tx.date < hmap[hk].since) hmap[hk].since = l.tx.date;
      });
    });
    var income = active.filter(function (t) { return t.kind === 'DIV' || t.kind === 'WHT'; }).map(function (t) {
      var r = rf(t.date);
      return { tx: t, kind: t.kind, date: t.date, symbol: t.symbol.toUpperCase(), acct: acctOf(t), usd: t.amount, rate: r, ils: r ? t.amount * r.rate : null };
    });
    return { realizations: realizations, issues: issues, missingRates: Object.keys(missingRates).sort(), holdings: holdings, income: income, perAcct: perAcct, crossCount: realizations.filter(function (r) { return r.cross; }).length };
  }

  function dividendGaps(result, txns, year, acctOf) {
    acctOf = acctOf || function (t) { return t.src; };
    var y = String(year), ys = y + '-01-01', ye = y + '-12-31';
    var hasDiv = {}, accts = {};
    txns.forEach(function (t) {
      if (t.dup || t.excluded) return;
      var a = acctOf(t); accts[a] = true;
      if ((t.kind === 'DIV' || t.kind === 'WHT') && t.date.slice(0, 4) === y) hasDiv[a] = true;
    });
    var held = {};
    var add = function (acct, sym, from, to) {
      var a = from > ys ? from : ys, b = to < ye ? to : ye;
      if (b < a) return;
      var days = daysBetween(a, b);
      if (days < 30) return;
      var k = acct; held[k] = held[k] || {};
      held[k][sym] = Math.max(held[k][sym] || 0, days);
    };
    result.realizations.forEach(function (r) { if (!r.option) add(r.buyAcct, r.symbol, r.buyDate, r.sellDate); });
    result.holdings.forEach(function (h) { if (!/\s/.test(h.symbol)) add(h.acct, h.symbol, h.since, ye); });
    var out = [];
    Object.keys(held).forEach(function (a) {
      if (hasDiv[a]) return;
      var syms = Object.keys(held[a]).sort(function (p, q) { return held[a][q] - held[a][p]; });
      if (syms.length) out.push({ acct: a, symbols: syms });
    });
    return out;
  }

  function years(result) {
    var ys = {};
    result.realizations.forEach(function (r) { ys[r.sellDate.slice(0, 4)] = true; });
    result.income.forEach(function (r) { ys[r.date.slice(0, 4)] = true; });
    return Object.keys(ys).sort();
  }

  /* ---------- סיכום שנתי וקיזוז, כללים 15–19 ---------- */

  function summarize(result, year, carryIn) {
    carryIn = Math.max(0, carryIn || 0);
    var reals = result.realizations.filter(function (r) { return r.sellDate.slice(0, 4) === String(year); });
    var blocked = reals.filter(function (r) { return !r.calc; }).length;
    var gains = 0, losses = 0, exempt = 0, ambiguous = 0;
    reals.forEach(function (r) {
      if (!r.calc) return;
      gains += r.calc.taxable;
      losses += r.calc.loss;
      exempt += r.calc.exempt;
      if (r.calc.ambiguous) ambiguous++;
    });
    var inc = result.income.filter(function (r) { return r.date.slice(0, 4) === String(year); });
    var divGross = 0, wht = 0, incBlocked = 0;
    inc.forEach(function (r) {
      if (r.ils === null) { incBlocked++; return; }
      if (r.kind === 'DIV') divGross += r.ils; else wht += r.ils;
    });
    var net = gains + losses;
    var useCarry = 0, lossVsDiv = 0, carryOut = carryIn, taxableCG = 0;
    if (net >= 0) {
      useCarry = Math.min(carryIn, net);
      taxableCG = net - useCarry;
      carryOut = carryIn - useCarry;
    } else {
      var cur = -net;
      lossVsDiv = Math.min(cur, divGross);
      carryOut = carryIn + (cur - lossVsDiv);
    }
    var cgTax = TAX_RATE * taxableCG;
    var divTaxable = divGross - lossVsDiv;
    var divIsraeli = TAX_RATE * divTaxable;
    var credit = Math.min(wht, divIsraeli);
    var divDue = divIsraeli - credit;
    return {
      year: String(year), count: reals.length, blocked: blocked + incBlocked, ambiguous: ambiguous,
      gains: gains, losses: losses, exempt: exempt, net: net,
      carryIn: carryIn, useCarry: useCarry, lossVsDiv: lossVsDiv, carryOut: carryOut, taxableCG: taxableCG, cgTax: cgTax,
      divGross: divGross, wht: wht, divTaxable: divTaxable, divIsraeli: divIsraeli, credit: credit, divDue: divDue,
      excessForeign: wht - credit, totalDue: cgTax + divDue
    };
  }

  var api = {
    parseNumber: parseNumber, parseDate: parseDate, parseCSV: parseCSV, detectFormat: detectFormat,
    parseFile: parseFile, parseRows: parseRows, parseWorkbook: parseWorkbook, readXlsx: readXlsx, parseGeneric: parseGeneric, guessMapping: guessMapping, markDuplicates: markDuplicates,
    sideFrom: sideFrom, txKey: txKey,
    makeRates: makeRates, rateFor: rateFor, realGain: realGain, compute: compute, years: years, summarize: summarize, dividendGaps: dividendGaps, isOptionSymbol: isOptionSymbol,
    TAX_RATE: TAX_RATE
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.DochCore = api;
})(this);
