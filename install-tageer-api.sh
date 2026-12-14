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

mkdir -p "$APP_DIR/data"
echo "→ تحميل ملفات الخدمة في $APP_DIR"
curl -fsSL "$BASE_URL/tageer-api.mjs" -o "$APP_DIR/api.mjs"

if [ ! -f "$APP_DIR/data/code.txt" ]; then
  node -e "console.log(String(Math.floor(100000+Math.random()*900000)))" > "$APP_DIR/data/code.txt"
  chmod 600 "$APP_DIR/data/code.txt"
fi
CODE=$(cat "$APP_DIR/data/code.txt")

# إيقاف نسخة قديمة إن وجدت (الخدمة نفسها فقط)
pkill -f "$APP_DIR/api.mjs" 2>/dev/null || true

echo "→ تشغيل الخدمة على المنفذ $PORT"
cd "$APP_DIR"
PORT="$PORT" TAGEER_DATA="$APP_DIR/data" nohup node api.mjs > "$APP_DIR/api.log" 2>&1 &
sleep 1.5

if curl -fsS "http://127.0.0.1:$PORT/api/health" >/dev/null 2>&1; then
  echo "✓ الخدمة شغالة: http://127.0.0.1:$PORT/api/health"
else
  echo "✗ الخدمة لم تستجب. راجع السجل: $APP_DIR/api.log"; exit 1
fi

echo
echo "كود الدخول للسجل: $CODE"
echo "(محفوظ في $APP_DIR/data/code.txt — لا تشاركه إلا مع من تثق به)"
echo
echo "الخطوة الأخيرة للوصول من الموقع: لازم منفذ مفتوح + HTTPS."
echo "  • افتح المنفذ $PORT (أو 80/8443 لشهادة مجانية) في Oracle Security List وفي جدار السيرفر."
echo "  • أو استخدم نفق HTTPS مؤقت بدون حساب:  ssh -R 80:localhost:$PORT nokey@localhost.run"
echo "وبعدها ضع عنوان الـAPI في إعداد الموقع ليقرأ منه كل الأطراف."
