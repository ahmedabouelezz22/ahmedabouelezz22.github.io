#!/usr/bin/env bash
# تركيب API «تأجير» على سيرفر فيه Node — أمر واحد، بدون أي حزم خارجية.
#   curl -fsSL https://ahmedabouelezz22.github.io/install-tageer-api.sh | bash
# لا يلمس أي خدمة أخرى على السيرفر: مجلد مستقل، منفذ مستقل (8099)، وكود دخول خاص به.
set -euo pipefail

APP_DIR="${TAGEER_DIR:-$HOME/tageer-api}"
PORT="${PORT:-8099}"
BASE_URL="${BASE_URL:-https://ahmedabouelezz22.github.io}"

command -v node >/dev/null || { echo "✗ Node غير مثبت على السيرفر. ثبّت Node 20+ ثم أعد الأمر."; exit 1; }
NODE_MAJOR=$(node -p 'process.versions.node.split(".")[0]')
[ "$NODE_MAJOR" -ge 20 ] || { echo "✗ نسخة Node قديمة ($(node -v)). المطلوب 20 أو أحدث."; exit 1; }

umask 077
mkdir -p "$APP_DIR/data"
APP_DIR=$(cd "$APP_DIR" && pwd -P)
echo "→ تحميل ملفات الخدمة في $APP_DIR"
curl -fsSL "$BASE_URL/tageer-api.mjs" -o "$APP_DIR/api.new.mjs"
node --check "$APP_DIR/api.new.mjs" || { echo "✗ الملف المحمَّل غير سليم. النسخة الحالية لم تتغير."; exit 1; }

if [ ! -s "$APP_DIR/data/code.txt" ]; then
  node -e "const c=require('crypto'),a='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';console.log(Array.from({length:10},()=>a[c.randomInt(a.length)]).join(''))" > "$APP_DIR/data/code.txt"
fi
chmod 600 "$APP_DIR/data/code.txt"
CODE=$(cat "$APP_DIR/data/code.txt")

# إيقاف النسخة القديمة من نفس المجلد فقط (أي خدمة Node أخرى لا تُمس)
OLD=""
for pid in $(pgrep -f 'node .*api\.mjs' || true); do
  [ "$(readlink "/proc/$pid/cwd" 2>/dev/null || true)" = "$APP_DIR" ] && OLD="$OLD $pid"
done
if [ -n "$OLD" ]; then
  echo "→ إيقاف النسخة القديمة"
  kill $OLD 2>/dev/null || true
  for _ in $(seq 25); do kill -0 $OLD 2>/dev/null || break; sleep 0.2; done
fi
mv "$APP_DIR/api.new.mjs" "$APP_DIR/api.mjs"

echo "→ تشغيل الخدمة على المنفذ $PORT"
cd "$APP_DIR"
PORT="$PORT" TAGEER_DATA="$APP_DIR/data" nohup node api.mjs > "$APP_DIR/api.log" 2>&1 &
NEW=$!
sleep 1.5

# العملية الجديدة نفسها لازم تكون شغالة: لا يكفي رد من نسخة قديمة على نفس المنفذ
if kill -0 "$NEW" 2>/dev/null && curl -fsS "http://127.0.0.1:$PORT/api/health" >/dev/null 2>&1; then
  echo "✓ الخدمة شغالة: http://127.0.0.1:$PORT/api/health"
else
  echo "✗ الخدمة لم تعمل. راجع السجل: $APP_DIR/api.log"; tail -n 5 "$APP_DIR/api.log" || true; exit 1
fi

echo
echo "كود الدخول للسجل: $CODE"
echo "(محفوظ في $APP_DIR/data/code.txt — لا تشاركه إلا مع من تثق به)"
if [ "${#CODE}" -lt 8 ]; then
  echo "⚠ الكود الحالي قصير ويسهل تخمينه. لتغييره: احذف data/code.txt وأعد تشغيل هذا الأمر (سيخرج كل من سبق دخوله)."
fi
echo "نسخة احتياطية يومية في $APP_DIR/data/backups — انسخها دوريًا إلى مكان آخر."
echo "⚠ الخدمة لا تعود وحدها بعد إعادة تشغيل السيرفر: أعد هذا الأمر، أو أضفها إلى systemd."
echo
echo "الخطوة الأخيرة للوصول من الموقع: لازم منفذ مفتوح + HTTPS."
echo "  • افتح المنفذ $PORT (أو 80/8443 لشهادة مجانية) في Oracle Security List وفي جدار السيرفر."
echo "  • أو استخدم نفق HTTPS مؤقت بدون حساب:  ssh -R 80:localhost:$PORT nokey@localhost.run"
echo "وبعدها ضع عنوان الـAPI في config.js بالموقع ليقرأ منه كل الأطراف."
