#!/usr/bin/env bash
# Bật nhanh Cờ Tỷ Phú Hà Nội:
#   1. Cài thư viện nếu thiếu
#   2. Chạy server game
#   3. Mở đường hầm Cloudflare để bạn bè ở xa vào được (nếu đã cài cloudflared)
#   4. Mở trình duyệt
# Chỉ chơi trong mạng nhà, không mở đường hầm:  ./choi-game.sh --lan
cd "$(dirname "$(readlink -f "$0")")" || exit 1
PORT="${PORT:-3000}"
URL="http://localhost:$PORT"
LOG_DIR="${TMPDIR:-/tmp}/cotyphu-$USER"
mkdir -p "$LOG_DIR"
USE_TUNNEL=1
[ "$1" = "--lan" ] && USE_TUNNEL=0

PIDS=()
cleanup() {
  for p in "${PIDS[@]}"; do kill "$p" 2>/dev/null; done
}
trap cleanup EXIT
trap 'echo; echo "👋 Đã tắt game. Hẹn gặp lại!"; exit 0' INT TERM HUP

pause_exit() { echo; read -r -p "Nhấn Enter để đóng..." _; exit 1; }
is_up() { curl -s --noproxy '*' -o /dev/null --max-time 2 "$URL"; }

# ----- 1. Kiểm tra Node & thư viện -----
if ! command -v node >/dev/null 2>&1; then
  echo "❌ Chưa cài Node.js. Cài bằng lệnh:"
  echo "   sudo apt update && sudo apt install -y nodejs npm"
  pause_exit
fi
if [ ! -d node_modules ]; then
  echo "📦 Lần đầu chạy, đang cài thư viện..."
  npm install --no-audit --no-fund || pause_exit
fi

# ----- 2. Chạy server -----
if is_up; then
  echo "✅ Server game đã chạy sẵn ở $URL"
else
  echo "🎲 Đang bật server game..."
  PORT="$PORT" node server.js > "$LOG_DIR/server.log" 2>&1 &
  PIDS+=($!)
  for _ in $(seq 1 40); do is_up && break; sleep 0.25; done
  if ! is_up; then
    echo "❌ Server không bật được. Nhật ký lỗi:"
    tail -n 20 "$LOG_DIR/server.log"
    pause_exit
  fi
fi

# ----- 3. Đường hầm Cloudflare -----
PUBLIC_URL=""
if [ "$USE_TUNNEL" = 1 ]; then
  if command -v cloudflared >/dev/null 2>&1; then
    echo "🌏 Đang mở đường hầm cho bạn bè ở xa (mất khoảng 5–15 giây)..."
    for attempt in 1 2 3; do
      cloudflared tunnel --no-autoupdate --url "$URL" > "$LOG_DIR/tunnel.log" 2>&1 &
      TUNNEL_PID=$!
      for _ in $(seq 1 60); do
        PUBLIC_URL="$(grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' "$LOG_DIR/tunnel.log" | grep -v '^https://api\.' | head -n 1)"
        [ -n "$PUBLIC_URL" ] && break
        kill -0 "$TUNNEL_PID" 2>/dev/null || break # cloudflared đã thoát vì lỗi
        sleep 0.5
      done
      if [ -n "$PUBLIC_URL" ]; then
        PIDS+=("$TUNNEL_PID")
        # Tên miền mới cần vài giây mới truy cập được, đợi trước khi mở trình duyệt
        echo "   Đã có link, đợi link hoạt động..."
        for _ in $(seq 1 30); do
          curl -s -o /dev/null --max-time 5 "$PUBLIC_URL" && break
          sleep 2
        done
        break
      fi
      kill "$TUNNEL_PID" 2>/dev/null
      if [ "$attempt" -lt 3 ]; then
        echo "   Chưa được, thử lại lần $((attempt + 1))/3 sau $((attempt * 5)) giây..."
        sleep $((attempt * 5))
      fi
    done
    if [ -z "$PUBLIC_URL" ]; then
      echo "⚠️  Không mở được đường hầm (mạng công ty có thể chặn). Vẫn chơi được trong mạng nội bộ."
      echo "   Chi tiết lỗi:"
      tail -n 5 "$LOG_DIR/tunnel.log" | sed 's/^/   /'
    fi
  else
    echo "ℹ️  Chưa cài cloudflared nên chỉ chơi được trong mạng nội bộ."
  fi
fi

# ----- 4. Mở trình duyệt & in link -----
LAN_IP="$(hostname -I 2>/dev/null | awk '{print $1}')"
OPEN_URL="${PUBLIC_URL:-$URL}"
xdg-open "$OPEN_URL" >/dev/null 2>&1 &

echo
echo "╔══════════════════════════════════════════════════════════════╗"
echo "   🎲 CỜ TỶ PHÚ HÀ NỘI ĐÃ SẴN SÀNG"
echo
if [ -n "$PUBLIC_URL" ]; then
  echo "   🌏 Link cho bạn bè ở xa:"
  echo "      $PUBLIC_URL"
  echo
fi
echo "   💻 Trên máy này:       $URL"
[ -n "$LAN_IP" ] && echo "   📶 Bạn bè cùng Wi-Fi:  http://$LAN_IP:$PORT"
echo
echo "   Cách chơi: mở link, bấm 'Tạo phòng mới', rồi copy link phòng"
echo "   gửi cho bạn bè qua Zalo / Messenger."
if [ -n "$PUBLIC_URL" ]; then
  echo "   (Tạo phòng từ link 🌏 thì link phòng gửi đi được cho người ở xa.)"
fi
echo
echo "   Tắt game: nhấn Ctrl+C hoặc đóng cửa sổ này."
echo "╚══════════════════════════════════════════════════════════════╝"
echo

# Giữ chạy cho tới khi người dùng tắt hoặc một tiến trình bị dừng
if [ "${#PIDS[@]}" -gt 0 ]; then
  wait -n "${PIDS[@]}"
  echo "⚠️  Server hoặc đường hầm vừa bị dừng. Nhật ký ở $LOG_DIR"
  pause_exit
else
  echo "(Server đã chạy từ trước, cửa sổ này có thể đóng.)"
fi
