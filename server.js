// שרת מקשר בין ימות המשיח למסך המשחק
// הרצה: npm init -y && npm i express yemot-router2 && node server.js
const express = require('express');
const { YemotRouter } = require('yemot-router2');
const app = express();
const events = []; let seq = 0;
const push = e => { events.push({ ...e, seq: ++seq, ts: Date.now() }); if (events.length > 5000) events.shift(); };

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
app.get('/game', (req, res) => res.sendFile(require('path').join(__dirname, 'trivia-phone-game.html')));
app.get('/events', (req, res) => {
  const since = +req.query.since || 0;
  res.json({ seq, now: Date.now(), events: events.filter(e => e.seq > since) });
});

const router = YemotRouter({
  printLog: true,
  timeout: '10m',
  uncaughtErrorHandler: async (error, call) => {
    console.error('שגיאה בשיחה:', error && error.message ? error.message : error);
    // משמיעים הודעה קצרה במקום שהמתקשר ישמע "אין מענה משרת API"
    try { await call.id_list_message([{ type: 'system_message', data: 'M1000' }, { type: 'text', data: 'אירעה תקלה נסו ליצור קשר שוב מאוחר יותר' }]); } catch (e) {}
  }
});

router.get('/', async call => {
  const id = call.phone;               // מספר המתקשר
  push({ t: 'join', id });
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
app.listen(process.env.PORT || 3000, () => console.log('פועל. מסך המשחק: http://localhost:' + (process.env.PORT || 3000) + '/game'));
