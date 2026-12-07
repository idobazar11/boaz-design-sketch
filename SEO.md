# BO AZ DESIGN · SEO ומדידה

## מה כבר באתר
- כתובת אמיתית לכל עמוד: `/workshops`, `/shop`, `/about`, `/contact`, `/book`, `/accessibility`, `/privacy`, ועמוד לכל מוצר: `/shop/<שם-המוצר>`.
- לכל עמוד: title, description, canonical, Open Graph ו־Twitter, ותמונת שיתוף (`img/og.jpg`). מוצרים משתפים את תמונת המוצר.
- נתונים מובנים (JSON-LD): עסק מקומי עם כתובת ושעות, אתר, פירורי לחם, שירותי סדנאות עם מחירים, שאלות נפוצות, רשימת מוצרים, ומוצר עם מחיר ומלאי בכל עמוד מוצר.
- `sitemap.xml` (כולל תמונות מוצרים), `robots.txt`, favicon, אייקונים ו־manifest.
- הפניות 301 מכל כתובות ה־Wix הישנות (מוצרים, קטגוריות, עמודים) לכתובות החדשות, ב־`vercel.json`.
- כל עוד האתר רץ על `*.vercel.app` הוא מסומן noindex. בדומיין האמיתי הוא נפתח לגוגל אוטומטית.

## פיקסלים ומדידה
ממלאים מזהים בקובץ `config.js` בלבד: GA4, GTM, Google Ads (כולל תוויות המרה), Meta Pixel, TikTok Pixel, Microsoft Clarity.
ברגע שיש מזהה אחד, חלון העוגיות מופיע. הכלים נטענים לפי ההסכמה (Google Consent Mode v2).

אירועים שנשלחים אוטומטית (GA4 / dataLayer, וממופים ל־Meta ו־TikTok):
| אירוע | מתי | Meta |
|---|---|---|
| page_view | כל מעבר עמוד | PageView |
| view_item | פתיחת מוצר | ViewContent |
| add_to_cart | הוספה לסל | AddToCart |
| begin_checkout | מעבר לתשלום בסל, או סיכום מחיר בבוט | InitiateCheckout |
| purchase | תשלום על סדנה בבוט | Purchase |
| booking_start | פתיחת עוזר ההזמנות | Schedule |
| generate_lead | טופס יצירת קשר, או בקשה בלי תשלום בבוט | Lead |
| contact | לחיצה על וואטסאפ, טלפון או מייל | Contact |
| get_directions | לחיצה על Waze או Google Maps | |

## ביום העלייה לדומיין
1. לחבר את `boaz-design.com` ו־`www.boaz-design.com` לפרויקט ב־Vercel (www ראשי).
2. Google Search Console: לאמת את הדומיין (DNS, או למלא `google-site-verification` ב־head), ולהגיש את `https://www.boaz-design.com/sitemap.xml`.
3. Google Business Profile: לוודא שהכתובת, השעות והטלפון זהים לאתר, ולקשר לאתר.
4. Meta Business: לאמת דומיין (`facebook-domain-verification`) ולהגדיר את 8 האירועים הראשונים לפי סדר העדיפות.
5. לבדוק דף מוצר ודף סדנאות ב־Rich Results Test של גוגל.
