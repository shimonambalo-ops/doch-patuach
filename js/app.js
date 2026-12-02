/* דוח פתוח: ממשק. תלוי ב-core.js ובקובצי data/. */
/* דוח פתוח: ממשק */
(function () {
  'use strict';
  var C = window.DochCore;
  var RATES = C.makeRates(window.DOCH_RATES);
  var KEY = 'dochpatuach.v1';

  function dTxt(x) { var p = String(x || '').split('-'); return p.length === 3 ? (+p[2]) + '.' + (+p[1]) + '.' + p[0] : ''; }
  var PREVIEW_ROWS = 15;
  var KIND = { BUY: 'קנייה', SELL: 'מכירה', DIV: 'דיבידנד', WHT: 'מס שנוכה בחו"ל' };
  var BROKERS = [
    { id: 'ibkr', label: 'Interactive Brokers', note: 'דוח פעילות CSV' },
    { id: 'schwab', label: 'Charles Schwab', note: 'היסטוריית חשבון CSV' },
    { id: 'etoro', label: 'eToro', note: 'ייצוא ל-CSV' },
    { id: 'other', label: 'ברוקר אחר', note: 'נתאים עמודות יחד' }
  ];
  var HOWTO = {
    ibkr: ['נכנסים לחשבון באתר ופותחים את אזור הדוחות (<bdi>Reports</bdi>).', 'בוחרים דוח פעילות (<bdi>Activity Statement</bdi>) לתקופה של שנה.', 'מורידים בפורמט <bdi>CSV</bdi>. אם קנית לפני השנה, מורידים גם את השנים של הקניות.'],
    schwab: ['נכנסים לחשבון ופותחים את היסטוריית העסקאות (<bdi>History</bdi>).', 'בוחרים טווח תאריכים שכולל גם את הקניות.', 'מורידים בפורמט <bdi>CSV</bdi>.'],
    etoro: ['מורידים את דוח החשבון מהאזור האישי.', 'פותחים אותו ב-Excel ושומרים את גיליון העסקאות כ-<bdi>CSV</bdi>.', 'בהעלאה נתאים את העמודות: תאריך, נייר, פעולה, כמות ומחיר.'],
    other: ['מורידים מהברוקר קובץ עסקאות בפורמט <bdi>CSV</bdi>.', 'צריך עמודות של תאריך, נייר, קנייה או מכירה, כמות ומחיר.', 'בהעלאה נתאים את העמודות, וזה נשמר לקובץ.']
  };
  var RULE_TEXT = {
    'כ-9': 'גם המניה וגם הדולר עלו. החלק של הרווח שנובע מעליית הדולר פטור, ומס משולם רק על השאר.',
    'כ-9-0': 'הדולר עלה יותר מכל הרווח, ולכן כל הרווח פטור.',
    'כ-10': 'המניה עלתה והדולר ירד. ירידת הדולר לא מקטינה את הרווח, ולכן הרווח החייב הוא כל הרווח בשקלים.',
    'כ-11': 'יש הפסד בשקלים והדולר עלה. מותר לקזז את כל ההפסד בשקלים.',
    'כ-12': 'יש הפסד, וחלק ממנו נובע מירידת הדולר. את החלק הזה אסור לקזז, ולכן ההפסד המותר קטן מההפסד בשקלים.',
    'כ-13': 'ההפסד בשקלים נובע רק מירידת הדולר, והמניה עצמה עלתה. זה מקרה שנוי במחלוקת, והכלי רושם 0. שווה לבדוק עם רואה חשבון.'
  };

  var LIMITS = [
    { id: 'pdf', title: 'קובצי PDF', why: 'PDF הוא דף מודפס, לא טבלה. בתוך הקובץ שמורים אותיות ומספרים במיקומים על הדף, בלי מידע איזה מספר שייך לאיזו עמודה. כשמחלצים מזה טבלה, מספר יכול לעבור לעמודה הלא נכונה בלי שום הודעת שגיאה. בחישוב מס, טעות שקטה מסוכנת יותר מעצירה.', todo: 'כל ברוקר מאפשר להוריד את אותו דוח כ-CSV או כ-Excel, ושם כל מספר כבר נמצא בעמודה שלו.', rel: function (c) { return c.files.some(function (f) { return f.error === 'pdf'; }); } },
    { id: 'xls', title: 'קובצי Excel ישנים (xls)', why: 'xls הוא פורמט בינארי מלפני 2007, שונה לגמרי מ-xlsx של היום. קריאה שלו דורשת ספרייה כבדה, והכלי נשאר קל ועובד בלי להעלות קבצים לשום שרת.', todo: 'לפתוח את הקובץ ב-Excel ולשמור בשם כ-xlsx או כ-CSV.', rel: function (c) { return c.files.some(function (f) { return f.error === 'xls'; }); } },
    { id: 'options-write', title: 'כתיבת אופציות, מימוש והקצאה', why: 'אופציות שקנית ומכרת, או שפקעו, מחושבות: המחיר כפול 100, והעמלה נכנסת פעם אחת לכל עסקה. אבל כשכותבים אופציה (מוכרים לפני שקונים), או כשאופציה ממומשת או מוקצית, הפרמיה עוברת לעלות של המניה או מתחלקת לפי כללים אחרים. בדוח של הברוקר זה מופיע כשתי עסקאות נפרדות, ואי אפשר לחבר ביניהן בוודאות.', todo: 'הכלי מסמן את השורות האלה ומוציא אותן מהחישוב. צריך לבדוק אותן עם רואה חשבון, כולל העלות של המניה שהתקבלה במימוש.', rel: function (c) { return c.txns.some(function (t) { return /unsupported-exercise|from-exercise/.test(t.note) || (t.note === 'unsupported-short' && t.mult > 1); }); } },
    { id: 'cfd', title: 'חוזים עתידיים, CFD ומינוף', why: 'בחוזה עתידי, ב-CFD ובפוזיציה ממונפת אין החזקה בנייר עצמו, ולחלקם יש כללי מס אחרים. חישוב לפי הכללים של מניות ייתן מספר שנראה סביר אבל שגוי.', todo: 'הכלי מסמן את השורות האלה ומוציא אותן מהחישוב. את התוצאה שלהן צריך לחשב בנפרד.', rel: function (c) { return c.txns.some(function (t) { return t.note === 'unsupported-asset'; }); } },
    { id: 'divs', title: 'דיבידנדים שלא מופיעים בקובץ', why: 'הכלי יכול לחשב רק דיבידנדים שמופיעים בקבצים. יש ברוקרים שמוציאים את הדיבידנדים בדוח נפרד מהעסקאות, ואז הם פשוט חסרים, והכלי לא יכול לדעת כמה קיבלת. הוא מתריע כשבחשבון אין אף דיבידנד בשנה, אבל הוחזקו בו מניות 30 יום או יותר. זו התראה בלבד: הכלי לא יודע אילו מהמניות חילקו דיבידנד.', todo: 'להוריד מהברוקר את דוח הדיבידנדים או את דוח התנועות בחשבון ולהעלות אותו, או להוסיף את הדיבידנדים ידנית בשלב 2.', rel: function (c) { return c.gaps; } },
    { id: 'fifo', title: 'FIFO בכמה חשבונות', why: 'הכלל הוא שמניות זהות נחשבות כנמכרות לפי סדר הקנייה (FIFO). החוזר של רשות המסים לא אומר במפורש מה קורה כשאותה מניה מוחזקת בכמה חשבונות. ברירת המחדל בכלי היא FIFO נפרד לכל חשבון, כמו שכל ברוקר מחשב אצלו, ואפשר לעבור ל-FIFO משותף.', todo: 'לבחור שיטה אחת, להחיל אותה בעקביות בכל השנים, ולציין לרואה החשבון באיזו שיטה השתמשת.', rel: function (c) { return c.multi; } },
    { id: 'short', title: 'מכירה בחסר', why: 'במכירה בחסר מוכרים לפני שקונים, והעלות נקבעת רק בקנייה שבאה אחר כך. זה הפוך מהסדר שעליו בנוי ה-FIFO, קנייה ואז מכירה, ולכן ההתאמה תצא שגויה.', todo: 'הכלי מוציא את השורות האלה מהחישוב. צריך לחשב אותן בנפרד.', rel: function (c) { return c.txns.some(function (t) { return t.note === 'unsupported-short'; }); } },
    { id: 'corporate', title: 'פיצולים, מיזוגים וספין-אוף', why: 'פיצול משנה את הכמות והמחיר בלי שום עסקה, ומיזוג או ספין-אוף מחלקים את העלות המקורית לפי יחס שהחברה מפרסמת. הנתונים האלה לא מופיעים בכל דוח באותה צורה, ובלעדיהם התאמת הקניות למכירות יוצאת שגויה.', todo: 'לבדוק בשלב 2 שהכמויות נכונות, ולתקן עם עסקה ידנית או להוציא שורות מהחישוב.', rel: function (c) { return c.files.some(function (f) { return (f.warnings || []).indexOf('corporate-actions') >= 0; }); } },
    { id: 'currency', title: 'ניירות במטבע שאינו דולר', why: 'כל עסקה מתורגמת לשקלים לפי השער היציג של אותו יום, והכלי מחזיק כרגע טבלת שערים רק לדולר. לנייר באירו צריך את שער האירו של כל יום, ושער הדולר היה נותן תוצאה שגויה.', todo: 'לחשב את הניירות האלה בנפרד. אפשר להוסיף מטבעים לכלי בגרסה הבאה.', rel: function (c) { return c.txns.some(function (t) { return t.note === 'unsupported-currency'; }); } },
    { id: 'surtax', title: 'מס יסף', why: 'מס יסף נקבע לפי כל ההכנסה החייבת שלך בשנה: משכורת, שכר דירה, רווחי הון ועוד. הכלי רואה רק את הקבצים מהברוקר, ולכן כל חישוב שלו היה חלקי ומטעה.', todo: 'אם ההכנסה השנתית שלך קרובה ל-721,560 ₪, לסמן את זה בסיכום ולבדוק עם רואה חשבון.', rel: function (c) { return S.surtax; } },
    { id: 'disputed', title: 'מקרה שנוי במחלוקת (כלל כ-13)', why: 'כשההפסד בשקלים נובע רק מירידת הדולר והמניה עצמה עלתה, בתי משפט מחוזיים ראו ברכיב המניה רווח חייב, ויש מומחים שחולקים עליהם. אין הכרעה אחת שאפשר ליישם, אז הכלי לא בוחר צד: הוא רושם 0 ומסמן.', todo: 'להראות את השורות המסומנות לרואה חשבון.', rel: function (c) { return c.res.realizations.some(function (r) { return r.calc && r.calc.ambiguous; }); } },
    { id: 'etoro-fees', title: 'עמלות ומרווח ב-eToro', why: 'בדוח הפוזיציות הסגורות של eToro העמלות לא רשומות כעמלה נפרדת לכל עסקה. הן מגולמות במרווח או בעמודה מצטברת, והכלי לא מנחש איך לחלק אותן, אז הוא לא מנכה אותן מהרווח.', todo: 'אם העמלות משמעותיות, להוסיף אותן בעסקה ידנית או לבדוק עם רואה חשבון.', rel: function (c) { return c.files.some(function (f) { return (f.warnings || []).indexOf('etoro-fees') >= 0; }); } },
    { id: 'rates', title: 'שערים מחוץ לטווח הטבלה', why: 'הכלי כולל את השערים היציגים של בנק ישראל מ-' + dTxt(RATES.first) + ' עד ' + dTxt(RATES.last) + '. לתאריך מחוץ לטווח אין שער, והכלי לא מנחש שער, כי כל אגורה בשער משנה את הרווח.', todo: 'להזין את השער בשלב 2. הוא מופיע באתר בנק ישראל.', rel: function (c) { return c.res.missingRates.length > 0; } },
    { id: 'credit', title: 'עודף מס שנוכה בחו"ל', why: 'אם בחו"ל נוכה יותר מס מאשר בישראל, ההפרש לא מוחזר בחישוב. האם ואיך אפשר להעביר אותו לשנים הבאות תלוי באמנת המס עם אותה מדינה ובסוג ההכנסה, ואלה לא מופיעים בקבצים.', todo: 'אם יש עודף, הכלי מציין את הסכום בסיכום. כדאי לשאול רואה חשבון.', rel: function () { return false; } },
    { id: 'person', title: 'בעל מניות מהותי, או מסחר שנחשב עסק', why: 'מי שמחזיק 10% או יותר מחברה משלם 30% ולא 25%. מי שהמסחר שלו נחשב עסק משלם מס שולי, לפי כללים אחרים לגמרי. אלה עובדות עליך, לא על העסקאות, ואין להן זכר בקבצים.', todo: 'אם אחד מהם נכון לגביך, החישוב כאן לא מתאים לך. צריך רואה חשבון.', rel: function () { return false; } },
    { id: 'filing', title: 'הגשת הדוח עצמה', why: 'הגשה לרשות המסים דורשת הזדהות אישית שלך באתר שלה. כלי חיצוני לא צריך ולא אמור להחזיק את פרטי ההזדהות שלך, ולכן ההגשה נשארת אצלך.', todo: 'למלא את הנתונים מהסיכום בנספח 1322 של הדוח השנתי.', rel: function () { return false; } }
  ];

  var S = load() || fresh();
  var view = { sel: -1, open: {}, filter: 'all', q: '', showAll: false, toast: '', mapFor: null, confirmReset: false, limits: false, limitFocus: null };

  function fresh() { return { v: 1, broker: 'ibkr', files: [], txns: [], manualRates: {}, year: null, carryIn: 0, checks: {}, surtax: false, nextManual: 1, fifo: 'account' }; }
  function load() {
    try { var s = localStorage.getItem(KEY); if (!s) return null; var o = JSON.parse(s); return o && o.v === 1 ? migrate(o) : null; } catch (e) { return null; }
  }
  /* שמירה מגרסה קודמת: מכפיל אופציות, חשבונות, ועמודות חדשות בקבצים כלליים */
  function migrate(o) {
    o.fifo = o.fifo || 'account';
    (o.files || []).forEach(function (f) {
      if (f.format === 'generic' && f.rows && f.mapping && f.mapping.acct === undefined && f.header) {
        var g = C.guessMapping(f.header), m = {};
        Object.keys(g).forEach(function (k) { m[k] = f.mapping[k] !== undefined ? f.mapping[k] : g[k]; });
        var off = {};
        o.txns.forEach(function (t) { if (t.src === f.name && t.excluded) off[t.id] = true; });
        var res = C.parseGeneric(f.rows, f.name, m, f.dateFmt);
        res.txns.forEach(function (t) { if (off[t.id] && t.note !== 'option') t.excluded = true; });
        o.txns = o.txns.filter(function (t) { return t.src !== f.name; }).concat(res.txns);
        f.mapping = m; f.count = res.txns.length; f.warnings = res.warnings.filter(function (w) { return w !== 'needs-mapping'; });
      }
      if (!f.acct) f.acct = defaultAcct(f.format, f.name, f.account);
    });
    o.txns.forEach(function (t) {
      if (t.mult === undefined) t.mult = 1;
      if (C.isOptionSymbol(t.symbol) && t.mult === 1 && (t.kind === 'BUY' || t.kind === 'SELL')) {
        t.mult = 100;
        if (t.note === 'unsupported-asset') t.excluded = false;
        t.note = 'option';
      }
    });
    C.markDuplicates(o.txns, dupIdFn(o.files));
    return o;
  }
  function defaultAcct(format, name, account) {
    if (account) return 'Interactive Brokers ' + String(account).replace(/^.*(.{4})$/, '…$1');
    var m = { ibkr: 'Interactive Brokers', schwab: 'Charles Schwab' }[format];
    if (m) return m;
    if (/etoro/.test(format || '')) return 'eToro';
    return String(name || 'חשבון').replace(/\.[^.]+$/, '');
  }
  /* מזהה חשבון ודאי לזיהוי כפילויות: עמודת חשבון בשורה, או מספר החשבון מדוח IBKR */
  function dupIdFn(files) {
    var m = {};
    (files || []).forEach(function (f) { if (f.account) m[f.name] = f.account; });
    return function (t) { return t.acct || m[t.src] || ''; };
  }
  function markDups() { C.markDuplicates(S.txns, dupIdFn(S.files)); }
  function save() {
    if (S.demo) return;
    try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) { /* האחסון לא זמין, ממשיכים בזיכרון */ }
  }

  /* ---------- עזרים ---------- */
  function esc(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function n2(x) { return Math.abs(x).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function ils(x, signed) { if (x === null || x === undefined || isNaN(x)) return '—'; var r = Math.round(x * 100) / 100; var s = r < 0 ? '−' : (signed && r > 0 ? '+' : ''); return '<bdi class="num">' + s + n2(r) + '</bdi>'; }
  function usd(x) { if (isNaN(x)) return '—'; var r = Math.round(x * 100) / 100; return '<bdi class="num">' + (r < 0 ? '−' : '') + '$' + n2(r) + '</bdi>'; }
  function qtyf(x) { return '<bdi class="num">' + (Math.round(x * 10000) / 10000).toLocaleString('en-US', { maximumFractionDigits: 4 }) + '</bdi>'; }
  function d(x) { if (!x) return '—'; var p = x.split('-'); return '<bdi class="num">' + p[2] + '.' + p[1] + '.' + p[0] + '</bdi>'; }
  function rateTxt(r) { if (!r) return '<span class="err">חסר שער</span>'; return '<bdi class="num">' + r.rate.toFixed(3) + '</bdi>'; }
  function rateSrc(r) {
    if (!r) return 'אין שער לתאריך הזה בטבלה (' + d(RATES.first) + '–' + d(RATES.last) + '). אפשר להזין אותו בשלב 2.';
    if (r.src === 'manual') return 'שער שהזנת ידנית.';
    if (r.src === 'boi-prev') return 'לא פורסם שער ביום הזה, אז נלקח השער של ' + d(r.on) + ' (כלל כ-2).';
    return 'השער היציג של בנק ישראל ביום העסקה.';
  }
  function toast(msg) { view.toast = msg; render(); setTimeout(function () { if (view.toast === msg) { view.toast = ''; render(); } }, 3500); }
  function route() { return (location.hash || '#').slice(1).split('?')[0]; }
  function go(r) { if (location.hash === '#' + r) render(); else location.hash = r; }
  function active() { return S.txns.filter(function (t) { return !t.excluded && !t.dup; }); }
  function acctFn() {
    var m = {};
    S.files.forEach(function (f) { m[f.name] = f.acct || f.name; });
    return function (t) { return t.acct || (t.manual ? 'ידני' : (m[t.src] || t.src)); };
  }
  function accounts() { var f = acctFn(), seen = {}, out = []; S.txns.forEach(function (t) { if (t.dup) return; var a = f(t); if (!seen[a]) { seen[a] = 1; out.push(a); } }); return out; }
  function result() { return C.compute(S.txns, RATES, S.manualRates, { fifo: S.fifo || 'account', acctOf: acctFn() }); }
  function divGaps(res, y) { return C.dividendGaps(res, S.txns, y, acctFn()); }
  function gapNote(res, y) {
    var g = divGaps(res, y);
    return g.map(function (x) {
      var list = x.symbols.slice(0, 4).map(function (s) { return '<bdi class="mono">' + esc(s) + '</bdi>'; }).join(', ') + (x.symbols.length > 4 ? ' ועוד ' + (x.symbols.length - 4) : '');
      return '<div class="note"><strong>אין דיבידנדים בחשבון <bdi>' + esc(x.acct) + '</bdi> ב-' + esc(y) + '.</strong> החזקת בו לאורך זמן את ' + list + '. אם הם חילקו דיבידנד, הוא חסר בחישוב. אצל חלק מהברוקרים הדיבידנדים יוצאים בדוח נפרד מהעסקאות.' + why('divs') + '</div>';
    }).join('');
  }
  function fifoSel() {
    var n = accounts().length;
    if (n < 2) return '';
    var on = S.fifo || 'account';
    var opt = function (v, t, sub) { return '<label class="check" style="align-items:flex-start;padding:8px"><input type="radio" name="fifo" value="' + v + '" data-act="fifo"' + (on === v ? ' checked' : '') + ' style="margin-top:4px"><span><span style="font-weight:600">' + t + '</span><br><span class="small muted">' + sub + '</span></span></label>'; };
    return '<fieldset class="fifo"><legend>התאמת קניות למכירות (FIFO) ב-' + n + ' חשבונות</legend>' +
      opt('account', 'נפרד לכל חשבון', 'מכירה בחשבון מותאמת רק לקניות באותו חשבון. כך כל ברוקר מחשב אצלו.') +
      opt('all', 'משותף לכל החשבונות', 'מכירה מותאמת לקנייה הוותיקה ביותר של אותו נייר, בכל חשבון.') +
      '<p class="small muted" style="margin:8px 0 0">כדאי לבחור שיטה אחת ולהחיל אותה בעקביות בכל השנים (כלל כ-7א).' + why('fifo') + '</p></fieldset>';
  }
  function curYear(res) {
    var ys = C.years(res);
    if (S.year && ys.indexOf(S.year) >= 0) return S.year;
    var sells = {};
    res.realizations.forEach(function (r) { var y = r.sellDate.slice(0, 4); sells[y] = (sells[y] || 0) + 1; });
    var best = Object.keys(sells).sort().pop();
    return best || ys[ys.length - 1] || String(new Date().getFullYear() - 1);
  }

  /* ---------- קבצים ---------- */
  function decode(buf) {
    var t = new TextDecoder('utf-8').decode(buf);
    var bad = (t.match(/\uFFFD/g) || []).length;
    if (bad > 3) { try { t = new TextDecoder('windows-1255').decode(buf); } catch (e) { } }
    return t;
  }
  function addFiles(list) {
    var arr = Array.prototype.slice.call(list);
    if (!arr.length) return;
    var pending = arr.length;
    arr.forEach(function (f) {
      var name = f.name;
      if (S.files.some(function (x) { return x.name === name; })) name = f.name.replace(/(\.[^.]*)?$/, ' (' + (S.files.length + 1) + ')$1');
      var low = f.name.toLowerCase();
      var finish = function () { if (--pending === 0) done(); };
      var fail = function (code) { S.files = S.files.filter(function (x) { return x.name !== name; }); S.files.push({ name: name, size: f.size, status: 'error', error: code }); };
      if (/\.pdf$/.test(low)) { fail('pdf'); return finish(); }
      if (/\.xls$/.test(low)) { fail('xls'); return finish(); }
      if (/\.(zip|numbers|docx?)$/.test(low)) { fail('type'); return finish(); }
      f.arrayBuffer().then(function (buf) {
        if (/\.xlsx$/.test(low)) {
          return C.readXlsx(buf).then(function (sheets) {
            var res = C.parseWorkbook(sheets, name);
            ingestRes(name, res, f.size, res.format === 'generic' ? { sheets: sheets } : null);
          }, function () { fail('xlsx-read'); });
        }
        var rows = C.parseCSV(decode(buf));
        ingestRes(name, C.parseRows(rows, name), f.size, { rows: rows });
      }).catch(function () { fail('read'); }).then(finish);
    });
    function done() { markDups(); save(); render(); toast(arr.length === 1 ? 'הקובץ נקרא.' : arr.length + ' קבצים נקראו.'); }
  }
  function ingestCSV(name, text) { var rows = C.parseCSV(text); ingestRes(name, C.parseRows(rows, name), text.length, { rows: rows }); }
  function ingestRes(name, res, size, raw) {
    S.txns = S.txns.filter(function (t) { return t.src !== name; });
    S.files = S.files.filter(function (x) { return x.name !== name; });
    if (!res) { S.files.push({ name: name, size: size, status: 'error', error: 'parse' }); return; }
    var needs = res.warnings.indexOf('needs-mapping') >= 0 || (res.format === 'generic' && !res.txns.length);
    var rec = { name: name, size: size, format: res.format, count: res.txns.length, skipped: res.skipped, warnings: res.warnings, status: needs ? 'mapping' : (res.txns.length ? 'ok' : 'error'), error: res.txns.length ? '' : 'empty', account: res.account || '' };
    rec.acct = defaultAcct(res.format, name, res.account);
    if (res.format === 'generic' && raw) {
      rec.header = res.header; rec.mapping = res.mapping; rec.dateFmt = res.dateFmt;
      if (raw.sheets) { rec.sheets = raw.sheets; rec.sheet = res.sheet || 0; }
      else if (raw.rows && raw.rows.length < 20000) rec.rows = raw.rows;
    }
    S.files.push(rec);
    if (!needs) S.txns = S.txns.concat(res.txns);
    if (needs) view.mapFor = name;
  }
  function fileRows(f) { return f.sheets ? (f.sheets[f.sheet || 0] || f.sheets[0]).rows : f.rows; }
  function removeFile(name) {
    S.files = S.files.filter(function (x) { return x.name !== name; });
    S.txns = S.txns.filter(function (t) { return t.src !== name; });
    markDups(); save(); render(); toast('הקובץ הוסר.');
  }
  function applyMapping(name) {
    var f = S.files.find(function (x) { return x.name === name; });
    var rows = f && fileRows(f);
    if (!rows) { toast('אין עותק של הקובץ. העלה אותו שוב.'); return; }
    var m = {};
    ['date', 'symbol', 'side', 'qty', 'price', 'comm', 'amount', 'acct', 'asset', 'cur'].forEach(function (k) {
      var el = document.getElementById('map-' + k);
      m[k] = el ? parseInt(el.value, 10) : -1;
    });
    var fmt = document.getElementById('map-fmt').value;
    if (m.date < 0 || m.qty < 0 || m.price < 0) { toast('צריך לבחור לפחות תאריך, כמות ומחיר.'); return; }
    var res = C.parseGeneric(rows, name, m, fmt);
    S.txns = S.txns.filter(function (t) { return t.src !== name; }).concat(res.txns);
    f.mapping = m; f.dateFmt = fmt; f.count = res.txns.length; f.skipped = res.skipped;
    f.status = res.txns.length ? 'ok' : 'mapping';
    f.warnings = []; f.error = res.txns.length ? '' : 'empty';
    if (res.txns.length) view.mapFor = null;
    markDups(); save(); render();
    toast(res.txns.length ? 'נקראו ' + res.txns.length + ' שורות.' : 'לא נמצאו שורות. בדוק את ההתאמה.');
  }
  function pickSheet(name, idx) {
    var f = S.files.find(function (x) { return x.name === name; });
    if (!f || !f.sheets) return;
    f.sheet = idx; var rows = fileRows(f);
    f.header = rows[0] || []; f.mapping = C.guessMapping(f.header);
    render();
  }

  /* ---------- הדגמה ---------- */
  function startDemo(to) {
    S = fresh(); S.demo = true; view.sel = -1; view.open = {}; view.mapFor = null;
    ingestCSV('דוגמה-IBKR.csv', window.DOCH_SAMPLE);
    markDups(); go(to || 'numbers');
    toast('מצב הדגמה: נתונים לדוגמה, ושום דבר לא נשמר.');
  }
  function exitDemo(to) { S = load() || fresh(); view.sel = -1; view.open = {}; go(to || ''); }

  /* ---------- ייצוא ---------- */
  var DL = null;
  var FRAMED = (function () { try { return window.self !== window.top; } catch (e) { return true; } })();
  try { if (window.claude && typeof window.claude.use === 'function') window.claude.use('downloads').then(function (x) { DL = x; }).catch(function () { }); } catch (e) { }
  function showCopy(title, content) { view.modal = { title: title, text: content }; render(); }
  function download(name, mime, content) {
    if (DL) {
      DL.save({ filename: name, data: content }).then(function (r) { if (r && r.status === 'saved') toast('הקובץ נשמר: ' + name); })
        .catch(function (err) {
          var code = err && err.code;
          if (code === 'declined') toast('ההורדה בוטלה.');
          else if (code === 'rate_limited') toast('יש כבר חלון שמירה פתוח. נסה שוב בעוד רגע.');
          else showCopy('אי אפשר לשמור קובץ כאן. אפשר להעתיק את התוכן ולהדביק בקובץ:', content);
        });
      return;
    }
    if (FRAMED) { showCopy('בתצוגה הזו אי אפשר להוריד קבצים. אפשר להעתיק את התוכן ולהדביק בקובץ:', content); return; }
    try {
      var blob = new Blob([content], { type: mime });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url; a.download = name; document.body.appendChild(a); a.click();
      setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1000);
      toast('הקובץ ירד: ' + name);
    } catch (e) { showCopy('אי אפשר להוריד כאן. אפשר להעתיק את התוכן:', content); }
  }
  function printPage() {
    if (!FRAMED) { try { window.print(); return; } catch (e) { } }
    var area = document.getElementById('print-area');
    if (!area) return;
    var css = Array.prototype.map.call(document.querySelectorAll('style'), function (x) { return x.textContent; }).join('\n');
    var y = (document.querySelector('select[data-act="year"]') || {}).value || '';
    var html = '<!DOCTYPE html><html lang="he" dir="rtl"><head><meta charset="utf-8"><title>דוח פתוח: סיכום ' + esc(y) + '</title><style>' + css + ' body{background:#fff;padding:32px}</style></head><body><div class="wrap" style="max-width:720px"><h1 class="t">סיכום רווחי הון, שנת מס ' + esc(y) + '</h1><p class="lead">הופק בכלי דוח פתוח. זו הערכה, לא ייעוץ מס.</p><div style="margin-top:32px">' + area.outerHTML + '</div></div><script>window.onload=function(){window.print()}<\/script></body></html>';
    download('דוח-פתוח-סיכום-' + y + '.html', 'text/html', html);
  }
  function csvCell(v) { var s = String(v === null || v === undefined ? '' : v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
  function exportCSV() {
    var res = result(), y = curYear(res);
    var rows = [['חשבון', 'נייר', 'כמות', 'מכפיל', 'תאריך קנייה', 'תאריך מכירה', 'עלות $', 'תמורה $', 'שער קנייה', 'שער מתאריך', 'שער מכירה', 'שער מתאריך', 'עלות ₪', 'תמורה ₪', 'רווח נומינלי ₪', 'סכום אינפלציוני ₪', 'רווח חייב ₪', 'הפסד מותר ₪', 'כלל']];
    res.realizations.filter(function (r) { return r.sellDate.slice(0, 4) === y; }).forEach(function (r) {
      var c = r.calc || {};
      var f = function (x) { return x === undefined ? '' : (Math.round(x * 100) / 100).toFixed(2); };
      rows.push([r.sellAcct + (r.cross ? ' (קנייה: ' + r.buyAcct + ')' : ''), r.symbol, r.qty, r.mult || 1, r.buyDate, r.sellDate, f(r.costUSD), f(r.proceedsUSD), r.buyRate ? r.buyRate.rate : '', r.buyRate ? r.buyRate.on : '', r.sellRate ? r.sellRate.rate : '', r.sellRate ? r.sellRate.on : '', f(c.cost), f(c.proceeds), f(c.nominal), f(c.inflation), f(c.taxable), f(c.loss), c.rule || 'חסר שער']);
    });
    download('דוח-פתוח-' + y + '.csv', 'text/csv;charset=utf-8', '﻿' + rows.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n'));
  }
  function exportSession() {
    var copy = JSON.parse(JSON.stringify(S));
    copy.files.forEach(function (f) { delete f.text; });
    download('דוח-פתוח-עבודה.json', 'application/json', JSON.stringify(copy));
  }
  function importSession(file) {
    file.text().then(function (t) {
      var o = JSON.parse(t);
      if (!o || o.v !== 1 || !Array.isArray(o.txns) || !Array.isArray(o.files)) throw new Error('bad');
      var base = fresh();
      Object.keys(base).forEach(function (k) { if (o[k] === undefined) o[k] = base[k]; });
      delete o.demo;
      S = migrate(o); save(); go('review'); toast('העבודה נטענה.');
    }).catch(function () { toast('הקובץ הזה הוא לא קובץ עבודה של דוח פתוח.'); });
  }

  /* ---------- חלקי מסך ---------- */
  var STEP_OF = { broker: 1, upload: 1, review: 2, numbers: 3, summary: 4 };
  function header(r) {
    var cur = STEP_OF[r] || 0, has = active().length > 0;
    var steps = [['upload', '1. הברוקר והקבצים'], ['review', '2. טבלה אחת'], ['numbers', '3. המספרים'], ['summary', '4. סיכום']];
    var items = steps.map(function (s, i) {
      var n = i + 1, cls = n === cur ? 'cur' : (n < cur ? 'done' : '');
      var can = n === 1 || has;
      var aria = n === cur ? ' aria-current="step"' : '';
      return '<li>' + (can ? '<a class="' + cls + '" href="#' + s[0] + '"' + aria + '>' + s[1] + '</a>' : '<span class="' + cls + '">' + s[1] + '</span>') + '</li>';
    }).join('');
    var lc = limitCtx(), relN = LIMITS.filter(function (l) { return l.rel(lc); }).length;
    var tab = '<button class="limtab' + (relN ? ' hot' : '') + '" data-act="limits" aria-haspopup="dialog">מה הכלי לא מחשב' + (relN ? ' <span class="cnt">' + relN + ' נוגעים לקבצים שלך</span>' : '') + '</button>';
    var demo = S.demo ? '<div class="demobar" role="status"><span><strong>מצב הדגמה.</strong> אלה נתונים לדוגמה, ושום דבר לא נשמר. העבודה שלך, אם יש, לא נפגעת.</span><span style="display:flex;gap:12px;flex-wrap:wrap"><button class="btn2" data-act="demo-mine">להתחיל עם הקבצים שלי</button><button class="lnk" data-act="demo-exit">יציאה מההדגמה</button></span></div>' : '';
    return demo + '<header class="top"><span style="display:flex;align-items:baseline;gap:12px;flex-wrap:wrap"><a class="brand" href="#">דוח פתוח</a>' + (cur ? '' : '<span class="small muted">הכוונה לדוח רווחי הון מברוקר זר</span>') + '</span>' + (cur ? '<ol class="steps" aria-label="שלבים">' + items + '</ol>' : '') + '<span style="display:flex;align-items:center;gap:16px;flex-wrap:wrap">' + tab + (cur ? '<a class="lnk" href="#">' + (S.demo ? 'לדף הפתיחה' : 'שמירה ויציאה') + '</a>' : (route() === '' ? '<nav aria-label="בדף הזה" style="display:flex;gap:16px;flex-wrap:wrap"><button class="lnk" data-act="scroll" data-to="steps">איך זה עובד</button><button class="lnk" data-act="scroll" data-to="story">למה בניתי את זה</button></nav>' : '<a class="lnk" href="#">לדף הפתיחה</a>')) + '</span></header>';
  }

  function limitCtx() {
    var res = null; try { res = result(); } catch (e) { res = { realizations: [], missingRates: [], holdings: [], issues: [] }; }
    var gaps = false; try { gaps = divGaps(res, curYear(res)).length > 0; } catch (e) { }
    return { files: S.files, txns: S.txns, res: res, gaps: gaps, multi: accounts().length > 1 };
  }
  function why(id) { return ' <button class="lnk" data-act="limits" data-id="' + id + '">למה?</button>'; }
  function viewLimits() {
    var lc = limitCtx();
    var items = LIMITS.slice().sort(function (a, b) { return (b.rel(lc) ? 1 : 0) - (a.rel(lc) ? 1 : 0); }).map(function (l) {
      var rel = l.rel(lc), open = rel || view.limitFocus === l.id;
      return '<details class="lim" id="lim-' + l.id + '"' + (open ? ' open' : '') + '><summary><span>' + esc(l.title) + '</span>' + (rel ? '<span class="tag w">נוגע לקבצים שלך</span>' : '') + '</summary><div class="limbody"><p><strong>למה:</strong> ' + esc(l.why) + '</p><p><strong>מה לעשות:</strong> ' + esc(l.todo) + '</p></div></details>';
    }).join('');
    return '<div class="drawer-bg" data-act="limits-close"></div><div class="drawer" role="dialog" aria-modal="true" aria-labelledby="lim-h" tabindex="-1" id="drawer"><div style="display:flex;justify-content:space-between;align-items:flex-start;gap:16px"><h2 id="lim-h" class="serif" style="font-size:28px;line-height:1.2">מה הכלי לא מחשב, ולמה</h2><button class="btn2" data-act="limits-close">סגירה</button></div>' +
      '<p class="small" style="color:var(--ink2);margin:12px 0 0">הכלי מחשב רק מה שאפשר לחשב בוודאות מתוך הקבצים ומהכללים הכתובים. כשחסר מידע או שאין כלל ברור, הוא עוצר ומסמן במקום לנחש. אלה המקרים, וליד כל אחד מה אפשר לעשות.</p>' +
      '<div style="margin-top:16px;border-top:1px solid var(--ink)">' + items + '</div><p class="small muted" style="margin-top:16px"><a href="#rules" data-act="limits-close">כל כללי החישוב</a></p></div>';
  }

  function viewHome() {
    var resume = S.txns.length > 0 && !S.demo;
    var steps = [['01', 'מעלים את הדוחות מהברוקר', 'קובץ CSV או Excel מ-Interactive Brokers, Schwab, eToro או כל ברוקר אחר.'], ['02', 'ממזגים הכל לטבלה אחת', 'עסקאות מכמה חשבונות ושנים, מסודרות לפי תאריך ובלי כפילויות.'], ['03', 'מבינים את המספרים', 'מה כל עמודה אומרת, ואיך רווח בדולרים הופך לרווח בשקלים.'], ['04', 'יוצאים עם סיכום להגשה', 'דף אחד עם הנתונים שצריך כדי למלא את הדוח, ומה כדאי לבדוק לפני ששולחים.']];
    return '<main class="home">' +
      '<section class="hero"><p class="eyebrow">לשנת המס 2025</p>' +
      '<h1 class="serif">הדוח על רווחי ההון שלך, <span class="mark">שורה אחרי שורה.</span></h1>' +
      '<p class="lead" style="font-size:20px">מעלים את הדוחות מהברוקר, מבינים מה כל שורה אומרת, ויוצאים עם סיכום מסודר למילוי הדוח. בלי לחפור באתרים.</p>' +
      '<div class="actions" style="justify-content:flex-start;margin-top:32px">' +
      (resume ? '<a class="btn" href="#review">להמשיך מאיפה שעצרת</a><button class="lnk" data-act="reset">' + (view.confirmReset ? 'בטוח? הלחיצה מוחקת את כל העבודה' : 'להתחיל מחדש') + '</button>'
        : '<a class="btn" href="#broker">להתחיל בשלב הראשון</a><button class="btn2" data-act="demo">לראות הדגמה עם נתונים לדוגמה</button>') +
      '</div><p class="small muted" style="margin:16px 0 0">הכלי מסביר ומכוון. ההגשה והאחריות עליה נשארות אצלך. הקבצים נקראים רק בדפדפן שלך ולא נשלחים לשום מקום.</p></section>' +
      '<section id="steps" class="hsteps"><h2 class="serif">ארבעה שלבים, בסדר שבו הדוח באמת נבנה</h2><ol>' +
      steps.map(function (x) { return '<li><span class="mono">' + x[0] + '</span><div><div class="st">' + x[1] + '</div><div class="muted">' + x[2] + '</div></div></li>'; }).join('') +
      '</ol></section>' +
      '<section id="story" class="hstory"><figure><blockquote class="serif">״בניתי את זה אחרי שנתקעתי מול הדוח של עצמי. רציתי להבין מה אני מגיש, לא רק למלא שדות.״</blockquote><figcaption class="muted">שמעון, בונה הכלי</figcaption></figure></section>' +
      '<footer class="hfoot small muted">דוח פתוח הוא כלי לימוד חינמי, ולא תחליף לרואה חשבון. <button class="lnk" data-act="limits">מה הכלי לא מחשב, ולמה</button> <a class="lnk" href="#rules">כללי החישוב</a></footer>' +
      '</main>';
  }

  function viewBroker() {
    var rows = BROKERS.map(function (b) {
      var on = S.broker === b.id;
      return '<button class="opt" type="button" role="radio" aria-checked="' + on + '" data-act="broker" data-id="' + b.id + '"><span class="box" aria-hidden="true">' + (on ? '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>' : '') + '</span><span style="flex:1;font-weight:500"><bdi>' + esc(b.label) + '</bdi></span><span class="small muted">' + esc(b.note) + '</span></button>';
    }).join('');
    return '<main class="page" style="max-width:560px;margin:0 auto"><p class="eyebrow">שאלה 1 מתוך 2</p><h1 class="t">באיזה ברוקר אתה סוחר?</h1><p class="lead">לפי זה נראה לך איזה דוח להוריד ואיפה הוא נמצא. אפשר להעלות קבצים מכמה ברוקרים.</p><div class="opts" role="radiogroup" aria-label="ברוקר">' + rows + '</div><div class="actions"><a class="btn" href="#upload">המשך להעלאת הדוחות</a><a class="lnk" href="#">חזרה לדף הפתיחה</a></div></main>';
  }

  function fileRow(f) {
    var status;
    if (f.status === 'ok') {
      var fmt = { ibkr: 'Interactive Brokers', schwab: 'Charles Schwab', generic: 'קובץ כללי' }[f.format] || (/etoro/.test(f.format || '') ? 'eToro' : 'Excel');
      var dups = S.txns.filter(function (t) { return t.src === f.name && t.dup; }).length;
      status = '<span class="ok">נקרא בהצלחה: ' + f.count + ' שורות</span> <span class="muted">(' + esc(fmt) + ')</span>' + (dups ? ' <span class="tag w">' + dups + ' כפילויות מקובץ אחר, לא ייספרו</span>' : '');
      (f.warnings || []).forEach(function (w) {
        if (w === 'corporate-actions') status += '<div class="note">יש בקובץ פעולות תאגידיות (פיצול, מיזוג וכו\'). הכלי לא מטפל בהן, אז בדוק את הכמויות בשלב 2.' + why('corporate') + '</div>';
        if (w === 'unsupported-asset') status += '<div class="note">יש בקובץ חוזים עתידיים, CFD או נכסים ממונפים. הם סומנו כלא נכללים בחישוב.' + why('cfd') + '</div>';
        if (w === 'options') status += '<div class="note info">זוהו אופציות. הן מחושבות במכפיל 100: המחיר כפול 100, והעמלה נכנסת פעם אחת לכל עסקה. אופציה שפקעה נרשמת כמכירה במחיר 0.</div>';
        if (w === 'exercise') status += '<div class="note">יש מימוש או הקצאה של אופציות. השורות האלה לא מחושבות, ועלות המניה שהתקבלה עשויה להשתנות.' + why('options-write') + '</div>';
        if (w === 'short-options') status += '<div class="note">יש כתיבת אופציות (מכירה לפני קנייה). השורות האלה הוצאו מהחישוב.' + why('options-write') + '</div>';
        if (w === 'unsupported-currency') status += '<div class="note">יש בקובץ עסקאות במטבע שאינו דולר. הן סומנו כלא נכללות.' + why('currency') + '</div>';
        if (w === 'etoro-fees') status += '<div class="note">זוהה דוח פוזיציות סגורות של eToro. כל פוזיציה נרשמה כקנייה ומכירה. העמלות לא נוכו.' + why('etoro-fees') + '</div>';
      });
    } else if (f.status === 'mapping') {
      status = '<span class="err">צריך להתאים עמודות</span>';
    } else {
      var msg = { pdf: 'קובצי PDF לא נקראים. הורד מהברוקר את אותו דוח כ-CSV או כ-Excel.', xls: 'קובץ Excel בפורמט הישן (xls). שמור אותו ב-Excel כ-xlsx.', 'xlsx-read': 'לא הצלחתי לפתוח את קובץ ה-Excel. נסה לשמור אותו מחדש, או כ-CSV.', type: 'סוג הקובץ הזה לא נתמך. אפשר להעלות CSV או Excel (xlsx).', read: 'לא הצלחתי לקרוא את הקובץ.', parse: 'הקובץ לא נראה כמו טבלה.', empty: 'לא נמצאו בקובץ עסקאות.' }[f.error] || 'לא נמצאו בקובץ עסקאות.';
      status = '<span class="err">' + msg + '</span>' + (f.error === 'pdf' ? why('pdf') : f.error === 'xls' ? why('xls') : '');
    }
    var map = '';
    if ((f.status === 'mapping' || view.mapFor === f.name) && f.header) {
      var opts = function (k, sel) { return '<option value="-1">אין</option>' + f.header.map(function (h, i) { return '<option value="' + i + '"' + (i === sel ? ' selected' : '') + '>' + esc(h || ('עמודה ' + (i + 1))) + '</option>'; }).join(''); };
      var fields = [['date', 'תאריך'], ['symbol', 'נייר'], ['side', 'קנייה או מכירה'], ['qty', 'כמות'], ['price', 'מחיר'], ['comm', 'עמלה'], ['amount', 'סכום (לדיבידנד)'], ['acct', 'חשבון (אם יש)'], ['asset', 'סוג נייר (אם יש)'], ['cur', 'מטבע (אם יש)']];
      var sheetSel = f.sheets && f.sheets.length > 1 ? '<label class="f" style="margin-bottom:12px;max-width:280px">גיליון<select data-act="map-sheet" data-name="' + esc(f.name) + '">' + f.sheets.map(function (x, i) { return '<option value="' + i + '"' + (i === (f.sheet || 0) ? ' selected' : '') + '>' + esc(x.name) + ' (' + x.rows.length + ' שורות)</option>'; }).join('') + '</select></label>' : '';
      map = '<div class="sheet" style="margin-top:12px;padding:16px"><p style="margin:0 0 12px;font-weight:600">איזו עמודה היא מה?</p>' + sheetSel + '<div class="grid" style="padding:0">' +
        fields.map(function (x) { return '<label class="f">' + x[1] + '<select id="map-' + x[0] + '">' + opts(x[0], f.mapping ? f.mapping[x[0]] : -1) + '</select></label>'; }).join('') +
        '<label class="f">סדר התאריך<select id="map-fmt"><option value="dmy"' + (f.dateFmt === 'dmy' ? ' selected' : '') + '>יום/חודש/שנה</option><option value="mdy"' + (f.dateFmt === 'mdy' ? ' selected' : '') + '>חודש/יום/שנה</option></select></label></div>' +
        '<p class="small muted" style="margin:12px 0 0">אם אין עמודה של קנייה או מכירה, כמות חיובית תיחשב קנייה וכמות שלילית מכירה.</p>' +
        '<div style="display:flex;gap:16px;margin-top:12px"><button class="btn" data-act="apply-map" data-name="' + esc(f.name) + '">לקרוא לפי ההתאמה</button></div></div>';
    }
    if (f.status === 'ok') {
      var inFile = {}; S.txns.forEach(function (t) { if (t.src === f.name && t.acct) inFile[t.acct] = 1; });
      var names = Object.keys(inFile);
      status += names.length ? '<div class="small muted" style="margin-top:4px">' + (names.length === 1 ? 'חשבון' : 'חשבונות') + ' מתוך הקובץ: ' + names.map(function (n) { return '<bdi>' + esc(n) + '</bdi>'; }).join(', ') + '</div>'
        : '<label class="f acctf" style="margin-top:8px;max-width:320px">שם החשבון<input type="text" data-act="acct" data-name="' + esc(f.name) + '" value="' + esc(f.acct || '') + '"></label>';
    }
    var fix = f.format === 'generic' && f.status === 'ok' && (f.rows || f.sheets) && view.mapFor !== f.name ? '<button class="lnk" data-act="edit-map" data-name="' + esc(f.name) + '">תיקון התאמת עמודות</button>' : '';
    return '<li><div class="frow"><span style="flex:1 1 220px;min-width:0"><span class="mono small" style="display:block"><bdi>' + esc(f.name) + '</bdi></span><span class="small" style="display:block;margin-top:4px">' + status + '</span></span>' + fix + '<button class="lnk" data-act="rm-file" data-name="' + esc(f.name) + '">הסרה</button></div>' + map + '</li>';
  }

  function viewUpload() {
    var has = active().length > 0;
    var b = BROKERS.find(function (x) { return x.id === S.broker; }) || BROKERS[0];
    return '<main class="page"><div class="cols"><div class="colmain">' +
      '<p class="eyebrow">שאלה 2 מתוך 2</p><h1 class="t">העלה את דוחות הפעילות</h1>' +
      '<p class="lead">אפשר להעלות כמה קבצים, גם מכמה שנים וגם מכמה ברוקרים. אם קנית מניות לפני השנה שעליה אתה מדווח, העלה גם את הדוח של שנת הקנייה, אחרת אין לנו את העלות.</p>' +
      '<label class="drop" id="drop" for="file"><svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#1E5B63" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M12 17v-6"/><path d="M9.5 13.5L12 11l2.5 2.5"/></svg><span>גוררים לכאן קובצי CSV או Excel</span><span class="btn2" aria-hidden="true">בחירת קבצים מהמחשב</span><input class="sr" type="file" id="file" multiple accept=".csv,.txt,.xlsx,.xls,.pdf,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"></label>' +
      '<div style="margin-top:12px"><button class="lnk" data-act="demo">אין לך קובץ עכשיו? לראות הדגמה עם קובץ לדוגמה</button></div>' +
      (S.files.length ? '<ul class="files">' + S.files.map(fileRow).join('') + '</ul><p class="small muted" style="margin:8px 0 0">קבצים עם אותו שם חשבון נחשבים לחשבון אחד, כך ששנים שונות של אותו חשבון מתחברות.</p>' : '') +
      '<div class="actions"><a class="btn" href="#review"' + (has ? '' : ' aria-disabled="true" data-act="need-file"') + '>המשך לטבלה המאוחדת</a><a class="lnk" href="#broker">חזרה לבחירת הברוקר</a></div>' +
      '</div><aside class="colside sheet"><h2 style="font-size:16px;font-weight:600">איפה מוצאים את הדוח ב-<bdi>' + esc(b.label) + '</bdi></h2><ol class="small" style="margin:16px 0 0;padding-inline-start:20px;line-height:1.6;color:var(--ink2)">' + HOWTO[b.id].map(function (s) { return '<li style="margin-bottom:8px">' + s + '</li>'; }).join('') + '</ol><p class="small muted" style="margin:16px 0 0;padding-top:16px;border-top:1px solid var(--rule)">השמות באתרי הברוקרים משתנים מדי פעם. הקבצים נקראים רק בדפדפן שלך.</p></aside></div></main>';
  }

  function viewReview() {
    var res = result();
    var all = S.txns;
    var counts = { BUY: 0, SELL: 0, DIV: 0, WHT: 0 };
    active().forEach(function (t) { counts[t.kind]++; });
    var dups = all.filter(function (t) { return t.dup; }).length;
    var q = view.q.trim().toUpperCase();
    var rows = all.filter(function (t) { return (view.filter === 'all' || t.kind === view.filter) && (!q || t.symbol.toUpperCase().indexOf(q) >= 0); })
      .sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : a.order - b.order; });
    var shown = view.showAll ? rows : rows.slice(0, PREVIEW_ROWS);
    var issues = gapNote(res, curYear(res));
    if (res.issues.length) {
      issues += '<div class="note"><strong>חסרות קניות.</strong> נמכרו מניות שאין בקבצים את הקנייה שלהן, ולכן אין להן עלות (כלל כ-8). העלה את הדוח של שנת הקנייה, או הוסף את הקנייה ידנית למטה.<ul style="margin:8px 0 0;padding-inline-start:20px">' +
        res.issues.map(function (i) { return '<li><bdi class="mono">' + esc(i.symbol) + '</bdi>' + (accounts().length > 1 ? ' (<bdi>' + esc(i.acct) + '</bdi>)' : '') + ': חסרות ' + qtyf(i.qty) + ' יחידות למכירה מ-' + d(i.date) + ' <button class="lnk" data-act="prefill" data-sym="' + esc(i.symbol) + '" data-qty="' + i.qty + '" data-acct="' + esc(i.acct || '') + '">להוסיף קנייה</button></li>'; }).join('') + '</ul></div>';
    }
    if (res.missingRates.length) {
      issues += '<div class="note"><strong>חסרים שערי דולר.</strong> לתאריכים האלה אין שער בטבלה (כלל כ-3). אפשר למצוא אותם באתר בנק ישראל ולהזין כאן.' + why('rates') + '<div class="grid" style="padding:12px 0 0">' +
        res.missingRates.map(function (dt) { return '<label class="f">' + d(dt) + '<input type="number" class="num" step="0.001" min="1" max="10" inputmode="decimal" data-act="rate" data-date="' + dt + '" value="' + (S.manualRates[dt] || '') + '" placeholder="למשל 3.650"></label>'; }).join('') + '</div></div>';
    }
    var table = '<div class="tablebox' + (view.showAll && rows.length > PREVIEW_ROWS ? ' tall' : '') + '" id="txtable"><table class="t"><thead><tr><th>לכלול</th><th>תאריך</th><th>פעולה</th><th>נייר</th><th class="e">כמות</th><th class="e">מחיר</th><th class="e">עמלה</th><th class="e">סכום</th><th>מקור</th></tr></thead><tbody>' +
      shown.map(function (t) {
        var off = t.excluded || t.dup;
        var tags = (t.dup ? ' <span class="tag w">כפילות</span>' : '') + (t.manual ? ' <span class="tag p">ידני</span>' : '') + (t.mult > 1 ? ' <span class="tag p">אופציה ×' + t.mult + '</span>' : '') + (/unsupported/.test(t.note) ? ' <span class="tag w">לא נתמך</span>' : '');
        return '<tr class="' + (off ? 'off' : '') + '"><td><input type="checkbox" aria-label="לכלול את השורה" data-act="toggle" data-id="' + esc(t.id) + '"' + (t.excluded ? '' : ' checked') + (t.dup ? ' disabled' : '') + ' style="width:20px;height:20px;accent-color:var(--primary)"></td><td class="num">' + d(t.date) + '</td><td>' + KIND[t.kind] + tags + '</td><td class="mono"><bdi>' + esc(t.symbol) + '</bdi></td><td class="e num">' + (t.qty ? qtyf(t.qty) : '') + '</td><td class="e num">' + (t.price ? usd(t.price) : '') + '</td><td class="e num">' + (t.comm ? usd(t.comm) : '') + '</td><td class="e num">' + (t.amount ? usd(t.amount) : '') + '</td><td class="small muted">' + (t.manual ? '<button class="lnk" data-act="rm-manual" data-id="' + esc(t.id) + '">מחיקה</button>' : '<bdi>' + esc(t.src) + '</bdi>') + '</td></tr>';
      }).join('') + '</tbody></table></div>' + (rows.length > PREVIEW_ROWS ? '<div class="morebar"><span class="small muted">' + (view.showAll ? 'מוצגות כל ' + rows.length + ' השורות' : 'מוצגות ' + PREVIEW_ROWS + ' מתוך ' + rows.length + ' שורות') + '</span><button class="btn2" data-act="more" aria-controls="txtable" aria-expanded="' + view.showAll + '">' + (view.showAll ? 'להציג רק ' + PREVIEW_ROWS + ' שורות' : 'להציג את כל ' + rows.length + ' השורות') + '</button></div>' : '');
    var filters = '<div style="display:flex;flex-wrap:wrap;gap:12px;align-items:flex-end;margin:24px 0 12px"><label class="f">סוג<select data-act="filter">' + [['all', 'הכל'], ['BUY', 'קניות'], ['SELL', 'מכירות'], ['DIV', 'דיבידנדים'], ['WHT', 'מס שנוכה']].map(function (o) { return '<option value="' + o[0] + '"' + (view.filter === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label><label class="f">חיפוש נייר<input type="text" id="q" data-act="q" value="' + esc(view.q) + '" placeholder="למשל AAPL" dir="ltr" style="width:160px"></label><span class="small muted" style="padding-bottom:12px">' + rows.length + ' שורות</span></div>';
    var add = '<details class="add" id="add"' + (view.prefill ? ' open' : '') + '><summary>הוספת עסקה ידנית</summary><div class="grid">' +
      '<label class="f">פעולה<select id="m-kind">' + Object.keys(KIND).map(function (k) { return '<option value="' + k + '"' + (k === 'BUY' ? ' selected' : '') + '>' + KIND[k] + '</option>'; }).join('') + '</select></label>' +
      '<label class="f">תאריך<input type="date" id="m-date" dir="ltr"></label>' +
      '<label class="f">נייר<input type="text" id="m-sym" dir="ltr" value="' + esc(view.prefill ? view.prefill.sym : '') + '"></label>' +
      '<label class="f">כמות<input type="number" class="num" id="m-qty" step="any" min="0" value="' + (view.prefill ? view.prefill.qty : '') + '"></label>' +
      '<label class="f">מחיר למניה $<input type="number" class="num" id="m-price" step="any" min="0"></label>' +
      '<label class="f">עמלה $<input type="number" class="num" id="m-comm" step="any" min="0" value="0"></label>' +
      '<label class="f">סכום $ (לדיבידנד ומס)<input type="number" class="num" id="m-amt" step="any" min="0"></label>' +
      '<label class="f">חשבון<select id="m-acct">' + ['ידני'].concat(accounts().filter(function (a) { return a !== 'ידני'; })).map(function (a) { return '<option' + (view.prefill && view.prefill.acct === a ? ' selected' : '') + '>' + esc(a) + '</option>'; }).join('') + '</select></label>' +
      '<label class="check" style="border:0;align-self:end"><input type="checkbox" id="m-opt">אופציה (מכפיל 100)</label>' +
      '</div><div style="padding:0 16px 16px"><button class="btn" data-act="add-manual">הוספה לטבלה</button></div></details>';
    return '<main class="page"><h1 class="t">טבלה אחת, מכל הקבצים</h1><p class="lead">' + S.files.filter(function (f) { return f.status === 'ok'; }).length + ' קבצים, ' + counts.BUY + ' קניות, ' + counts.SELL + ' מכירות, ' + counts.DIV + ' דיבידנדים.' + (dups ? ' ' + dups + ' שורות כפולות מקבצים חופפים סומנו ולא ייספרו.' : '') + ' אפשר להוציא שורה מהחישוב או להוסיף עסקה שחסרה.</p>' +
      fifoSel() + issues + filters + table + add +
      '<div class="actions"><a class="btn" href="#numbers">המשך למספרים</a><a class="lnk" href="#upload">חזרה לקבצים</a></div></main>';
  }

  function yearSelect(res, y) {
    var ys = C.years(res);
    if (ys.indexOf(y) < 0) ys.push(y);
    return '<label class="f" style="flex-direction:row;align-items:center;gap:8px">שנת המס<select data-act="year">' + ys.sort().map(function (x) { return '<option' + (x === y ? ' selected' : '') + '>' + x + '</option>'; }).join('') + '</select></label>';
  }

  function groupsOf(reals) {
    var map = {}, list = [];
    reals.forEach(function (r, i) {
      var g = map[r.symbol];
      if (!g) { g = map[r.symbol] = { sym: r.symbol, items: [], qty: 0, cost: 0, proceeds: 0, val: 0, amb: 0, missing: 0 }; list.push(g); }
      g.items.push(i); g.qty += r.qty;
      if (r.calc) { g.cost += r.calc.cost; g.proceeds += r.calc.proceeds; g.val += r.calc.loss ? r.calc.loss : r.calc.taxable; if (r.calc.ambiguous) g.amb++; } else g.missing++;
    });
    list.sort(function (x, y) { return Math.abs(y.val) - Math.abs(x.val); });
    return list;
  }

  function viewNumbers() {
    var res = result(), y = curYear(res);
    var reals = res.realizations.filter(function (r) { return r.sellDate.slice(0, 4) === y; });
    if (view.sel >= reals.length) view.sel = -1;
    view.open = view.open || {};
    var sum = C.summarize(res, y, S.carryIn);
    var groups = groupsOf(reals);
    var kpi = function (label, val, cls, note) { return '<div class="kpi"><span class="small muted">' + label + '</span><span class="num big' + (cls ? ' ' + cls : '') + '">' + val + '</span>' + (note ? '<span class="small muted">' + note + '</span>' : '') + '</div>'; };
    var ny = String(parseInt(y, 10) + 1);
    var strip = reals.length ? '<div class="kpis kpis2">' +
      kpi('נטו לשנת ' + esc(y), ils(sum.net, true) + ' ₪', sum.net < 0 ? 'neg' : '', sum.net < 0 ? 'הפסד הון נטו, אחרי קיזוז הרווחים' : 'רווח הון נטו, לפני קיזוז הפסדים קודמים') +
      (sum.carryOut > 0.005 ? kpi('הפסד שעובר ל-' + ny, ils(sum.carryOut) + ' ₪', '', sum.lossVsDiv ? 'אחרי קיזוז ' + ils(sum.lossVsDiv) + ' ₪ מול דיבידנדים' : 'מקוזז מול רווחי הון בשנים הבאות')
        : kpi('מס משוער', ils(sum.totalDue) + ' ₪', '', 'פירוט בשלב 4')) +
      '</div><div class="kpisub small muted"><span>רווחים חייבים ' + ils(sum.gains) + ' ₪</span><span>הפסדים מותרים ' + ils(sum.losses) + ' ₪</span><span>' + reals.length + ' מימושים ב-' + groups.length + ' ניירות</span></div>' : '';
    var allOpen = groups.length && groups.every(function (g) { return view.open[g.sym]; });
    var rows = groups.map(function (g) {
      var open = !!view.open[g.sym];
      var head = '<tr class="grow' + (open ? ' open' : '') + '"><td><button class="grp" data-act="grp" data-sym="' + esc(g.sym) + '" aria-expanded="' + open + '"><span class="chev" aria-hidden="true">' + (open ? '−' : '+') + '</span><bdi class="mono">' + esc(g.sym) + '</bdi></button>' + (g.amb ? ' <span class="tag w">כ-13</span>' : '') + (g.missing ? ' <span class="tag w">חסר שער</span>' : '') + '</td><td class="e num">' + g.items.length + '</td><td class="e num hide-m">' + ils(g.cost) + '</td><td class="e num hide-m">' + ils(g.proceeds) + '</td><td class="e num' + (g.val < 0 ? ' neg' : '') + '"><strong>' + ils(g.val, true) + '</strong></td></tr>';
      if (!open) return head;
      var sub = '<tr class="subhead"><td>מכירה</td><td class="e">כמות</td><td class="hide-m">קנייה</td><td class="e hide-m">כלל</td><td class="e">לדיווח ₪</td></tr>' + g.items.map(function (i) {
        var r = reals[i], c = r.calc, val = c ? (c.loss ? c.loss : c.taxable) : null;
        var multi = accounts().length > 1;
        return '<tr class="sub' + (i === view.sel ? ' sel' : '') + '"><td><button class="pick" data-act="sel" data-i="' + i + '" aria-pressed="' + (i === view.sel) + '">' + d(r.sellDate) + '</button>' + (multi ? '<div class="small muted"><bdi>' + esc(r.sellAcct) + '</bdi>' + (r.cross ? ' <span class="tag w">קנייה מ-<bdi>' + esc(r.buyAcct) + '</bdi></span>' : '') + '</div>' : '') + '</td><td class="e num">' + qtyf(r.qty) + '</td><td class="num muted hide-m">' + d(r.buyDate) + '</td><td class="e hide-m">' + (c ? '<span class="tag' + (c.ambiguous ? ' w' : '') + '" title="' + esc(RULE_TEXT[c.rule === 'כ-9' && c.taxable === 0 ? 'כ-9-0' : c.rule]) + '">' + c.rule + '</span>' : '') + '</td><td class="e num' + (val < 0 ? ' neg' : '') + '">' + (c ? ils(val, true) : '<span class="err">חסר שער</span>') + '</td></tr>';
      }).join('');
      return head + sub;
    }).join('');
    var table = reals.length ? '<div class="sheet" style="padding:8px 24px 20px"><div style="display:flex;justify-content:space-between;align-items:center;gap:12px;padding:8px 0"><span class="small muted">לפי נייר, מהסכום הגדול לקטן. לוחצים על נייר כדי לראות את העסקאות שלו.</span><button class="lnk" data-act="grp-all" style="white-space:nowrap">' + (allOpen ? 'לסגור הכל' : 'לפתוח הכל') + '</button></div><div class="tablebox"><table class="t gt"><thead><tr><th>נייר</th><th class="e">מימושים</th><th class="e hide-m">עלות ₪</th><th class="e hide-m">תמורה ₪</th><th class="e">לדיווח ₪</th></tr></thead><tbody>' + rows +
      '<tr class="total"><td colspan="2">סך הכל לדיווח</td><td class="hide-m"></td><td class="hide-m"></td><td class="e num">' + ils(sum.net, true) + '</td></tr></tbody></table></div>' +
      '<p class="small muted" style="margin:12px 0 0">"כלל" הוא מספר כלל החישוב שהופעל על העסקה, למשל כ-12: הפסד שחלק ממנו נובע מירידת הדולר. <a href="#rules">כל הכללים</a></p></div>' : '<div class="note info">אין מכירות בשנה הזו. בחר שנה אחרת, או חזור להעלאת קבצים.</div>';
    var r = reals[view.sel], panel = '';
    if (r) {
      var c = r.calc;
      var key = c ? (c.rule === 'כ-9' && c.taxable === 0 ? 'כ-9-0' : c.rule) : '';
      panel = '<aside class="colside panel" aria-live="polite"><p class="small muted" style="margin:0">איך הגענו למספר</p><h2 class="mono" style="font-size:24px;margin-top:8px"><bdi>' + esc(r.symbol) + '</bdi> <span class="small muted" style="font-family:var(--sans)">' + qtyf(r.qty) + ' מניות</span></h2><dl>' +
        (r.mult > 1 ? '<dd class="small" style="color:var(--ink2)">אופציה: כל חוזה הוא ' + r.mult + ' מניות, אז המחיר מוכפל ב-' + r.mult + '. העמלה נכנסת פעם אחת.</dd>' : '') +
        (accounts().length > 1 ? '<dd class="small muted">חשבון: <bdi>' + esc(r.sellAcct) + '</bdi>' + (r.cross ? ', הקנייה מחשבון <bdi>' + esc(r.buyAcct) + '</bdi>' : '') + '</dd>' : '') +
        '<dt>עלות</dt><dd>' + qtyf(r.qty) + ' × ' + usd(r.buyPrice) + (r.mult > 1 ? ' × ' + r.mult : '') + (r.buyComm ? ' + עמלה ' + usd(r.buyComm) : '') + ' = ' + usd(r.costUSD) + '<br>כפול השער ביום הקנייה, ' + d(r.buyDate) + ': ' + rateTxt(r.buyRate) + (c ? ' = ' + ils(c.cost) + ' ₪' : '') + '<br><span class="small muted">' + rateSrc(r.buyRate) + '</span></dd>' +
        '<dt>תמורה</dt><dd>' + qtyf(r.qty) + ' × ' + usd(r.sellPrice) + (r.mult > 1 ? ' × ' + r.mult : '') + (r.sellComm ? ' − עמלה ' + usd(r.sellComm) : '') + ' = ' + usd(r.proceedsUSD) + '<br>כפול השער ביום המכירה, ' + d(r.sellDate) + ': ' + rateTxt(r.sellRate) + (c ? ' = ' + ils(c.proceeds) + ' ₪' : '') + '<br><span class="small muted">' + rateSrc(r.sellRate) + '</span></dd>' +
        (c ? '<dt>רווח או הפסד בשקלים</dt><dd>תמורה פחות עלות = ' + ils(c.nominal, true) + ' ₪</dd><dt>החלק שנובע מהדולר</dt><dd>' + usd(r.costUSD) + ' × (' + rateTxt(r.sellRate) + ' − ' + rateTxt(r.buyRate) + ') = ' + ils(c.inflation, true) + ' ₪</dd>' +
          '<dt>לדיווח</dt><dd style="font-size:20px;color:var(--ink)">' + ils(c.loss ? c.loss : c.taxable, true) + ' ₪ <span class="tag' + (c.ambiguous ? ' w' : '') + '">' + c.rule + '</span></dd>' : '') +
        '</dl><p class="small" style="margin:8px 0 0;padding-top:16px;border-top:1px solid var(--rule);color:var(--ink2)">' + (c ? RULE_TEXT[key] : 'חסר שער לאחד התאריכים. אפשר להזין אותו בשלב 2.') + ' <a href="#rules">הכללים המלאים</a></p>' +
        '<p class="small muted" style="margin:8px 0 0">בדולרים: ' + usd(r.gainUSD) + '.</p></aside>';
    } else if (reals.length) {
      panel = '<aside class="colside panel"><p class="small muted" style="margin:0">איך הגענו למספר</p><p style="margin:12px 0 0;color:var(--ink2)">פותחים נייר בטבלה ולוחצים על תאריך של עסקה. כאן יופיע החישוב שלה צעד אחר צעד: העלות, התמורה, השער של כל יום, והכלל שהופעל.</p></aside>';
    }
    var inc = res.income.filter(function (x) { return x.date.slice(0, 4) === y; });
    var divs = inc.length ? '<h2 class="serif" style="font-size:24px;margin:48px 0 12px">דיבידנדים ומס שנוכה בחו"ל</h2><div class="tablebox"><table class="t"><thead><tr><th>תאריך</th><th>נייר</th><th>סוג</th><th class="e">דולרים</th><th class="e hide-m">שער</th><th class="e">שקלים</th></tr></thead><tbody>' +
      inc.map(function (x) { return '<tr><td class="num">' + d(x.date) + '</td><td class="mono"><bdi>' + esc(x.symbol) + '</bdi></td><td>' + KIND[x.kind] + '</td><td class="e num">' + usd(x.usd) + '</td><td class="e num hide-m">' + rateTxt(x.rate) + '</td><td class="e num">' + ils(x.ils) + '</td></tr>'; }).join('') + '</tbody></table></div>' : '';
    return '<main class="page"><div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-end;gap:16px"><div><h1 class="t">המספרים של ' + esc(y) + '</h1><p class="lead">כל מכירה מותאמת לקניות לפי סדר הקנייה (FIFO), ומתורגמת לשקלים לפי השער של אותו יום.</p></div>' + yearSelect(res, y) + '</div>' +
      strip + fifoSel() + gapNote(res, y) +
      (sum.ambiguous ? '<div class="note">' + (sum.ambiguous === 1 ? 'שורה אחת היא מקרה שנוי במחלוקת (כלל כ-13), ונרשמה כ-0. שווה להראות אותה' : sum.ambiguous + ' שורות הן מקרה שנוי במחלוקת (כלל כ-13), ונרשמו כ-0. שווה להראות אותן') + ' לרואה חשבון.' + why('disputed') + '</div>' : '') +
      (sum.blocked ? '<div class="note">' + sum.blocked + ' שורות חסרות שער דולר ולא נכללות בסיכום. אפשר להזין את השערים ב<a href="#review">שלב 2</a>.</div>' : '') +
      (res.issues.length ? '<div class="note">יש מכירות בלי קנייה מתאימה, ולכן החישוב חלקי. <a href="#review">לתקן בשלב 2</a></div>' : '') +
      '<div class="cols" style="margin-top:24px"><div class="colmain">' + table + divs + '<div class="actions"><a class="btn" href="#summary">המשך לסיכום</a><a class="lnk" href="#review">חזרה לטבלה</a></div></div>' + panel + '</div></main>';
  }

  function viewSummary() {
    var res = result(), y = curYear(res), s = C.summarize(res, y, S.carryIn);
    var kv = function (label, val, cls) { return '<div class="kv"><span>' + label + '</span><span class="num' + (cls ? ' ' + cls : '') + '">' + val + ' ₪</span></div>'; };
    var warns = gapNote(res, y);
    if (s.blocked) warns += '<div class="note">' + s.blocked + ' שורות לא נכללו כי חסר להן שער. <a href="#review">להשלים</a></div>';
    if (res.issues.length) warns += '<div class="note">יש מכירות בלי קנייה מתאימה, ולכן הסיכום לא שלם. <a href="#review">לתקן</a></div>';
    if (s.ambiguous) warns += '<div class="note">' + (s.ambiguous === 1 ? 'שורה אחת במקרה שנוי במחלוקת נרשמה' : s.ambiguous + ' שורות במקרה שנוי במחלוקת נרשמו') + ' כ-0 (כלל כ-13).' + why('disputed') + '</div>';
    if (s.excessForeign > 0.5) warns += '<div class="note">המס שנוכה בחו"ל גבוה מהמס בישראל על הדיבידנדים ב-' + ils(s.excessForeign) + ' ₪. ההפרש לא מוחזר בחישוב הזה.' + why('credit') + '</div>';
    if (S.surtax) warns += '<div class="note">סימנת שההכנסה השנתית שלך עשויה לעבור את 721,560 ₪. במקרה כזה ייתכן מס יסף של עד 5% על ההכנסה ההונית שמעל התקרה (כלל כ-21), והוא לא כלול כאן.' + why('surtax') + '</div>';
    var ny = String(parseInt(y, 10) + 1);
    var big = function (label, val, cls, note) { return '<div class="kv big"><span><span style="font-weight:600">' + label + '</span>' + (note ? '<br><span class="small muted" style="font-weight:400">' + note + '</span>' : '') + '</span><span class="num' + (cls ? ' ' + cls : '') + '">' + val + ' ₪</span></div>'; };
    var sheet = '<div class="sheet" id="print-area"><span class="stamp">הערכה</span>' +
      '<div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:8px;padding-bottom:12px;border-bottom:2px solid var(--ink)" class="small muted"><span>שנת מס ' + esc(y) + '</span><span>' + (s.count === 1 ? 'מימוש אחד' : s.count + ' מימושים') + '</span></div>' +
      '<div class="sumtop">' +
      big('נטו לשנת ' + esc(y), ils(s.net, true), s.net < 0 ? 'neg' : '', s.net < 0 ? 'הפסד הון נטו, אחרי קיזוז הרווחים' : 'רווח הון נטו') +
      (s.carryOut > 0.005 ? big('הפסד שעובר ל-' + ny, ils(s.carryOut), '', 'מקוזז מול רווחי הון בשנים הבאות. צריך להגיש דוח גם השנה כדי לשמור עליו (כלל כ-16).') : '') +
      big('סך מס משוער לתשלום', ils(s.totalDue), '', s.totalDue < 0.005 ? 'אין מס לתשלום על רווחי ההון והדיבידנדים בקבצים' : '') +
      '</div>' +
      '<details class="detail" open><summary>פירוט החישוב</summary><div class="small-kv">' +
      kv('רווחים חייבים', ils(s.gains)) + kv('הפסדים מותרים בקיזוז', ils(s.losses), s.losses < 0 ? 'neg' : '') +
      (s.carryIn ? kv('הפסד מועבר משנים קודמות שנוצל', ils(-s.useCarry), s.useCarry ? 'neg' : '') : '') +
      (s.lossVsDiv ? kv('הפסד שקוזז מול דיבידנדים', ils(-s.lossVsDiv), 'neg') : '') +
      kv('רווח הון חייב במס', ils(s.taxableCG)) + kv('מס רווחי הון משוער (25%)', ils(s.cgTax)) +
      kv('דיבידנדים', ils(s.divGross)) + kv('מס שנוכה בחו"ל', ils(s.wht)) + kv('מס נוסף משוער על דיבידנדים', ils(s.divDue)) +
      '</div></details>' +
      '<p class="small muted" style="margin:16px 0 0">שיטת FIFO: ' + ((S.fifo || 'account') === 'all' ? 'משותף לכל החשבונות' : 'נפרד לכל חשבון') + (res.crossCount ? ', ' + res.crossCount + ' מימושים הותאמו לקנייה מחשבון אחר' : '') + '.</p>' +
      '</div>';
    var checks = [['all', 'כל המכירות של השנה מופיעות בטבלה'], ['comm', 'העלות כוללת את העמלות ששילמתי'], ['divs', 'בדקתי שכל הדיבידנדים מופיעים'], ['cpa', 'אם יש ספק, אתייעץ עם רואה חשבון']];
    return '<main class="page"><div class="cols"><div class="colmain">' +
      '<div style="display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-end;gap:16px"><h1 class="t">הסיכום שלך <span class="mark">מוכן.</span></h1>' + yearSelect(res, y) + '</div>' +
      '<p class="lead">אלה הנתונים לנספח רווח הון מניירות ערך (טופס <bdi>1322</bdi>) בדוח השנתי. עבור על הרשימה לפני שאתה מגיש.</p>' + warns +
      '<div style="margin-top:32px">' + sheet + '</div>' +
      '<div class="actions noprint"><button class="btn" data-act="print">דף סיכום להדפסה או ל-PDF</button><button class="btn2" data-act="csv">הורדת טבלת החישוב לרואה חשבון (CSV)</button></div>' +
      '<div class="noprint" style="display:flex;flex-wrap:wrap;gap:16px;margin-top:16px"><button class="lnk" data-act="export">שמירת העבודה לקובץ</button><label class="lnk" for="imp" style="cursor:pointer">טעינת עבודה מקובץ<input type="file" id="imp" class="sr" accept=".json,application/json"></label><a class="lnk" href="#numbers">חזרה למספרים</a></div>' +
      '</div><aside class="colside noprint"><h2 style="font-size:16px;font-weight:600;margin-bottom:12px">פרטים שמשפיעים על החישוב</h2>' +
      fifoSel() + '<label class="f" style="margin-top:16px">הפסד הון מועבר משנים קודמות (₪)<input type="number" class="num" min="0" step="0.01" data-act="carry" value="' + (S.carryIn || '') + '" placeholder="0"></label><p class="small muted" style="margin:4px 0 16px">מקוזז רק מול רווח הון, לא מול דיבידנד (כלל כ-16).</p>' +
      '<label class="check"><input type="checkbox" data-act="surtax"' + (S.surtax ? ' checked' : '') + '>ההכנסה השנתית שלי עשויה לעבור 721,560 ₪</label>' +
      '<h2 style="font-size:16px;font-weight:600;margin:32px 0 12px">לפני שמגישים</h2><div style="border-top:1px solid var(--ink)">' +
      checks.map(function (c) { return '<label class="check"><input type="checkbox" data-act="check" data-k="' + c[0] + '"' + (S.checks[c[0]] ? ' checked' : '') + '>' + c[1] + '</label>'; }).join('') +
      '</div><p class="small muted" style="margin-top:24px">הכלי מסביר ומכוון, ואינו ייעוץ מס. ההגשה והאחריות עליה נשארות אצלך.</p><button class="lnk" data-act="limits">מה הכלי לא מחשב, ולמה</button></aside></div></main>';
  }

  function viewRules() {
    var MONTHS = ['בינואר', 'בפברואר', 'במרץ', 'באפריל', 'במאי', 'ביוני', 'ביולי', 'באוגוסט', 'בספטמבר', 'באוקטובר', 'בנובמבר', 'בדצמבר'];
    var long = function (x) { var p = x.split('-'); return (+p[2]) + ' ' + MONTHS[+p[1] - 1] + ' ' + p[0]; };
    var rules = window.DOCH_RULES.replace('{{RATES_FIRST}}', long(RATES.first)).replace('{{RATES_LAST}}', long(RATES.last)).replace('{{RATES_COUNT}}', String(RATES.keys.length));
    return '<main class="page rules" style="max-width:760px">' + rules + '<div class="actions"><a class="btn" href="' + (S.txns.length ? '#numbers' : '#') + '">חזרה</a></div></main>';
  }

  /* ---------- ציור ---------- */
  function render() {
    var r = route();
    var fid = document.activeElement && document.activeElement.id, pos = null;
    try { pos = document.activeElement.selectionStart; } catch (e) { }
    var body = { '': viewHome, broker: viewBroker, upload: viewUpload, review: viewReview, numbers: viewNumbers, summary: viewSummary, rules: viewRules }[r] || viewHome;
    if ((r === 'review' || r === 'numbers' || r === 'summary') && !S.txns.length) body = viewUpload;
    var html = '<div class="wrap">' + header(r) + body() + '</div>';
    if (view.limits) html += viewLimits();
    if (view.toast) html += '<div class="toast" role="status">' + esc(view.toast) + '</div>';
    if (view.modal) html += '<div class="modal" role="dialog" aria-modal="true"><div><p style="margin:0 0 12px;font-weight:600">' + esc(view.modal.title) + '</p><textarea readonly>' + esc(view.modal.text) + '</textarea><div style="display:flex;gap:16px;margin-top:12px"><button class="btn" data-act="copy">העתקה</button><button class="btn2" data-act="close-modal">סגירה</button></div></div></div>';
    var tbOld = document.getElementById('txtable'), tbTop = tbOld ? tbOld.scrollTop : 0;
    document.getElementById('app').innerHTML = html;
    var tbNew = document.getElementById('txtable'); if (tbNew && tbTop) tbNew.scrollTop = tbTop;
    if (fid) { var el = document.getElementById(fid); if (el) { el.focus(); try { if (pos !== null) el.setSelectionRange(pos, pos); } catch (e) { } } }
    if (view.limits) {
      var dr = document.getElementById('drawer');
      if (dr) {
        dr.addEventListener('keydown', function (e) { if (e.key === 'Escape') { view.limits = false; render(); var t = document.querySelector('.limtab'); if (t) t.focus(); } });
        if (view.limitJustOpened) { view.limitJustOpened = false; var tgt = view.limitFocus && document.getElementById('lim-' + view.limitFocus); if (tgt) { tgt.scrollIntoView({ block: 'center' }); tgt.querySelector('summary').focus(); } else dr.focus(); }
      }
    }
    bindDrop();
  }

  function bindDrop() {
    var drop = document.getElementById('drop');
    if (!drop) return;
    ['dragenter', 'dragover'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('over'); }); });
    ['dragleave', 'drop'].forEach(function (ev) { drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('over'); }); });
    drop.addEventListener('drop', function (e) { if (e.dataTransfer && e.dataTransfer.files) addFiles(e.dataTransfer.files); });
  }

  /* ---------- אירועים ---------- */
  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-act]');
    if (!el) return;
    var a = el.getAttribute('data-act');
    if (a === 'broker') { S.broker = el.getAttribute('data-id'); save(); render(); }
    else if (a === 'scroll') { var tg = document.getElementById(el.getAttribute('data-to')); if (tg) { tg.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' }); var h = tg.querySelector('h2,blockquote'); if (h) { h.setAttribute('tabindex', '-1'); h.focus({ preventScroll: true }); } } }
    else if (a === 'demo') { startDemo(route() === 'upload' ? 'review' : 'numbers'); }
    else if (a === 'demo-exit') { exitDemo(''); }
    else if (a === 'demo-mine') { exitDemo('broker'); }
    else if (a === 'limits') { e.preventDefault(); view.limits = true; view.limitFocus = el.getAttribute('data-id'); view.limitJustOpened = true; render(); }
    else if (a === 'limits-close') { view.limits = false; render(); var lt = document.querySelector('.limtab'); if (lt && el.tagName !== 'A') lt.focus(); }
    else if (a === 'rm-file') { removeFile(el.getAttribute('data-name')); }
    else if (a === 'edit-map') { view.mapFor = el.getAttribute('data-name'); render(); }
    else if (a === 'apply-map') { applyMapping(el.getAttribute('data-name')); }
    else if (a === 'need-file') { e.preventDefault(); toast('קודם מעלים לפחות קובץ אחד.'); }
    else if (a === 'more') { view.showAll = !view.showAll; render(); if (!view.showAll) { var tb = document.getElementById('txtable'); if (tb) tb.scrollIntoView({ block: 'nearest' }); } }
    else if (a === 'rm-manual') { var id = el.getAttribute('data-id'); S.txns = S.txns.filter(function (t) { return t.id !== id; }); save(); render(); toast('העסקה נמחקה.'); }
    else if (a === 'prefill') { view.prefill = { sym: el.getAttribute('data-sym'), qty: el.getAttribute('data-qty'), acct: el.getAttribute('data-acct') }; render(); var m = document.getElementById('m-date'); if (m) m.focus(); }
    else if (a === 'add-manual') { addManual(); }
    else if (a === 'grp') { var sy = el.getAttribute('data-sym'); view.open[sy] = !view.open[sy]; render(); }
    else if (a === 'grp-all') { var rs = result(), yy = curYear(rs), gs = groupsOf(rs.realizations.filter(function (q) { return q.sellDate.slice(0, 4) === yy; })); var to = !gs.every(function (g) { return view.open[g.sym]; }); gs.forEach(function (g) { view.open[g.sym] = to; }); render(); }
    else if (a === 'sel') { view.sel = parseInt(el.getAttribute('data-i'), 10); render(); if (window.innerWidth < 760) { var pn = document.querySelector('aside.panel'); if (pn) pn.scrollIntoView({ block: 'start' }); } }
    else if (a === 'print') { printPage(); }
    else if (a === 'csv') { exportCSV(); }
    else if (a === 'export') { exportSession(); }
    else if (a === 'close-modal') { view.modal = null; render(); }
    else if (a === 'copy') { var ta = document.querySelector('.modal textarea'); var txt = view.modal ? view.modal.text : ''; var fallback = function () { if (ta) { ta.focus(); ta.select(); } toast('התוכן מסומן. אפשר להעתיק עם Ctrl+C.'); }; try { navigator.clipboard.writeText(txt).then(function () { toast('הועתק.'); }, fallback); } catch (err) { fallback(); } }
    else if (a === 'reset') {
      if (!view.confirmReset) { view.confirmReset = true; render(); return; }
      S = fresh(); view.confirmReset = false; try { localStorage.removeItem(KEY); } catch (err) { } render(); toast('העבודה נמחקה.');
    }
  });

  document.addEventListener('change', function (e) {
    var el = e.target, a = el.getAttribute('data-act');
    if (el.id === 'file') { addFiles(el.files); el.value = ''; return; }
    if (el.id === 'imp') { if (el.files[0]) importSession(el.files[0]); el.value = ''; return; }
    if (a === 'fifo') { S.fifo = el.value; view.sel = -1; save(); render(); toast(el.value === 'all' ? 'FIFO משותף לכל החשבונות.' : 'FIFO נפרד לכל חשבון.'); return; }
    if (a === 'acct') { var fa = S.files.find(function (x) { return x.name === el.getAttribute('data-name'); }); if (fa) { fa.acct = el.value.trim() || defaultAcct(fa.format, fa.name, fa.account); save(); render(); } return; }
    if (a === 'map-sheet') { pickSheet(el.getAttribute('data-name'), parseInt(el.value, 10)); return; }
    if (a === 'toggle') { var t = S.txns.find(function (x) { return x.id === el.getAttribute('data-id'); }); if (t) { t.excluded = !el.checked; save(); render(); } }
    else if (a === 'rate') { var v = parseFloat(el.value); var dt = el.getAttribute('data-date'); if (v > 1 && v < 10) S.manualRates[dt] = v; else delete S.manualRates[dt]; save(); render(); }
    else if (a === 'filter') { view.filter = el.value; view.showAll = false; render(); }
    else if (a === 'year') { S.year = el.value; view.sel = -1; view.open = {}; save(); render(); }
    else if (a === 'carry') { S.carryIn = Math.max(0, parseFloat(el.value) || 0); save(); render(); }
    else if (a === 'surtax') { S.surtax = el.checked; save(); render(); }
    else if (a === 'check') { S.checks[el.getAttribute('data-k')] = el.checked; save(); }
  });

  var qTimer = null;
  document.addEventListener('input', function (e) {
    if (e.target.getAttribute('data-act') === 'q') { var v = e.target.value; clearTimeout(qTimer); qTimer = setTimeout(function () { view.q = v; view.showAll = false; render(); }, 200); }
  });

  function addManual() {
    var g = function (id) { var el = document.getElementById(id); return el ? el.value : ''; };
    var kind = g('m-kind'), date = g('m-date'), sym = g('m-sym').trim().toUpperCase();
    var qty = parseFloat(g('m-qty')), price = parseFloat(g('m-price')), comm = parseFloat(g('m-comm')) || 0, amt = parseFloat(g('m-amt'));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { toast('חסר תאריך.'); return; }
    if (!sym) { toast('חסר שם נייר.'); return; }
    var trade = kind === 'BUY' || kind === 'SELL';
    /* מכירה במחיר 0 מותרת: אופציה שפקעה (כלל כ-6א) */
    if (trade && (!(qty > 0) || !(kind === 'SELL' ? price >= 0 : price > 0))) { toast('בקנייה ומכירה צריך כמות ומחיר.'); return; }
    if (!trade && !(amt > 0)) { toast('בדיבידנד ובמס צריך סכום.'); return; }
    var n = S.nextManual++;
    var acctSel = g('m-acct'), isOpt = document.getElementById('m-opt') && document.getElementById('m-opt').checked;
    S.txns.push({ id: 'manual#' + n, src: 'ידני', order: 100000 + n, kind: kind, date: date, symbol: sym, qty: trade ? qty : 0, price: trade ? price : 0, comm: trade ? comm : 0, amount: trade ? 0 : amt, mult: trade && isOpt ? 100 : 1, cur: 'USD', note: isOpt ? 'option' : '', dup: false, excluded: false, manual: true, acct: acctSel && acctSel !== 'ידני' ? acctSel : '' });
    view.prefill = null; save(); render(); toast('העסקה נוספה.');
  }

  window.addEventListener('hashchange', function () { view.confirmReset = false; view.limits = false; render(); window.scrollTo(0, 0); });
  render();
})();
