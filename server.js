const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');
const game = require('./game');
const bot = require('./bot');
const demo = require('./demo');

const app = express();
const server = http.createServer(app);
const io = new Server(server);
const PORT = process.env.PORT || 3000;
const PUBLIC = path.join(__dirname, 'public');

// Giao diện (html, js, css) luôn hỏi lại server có bản mới không (no-cache + ETag, không đổi thì chỉ trả 304 rất nhẹ).
// Không có dòng này trình duyệt có thể tự dùng bản cũ đã lưu, sửa game xong người chơi vẫn thấy giao diện cũ.
app.use(express.static(PUBLIC, {
  setHeaders(res, file) {
    if (/\.(html|js|css)$/.test(file)) res.setHeader('Cache-Control', 'no-cache');
  },
}));
// Thư viện 3D (three.js) cho bàn cờ 3D
const THREE_DIR = path.join(__dirname, 'node_modules', 'three');
app.use('/vendor/three/build', express.static(path.join(THREE_DIR, 'build')));
app.use('/vendor/three/addons', express.static(path.join(THREE_DIR, 'examples', 'jsm')));
app.get('/room/:id', (req, res) => res.sendFile(path.join(PUBLIC, 'index.html')));
app.get('/api/demo-list', (req, res) => res.json(demo.list()));

// ---------- Đường hầm Cloudflare: link công khai cho bạn bè ở xa ----------
// Bật khi chạy với biến môi trường TUNNEL=1 (choi-game.bat tự đặt) và máy đã cài cloudflared.
// Link dạng https://....trycloudflare.com, đổi mỗi lần bật lại server.
const tunnel = { state: process.env.TUNNEL === '1' ? 'starting' : 'off', url: null, child: null };

function findCloudflared() {
  const candidates = [
    path.join(__dirname, 'runtime', 'cloudflared.exe'), // bản chạy liền đi kèm thư mục game (máy chưa cài)
    path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'cloudflared', 'cloudflared.exe'),
    path.join(process.env.ProgramFiles || 'C:\\Program Files', 'cloudflared', 'cloudflared.exe'),
    path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Links', 'cloudflared.exe'),
  ];
  return candidates.find((p) => p && fs.existsSync(p)) || 'cloudflared';
}

function startTunnel(attempt = 1) {
  if (tunnel.state === 'off') return;
  const child = spawn(findCloudflared(), ['tunnel', '--no-autoupdate', '--url', `http://localhost:${PORT}`], {
    stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true,
  });
  tunnel.child = child;
  const onData = (buf) => {
    if (tunnel.url) return;
    const urls = String(buf).match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/g) || [];
    const url = urls.find((u) => u !== 'https://api.trycloudflare.com');
    if (url) {
      Object.assign(tunnel, { url, state: 'ready' });
      console.log(`🌏 Link cho bạn bè ở xa: ${url}  (tạo phòng xong, link phòng hiện trong phòng chờ)`);
    }
  };
  child.stdout.on('data', onData);
  child.stderr.on('data', onData);
  child.on('error', (err) => {
    if (err.code === 'ENOENT') {
      tunnel.state = 'missing';
      console.log('ℹ️  Chưa cài cloudflared nên chỉ chơi được cùng Wi-Fi.');
    } else console.error('cloudflared lỗi:', err.message);
  });
  child.on('exit', (code) => {
    if (tunnel.child !== child || tunnel.state === 'missing' || tunnel.state === 'off') return;
    Object.assign(tunnel, { url: null, state: attempt < 3 ? 'starting' : 'failed', child: null });
    console.log(`⚠️  Đường hầm cloudflared tắt (mã ${code}).${attempt < 3 ? ' Thử lại sau 10 giây...' : ' Chỉ chơi được cùng Wi-Fi.'}`);
    if (attempt < 3) setTimeout(() => startTunnel(attempt + 1), 10000);
  });
}

function stopTunnel() {
  const { child } = tunnel;
  tunnel.state = 'off';
  if (child && !child.killed) child.kill();
}
['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK'].forEach((sig) => process.on(sig, () => { stopTunnel(); process.exit(0); }));
process.on('exit', stopTunnel);

// Link mời cho phòng chờ: link công khai (nếu có đường hầm) + địa chỉ mạng nhà (LAN).
// IP mạng nhà chỉ trả cho trình duyệt mở trên chính máy này, không trả cho khách vào qua đường hầm.
app.get('/api/share', (req, res) => {
  const from = req.socket.remoteAddress || '';
  const viaTunnel = req.headers['cf-connecting-ip'] || req.headers['cf-ray'] || req.headers['x-forwarded-for'];
  const local = !viaTunnel && ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(from);
  let lan = [];
  if (local) {
    const rank = (ip) => (ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : 2);
    lan = Object.values(os.networkInterfaces()).flat()
      .filter((i) => i && i.family === 'IPv4' && !i.internal && !i.address.startsWith('169.254.'))
      .map((i) => i.address)
      .sort((a, b) => rank(a) - rank(b));
  }
  res.json({ public: tunnel.url, tunnel: tunnel.state, lan, port: Number(PORT) });
});

const rooms = new Map();
const LOBBY_GRACE_MS = 45 * 1000; // rớt mạng ở phòng chờ quá 45s thì mất chỗ
const ROOM_IDLE_MS = 3 * 60 * 60 * 1000; // phòng không ai online 3 tiếng thì xoá

