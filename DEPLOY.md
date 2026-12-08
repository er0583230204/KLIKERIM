# פריסה בענן — Render (חינמי, לאורך זמן)

## למה Render
- חינמי לתמיד (ללא כרטיס אשראי).
- נותן דומיין HTTPS **קבוע**: `https://<שם-השירות>.onrender.com`.
- מתאים לימות המשיח — הכתובת לא משתנה.
- החסרון היחיד: השירות "נרדם" אחרי 15 דק' בלי תנועה, ומתעורר תוך ~30–60 שניות
  בבקשה הבאה. קובץ `keep-alive.yml` שולח פינג כל 10 דקות ומונע את השינה
  (בכפוף למכסת הדקות החודשית של Render Free).

## שלבים
1. **להעלות את הקוד ל-GitHub**
   - יוצרים ריפו חדש (פרטי או ציבורי).
   - דוחפים את התיקייה הזו (בלי `.env`, `node_modules`).
2. **לחבר ל-Render**
   - נרשמים ב-https://render.com עם חשבון GitHub.
   - New → Blueprint → בוחרים את הריפו.
   - Render קורא את `render.yaml` ויוצר את השירות אוטומטית.
3. **לוודא שהשירות עלה**
   - פותחים `https://<שם-השירות>.onrender.com/events?since=0` — אמור להחזיר JSON.
   - מסך המשחק: `https://<שם-השירות>.onrender.com/game`.
4. **להגדיר את ימות המשיח**
   - בשלוחה מסוג API: `https://<שם-השירות>.onrender.com/`
5. **מונע שינה (אופציונלי אך מומלץ)**
   - GitHub → Settings → Secrets and variables → Actions → Variables.
   - New variable: `SERVICE_URL` = `https://<שם-השירות>.onrender.com`.
   - ה-workflow `keep-alive.yml` יתחיל לפינג אוטומטית.

## הגדרות שחייבות להתאים לפני סנכרון מחדש

Render מסנכרן את כל `render.yaml` בכל push. אם יוסר משם `BACKUP_URL`,
ה-`services` האלו "ינהלו את עצמם" וימחקו ערך שהוגדר ידנית ב-Environment.
לכן **כל שינוי ב-`render.yaml` חייב להיעשות בקובץ הזה, לא בדשבורד**:

| משתנה | ערך |
|---|---|
| `BACKUP_URL` | `https://haiku-varied-pesky.ngrok-free.dev` |
| `SERVICE_URL` (GitHub Actions, לא Render) | `https://klikerim.onrender.com` |

## שני אתרים פעילים בו-זמנית (ענן + מקומי)

שני השרתים מחזיקים את האירועים באופן עצמאי, ומגבים זה את זה: כל אירוע שנקלט
באחד נשלח גם לשני, וכתובת `/events` של כל אחד מאחדת גם את של השני. כך גם אם
אחד נופל, השני ממשיך להציג תמונה מלאה.

**הסידור:**
- **הענן (Render)** — הכתובת הראשית של ימות המשיח.
- **מקומי** — הכתובת הקבועה של ngrok, עם `BACKUP_URL` בענן.

**הגדרה:**
1. ב-Render → Environment → הוסף משתנה `BACKUP_URL` = `https://haiku-varied-pesky.ngrok-free.dev`
2. ב-`.env` המקומי → הוסף `BACKUP_URL` = `https://<שם-השירות>.onrender.com`
3. שני הצדדים יאחדו אירועים אוטומטית; אין צורך לשנות את מסך המשחק.

**חשוב:** ה-ngrok המקומי תלוי בכך שהמחשב דלוק (ופעיל במכסת החינם).
Render הוא הצד ה"תמידי".

## הרצה מקומית (לפיתוח)
```bash
npm install
npm start
```
אם יש `.env` עם `NGROK_*`, השרת יפתח מנהרת ngrok. בענן אין צורך ב-ngrok.
