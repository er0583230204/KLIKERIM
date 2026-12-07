// שרת מקשר בין ימות המשיח למסך המשחק
// הרצה: npm init -y && npm i express yemot-router2 && node server.js
const express = require('express');
const { YemotRouter } = require('yemot-router2');
const app = express();
const events = []; let seq = 0;
const push = e => { events.push({ ...e, seq: ++seq, ts: Date.now() }); if (events.length > 5000) events.shift(); };

app.use((req, res, next) => { res.set('Access-Control-Allow-Origin', '*'); next(); });
app.get('/game', (req, res) => res.sendFile(require('path').join(__dirname, 'trivia-phone-game.html')));
app.get('/events', (req, res) => {
  const since = +req.query.since || 0;
  res.json({ seq, now: Date.now(), events: events.filter(e => e.seq > since) });
});

const router = YemotRouter({ printLog: true, timeout: '10m' });
router.get('/', async call => {
  const id = call.phone;               // מספר המתקשר
  push({ t: 'join', id });
  let first = true;
  while (true) {
    try {
      const d = await call.read(
        [{ type: 'text', data: first ? 'ברוכים הבאים למשחק. הקישו את התשובה לפי השאלה שעל המסך' : 'הקישו תשובה' }],
        'tap',
        { val_name: 'ans', max_digits: 1, min_digits: 1, sec_wait: 120,
          digits_allowed: [1, 2, 3, 4], typing_playback_mode: 'No' }
      );
      first = false;
      push({ t: 'ans', id, a: +d });
    } catch (e) { console.error('שגיאה בשיחה:', e && e.message ? e.message : e); break; }
  }
});
app.use('/', router);
app.listen(process.env.PORT || 3000, () => console.log('פועל. מסך המשחק: http://localhost:' + (process.env.PORT || 3000) + '/game'));
