// שרת מקשר בין ימות המשיח למסך המשחק
// הרצה: npm i && node server.js
// משתני סביבה אופציונליים:
//   NGROK_AUTHTOKEN  – טוקן מ-https://dashboard.ngrok.com/get-started/your-authtoken
//                      (אם לא מוגדר, ינסה להשתמש במה שמוגדר ב-ngrok config)
//   NGROK_DOMAIN     – דומיין סטטי שהוקצה בחשבון ngrok, למשל abc123.ngrok-free.app
//                      (בלעדיו הכתובת משתנה בכל הפעלה)
//   PUBLIC_URL       – אם אתה כבר מריץ ngrok/פרוקסי בעצמך, שים כאן את הכתובת החיצונית
//   BACKUP_URL       – מופרד בפסיק; כל כתובת היא אתר נוסף לגיבוי אירועים.
//                      חייב להיות מוגדר רק באתר אחד (הענן). האתר השני/ים
//                      מקבלים את האירועים שלנו דרך /ingest ואין כיוון חזרה,
//                      ולכן צפייה ב-/events אצל כל אחד מהם מאחדת את כולם.
//   PORT             – פורט השרת המקומי (ברירת מחדל 3000)
//
// הערכים הנ"ל נקראים מתוך קובץ .env בשורש הפרויקט אם קיים.
// קובץ .env הוא ברירת מחדל בלבד: משתנה אמיתי מהמעטפת (או מהענן) גובר עליו.
// loadEnvFile דורס, לכן קוראים לבד ומסננים ערכים שכבר קיימים.
(() => {
  const envPath = require('path').join(__dirname, '.env');
  if (!require('fs').existsSync(envPath)) return;
  for (const line of require('fs').readFileSync(envPath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([\w.-]+)\s*=\s*(.*)\s*$/);
    if (!m) continue;
    const key = m[1]; let val = m[2].trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) val = val.slice(1, -1);
    if (!(key in process.env)) process.env[key] = val;
  }
})();
const express = require('express');
const { YemotRouter } = require('yemot-router2');
const app = express();
// גיבוי המשימות: כשיש BACKUP_URL מוגדר, כל אירוע נשלח גם לאתרי הגיבוי,
// וצפייה ב-/events מבקשת גם מהם את האירועים שלהם. כך האתרים מציגים תמונה
// זהה, ומי שנפל לא מאבד את מה שקרה אצל השני. בלי BACKUP_URL — לא פעיל.
const BACKUP_URLS = (process.env.BACKUP_URL || '').split(',').map(u => u.trim().replace(/\/$/, '')).filter(Boolean);
// כתובת עצמית (לזיהוי מקור האירוע) — נקבעת ברגע עליית השרת, ראו app.listen למטה
let SELF_URL = (process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || '').replace(/\/$/, '');
const events = []; let seq = 0;
const push = async e => {
  const item = { ...e, seq: ++seq, ts: Date.now(), src: SELF_URL };
  events.push(item);
  if (events.length > 5000) events.shift();
  // שולחים לכל אתרי הגיבוי במקביל; אתר שלא זמין לא מעכב את השיחה
  await Promise.allSettled(BACKUP_URLS.map(u =>
    fetch(`${u}/ingest`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(item), signal: AbortSignal.timeout(3000) })
  ));
  return item;
};

// לוג אבחוני: מדפיס כל בקשה נכנסת מימות, כולל כל הפרמטרים שהגדרתם בשלוחה
app.use((req, res, next) => {
  const src = req.method === 'POST' ? req.body : req.query;
  if (src && src.ApiCallId) {
    const { ApiPhone, ApiDID, ApiExtension, ApiCallId, val_1, hangup, timeout } = src;
    console.log(`\n━━━ בקשה מימות ━━━`);
    console.log(`  CallId: ${ApiCallId}  |  טלפון: ${ApiPhone}  |  שלוחה: ${ApiExtension}  |  DID: ${ApiDID}`);
    if (hangup) console.log(`  hangup: ${hangup}`);
    if (timeout !== undefined) console.log(`  timeout: ${timeout}`);
    if (val_1 !== undefined) console.log(`  val_1 (הקשה): ${val_1}`);
    console.log(`  כל הפרמטרים: ${JSON.stringify(src)}`);
  }
  res.set('Access-Control-Allow-Origin', '*'); next();
});
app.get('/game', (req, res) => {
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.set('Pragma', 'no-cache');
  res.set('Expires', '0');
  res.sendFile(require('path').join(__dirname, 'trivia-phone-game.html'));
});
app.get('/events', async (req, res) => {
  const since = +req.query.since || 0;
  const local = events.filter(e => e.seq > since);
  // mode=local משמש לגיבוי פנימי בלבד — בלי מיזוג, כדי למנוע רקורסיה בין שני האתרים
  const isBackupCall = req.query.mode === 'local';
  // כשמבקשים את כל ההיסטוריה (since=0) ויש אתרי גיבוי — מאחדים את האירועים שלהם
  // (בדרך זו גם האתר שמקבל אירועים ב-ingest רואה את ההיסטוריה של השולח)
  if (!isBackupCall && BACKUP_URLS.length && since === 0) {
    const key = e => `${e.ts}|${e.t}|${e.id}|${e.a ?? ''}`;
    const seen = new Set(local.map(key));
    const merged = [...local];
    let backup = false;
    const results = await Promise.allSettled(BACKUP_URLS.map(async u => {
      const r = await fetch(`${u}/events?mode=local`, { signal: AbortSignal.timeout(2500) });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    }));
    for (const r of results) {
      if (r.status !== 'fulfilled') continue;
      backup = true;
      for (const e of (r.value.events || [])) if (!seen.has(key(e))) { seen.add(key(e)); merged.push(e); }
    }
    merged.sort((a, b) => (a.ts - b.ts) || (a.seq - b.seq));
    return res.json({ seq, backup, now: Date.now(), events: merged });
  }
  res.json({ seq, now: Date.now(), events: local });
});