function broadcast(room) {
  room.lastActive = Date.now();
  io.to(room.id).emit('state', game.publicState(room));
}

io.on('connection', (socket) => {
  const reply = (cb, data) => typeof cb === 'function' && cb(data);
  const guard = (cb, fn) => {
    try {
      fn();
    } catch (err) {
      if (err instanceof game.GameError) reply(cb, { error: err.message });
      else {
        console.error(err);
        reply(cb, { error: 'Có lỗi xảy ra trên server.' });
      }
    }
  };

  socket.on('createRoom', (_, cb) => {
    let id;
    do id = game.randomId(6); while (rooms.has(id));
    rooms.set(id, game.newRoom(id));
    reply(cb, { roomId: id });
  });

  // Phòng demo thử tính năng (trang /demo-test.html): ván dựng sẵn theo kịch bản, trả token để vào thẳng
  socket.on('createDemo', ({ scenario } = {}, cb) => guard(cb, () => {
    let id;
    do id = game.randomId(6); while (rooms.has(id));
    const { room, token } = demo.createDemo(id, String(scenario || ''));
    rooms.set(id, room);
    reply(cb, { roomId: id, token });
  }));

  // Vào phòng: nếu có token cũ thì nhận lại chỗ, không thì xem như khán giả cho tới khi đăng ký tên.
  socket.on('joinRoom', ({ roomId, token } = {}, cb) => guard(cb, () => {
    const room = rooms.get(String(roomId || '').toUpperCase());
    if (!room) return reply(cb, { error: 'Phòng không tồn tại hoặc đã bị xoá.' });
    socket.join(room.id);
    socket.data.roomId = room.id;
    const p = token && room.players.find((x) => x.token === token);
    if (p) {
      p.connected = true;
      p.disconnectedAt = null; // vào lại: lấy lại quyền điều khiển từ bot chơi thay
      p.socketId = socket.id;
      socket.data.playerId = p.id;
      reply(cb, { playerId: p.id });
    } else {
      reply(cb, { playerId: null });
    }
    broadcast(room);
  }));

  socket.on('register', ({ name, color, shape } = {}, cb) => guard(cb, () => {
    const room = rooms.get(socket.data.roomId);
    if (!room) return reply(cb, { error: 'Phòng không tồn tại.' });
    if (socket.data.playerId) return reply(cb, { error: 'Bạn đã ở trong phòng rồi.' });
    const p = game.addPlayer(room, { name, color, shape });
    p.socketId = socket.id;
    socket.data.playerId = p.id;
    reply(cb, { playerId: p.id, token: p.token });
    broadcast(room);
  }));

  socket.on('action', (msg, cb) => guard(cb, () => {
    const room = rooms.get(socket.data.roomId);
    if (!room || !socket.data.playerId) return reply(cb, { error: 'Bạn chưa vào phòng.' });
    game.handleAction(room, socket.data.playerId, msg);
    if (msg && msg.type === 'leave') socket.data.playerId = null;
    reply(cb, { ok: true });
    broadcast(room);
  }));

  socket.on('disconnect', () => {
    const room = rooms.get(socket.data.roomId);
    if (!room) return;
    const p = room.players.find((x) => x.id === socket.data.playerId);
    if (!p || p.socketId !== socket.id) return;
    p.connected = false;
    p.disconnectedAt = Date.now();
    broadcast(room);
    // Quá 30 giây chưa vào lại thì bot chơi thay: báo cho cả phòng thấy dấu "máy chơi hộ"
    setTimeout(() => {
      if (!p.connected && rooms.get(room.id) === room) broadcast(room);
    }, game.AWAY_AUTO_MS + 200);
    if (room.phase === 'lobby') {
      setTimeout(() => {
        if (!p.connected && room.phase === 'lobby' && room.players.includes(p)) {
          game.removePlayer(room, p.id);
          broadcast(room);
        }
      }, LOBBY_GRACE_MS);
    }
  });
});

// Đồng hồ: kết thúc đấu giá, hết giờ lượt, hết giờ ván
setInterval(() => {
  const now = Date.now();
  for (const room of rooms.values()) {
    try {
      if (game.tick(room, now)) broadcast(room);
    } catch (err) {
      console.error(err);
    }
  }
}, 1000).unref();

// Bot chơi: chỉ chạy khi còn ít nhất 1 người thật đang online trong phòng (đóng tab là bot nghỉ)
setInterval(() => {
  const now = Date.now();
  for (const room of rooms.values()) {
    if (!room.players.some((p) => p.isBot)) continue;
    if (!room.players.some((p) => !p.isBot && p.connected)) continue;
    try {
      if (bot.step(room, now)) broadcast(room);
    } catch (err) {
      console.error(err);
    }
  }
}, 250).unref();

setInterval(() => {
  const now = Date.now();
  for (const [id, room] of rooms) {
    const anyone = room.players.some((p) => p.connected && !p.isBot) || (io.sockets.adapter.rooms.get(id)?.size || 0) > 0;
    if (!anyone && now - room.lastActive > ROOM_IDLE_MS) rooms.delete(id);
  }
}, 10 * 60 * 1000).unref();

server.listen(PORT, () => {
  console.log(`🎲 Cờ tỷ phú Hà Nội đang chạy tại http://localhost:${PORT}`);
  if (tunnel.state === 'starting') {
    console.log('🌏 Đang mở đường hầm cho bạn bè ở xa (mất khoảng 5–15 giây)...');
    startTunnel();
  }
});