// נקודת קליטה של אירועים מהשרת השני (פנימית לגיבוי בלבד)
app.use('/ingest', express.json());
app.post('/ingest', (req, res) => {
  const e = req.body;
  if (!e || !e.t || !e.id) return res.status(400).json({ ok: false });
  // עדכון seq למקומי כדי שימשיך בעבר since, ושמירה על ה-seq המקורי לדה-דופליקציה
  seq = Math.max(seq, +e.seq || 0);
  events.push(e);
  if (events.length > 5000) events.shift();
  res.json({ ok: true });
});

const router = YemotRouter({
  printLog: true,
  timeout: '10m',
  uncaughtErrorHandler: async (error, call) => {
    console.error('שגיאה בשיחה:', error && error.message ? error.message : error);
    if (call && call.phone) push({ t: 'leave', id: call.phone });
    // משמיעים הודעה קצרה במקום שהמתקשר ישמע "אין מענה משרת API"
    try { await call.id_list_message([{ type: 'system_message', data: 'M1000' }, { type: 'text', data: 'אירעה תקלה נסו ליצור קשר שוב מאוחר יותר' }]); } catch (e) {}
  }
});

router.events.on('new_call', call => {
  if (call.phone) push({ t: 'join', id: call.phone });
});
router.events.on('call_hangup', call => {
  if (call.phone) push({ t: 'leave', id: call.phone });
});
router.events.on('call_continue', call => {
  if (call.phone) push({ t: 'rejoin', id: call.phone });
});

router.get('/', async call => {
  const id = call.phone;               // מספר המתקשר
  let first = true;
  while (true) {
    const d = await call.read(
      [{ type: 'text', data: first ? 'ברוכים הבאים למשחק הקישו את התשובה לפי השאלה שעל המסך' : 'הקישו תשובה' }],
      'tap',
      {
        // ⚠️ חייב להיות val_1, val_2, val_3... — אחרת ימות לא יודע למלא את השדה
        val_name: 'val_1',
        max_digits: 1, min_digits: 1, sec_wait: 120,
        // מסיר אוטומטית תווים לא חוקיים לטקסט-לדיבור (.,-,',",&,|)
        removeInvalidChars: true,
        digits_allowed: [1, 2, 3, 4], typing_playback_mode: 'No'
      }
    );
    first = false;
    console.log('תשובה שהתקבלה:', d);
    push({ t: 'ans', id, a: +d });
  }
});
app.use('/', router);

const PORT = process.env.PORT || 3000;
app.listen(PORT, async () => {
  const local = `http://localhost:${PORT}`;
  console.log(`שרת פועל מקומית: ${local}/game`);

  // ── בענן (Render/Railway/Fly) הכתובת הציבורית קבועה, אין צורך ב-ngrok ──
  if (process.env.RENDER || process.env.RAILWAY_ENVIRONMENT || process.env.FLY_APP_NAME || process.env.CLOUD_PLATFORM) {
    const url = process.env.PUBLIC_URL
      || (process.env.RENDER_EXTERNAL_URL)
      || (process.env.FLY_APP_NAME ? `https://${process.env.FLY_APP_NAME}.fly.dev` : '');
    if (url) SELF_URL = url.replace(/\/$/, '');
    console.log('\n━━━ הכתובות הציבוריות (ענן) ━━━');
    if (url) {
      console.log(`  מסך המשחק: ${url}/game`);
      console.log(`  כתובת ה-API לימות המשיח: ${url}/`);
    }
    return;
  }

  // ── פתיחת מנהרת ngrok ──────────────────────────────────────────
  if (process.env.PUBLIC_URL) {
    console.log(`משתמש בכתובת חיצונית קיימת: ${process.env.PUBLIC_URL}`);
    console.log(`מסך המשחק: ${process.env.PUBLIC_URL}/game`);
    return;
  }
  try {
    const ngrok = require('@ngrok/ngrok');
    const listener = await ngrok.forward({
      addr: PORT,
      authtoken: process.env.NGROK_AUTHTOKEN,
      domain: process.env.NGROK_DOMAIN, // אופציונלי – דומיין סטטי מהחשבון
    });
    const url = listener.url();
    SELF_URL = url.replace(/\/$/, '');
    console.log('\n━━━ הכתובות הציבוריות ━━━');
    console.log(`  מסך המשחק: ${url}/game`);
    console.log(`  כתובת ה-API לימות המשיח: ${url}/`);
    console.log('  (כתובת זו תקפה כל עוד השרת והמנהרה פעילים)');
  } catch (err) {
    console.error('פתיחת ngrok נכשלה:', err && err.message ? err.message : err);
    console.error('ודא שהגדרת NGROK_AUTHTOKEN או שחזרת את /game מקומית.');
  }
});

// סגירה מסודרת של המנהרה ביציאה
for (const sig of ['SIGINT', 'SIGTERM']) {
  process.on(sig, async () => {
    try { (await require('@ngrok/ngrok')).disconnect(); } catch (e) {}
    process.exit(0);
  });
}
