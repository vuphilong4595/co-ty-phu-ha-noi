// Bàn cờ 3D (three.js). Chỉ là lớp hiển thị: đọc trạng thái ván từ client.js, không đụng tới luật chơi.
// client.js gọi Board3D.update(state, me) mỗi khi có trạng thái mới, và Board3D.onTileClick(idx) khi bấm vào ô.
import * as THREE from 'three';

const api = { ok: false, onTileClick: null, update() {}, setActive() {} };
window.Board3D = api;

const GD = window.GameData;
const { BOARD, GROUPS } = GD;
const FONT = '"Be Vietnam Pro", system-ui, sans-serif';
const EMOJI = '"Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
const PAPER = '#fffaf0';
const INK = '#2b2118';
const MUTED = '#7a6a58';
const LINE = '#3b2f25';

// Kích thước (đơn vị 3D): ô góc 1.6×1.6, ô cạnh 1×1.6, mỗi cạnh 9 ô
const CORNER = 1.6;
const SIDE_W = 1;
const HALF = (2 * CORNER + 9 * SIDE_W) / 2;
const TILE_H = 0.26;
const GAP = 0.06;
// Hai góc nhìn cố định, tự chọn theo cỡ màn hình:
// - diagonal: nhìn chéo, ô Xuất phát ở dưới cùng (màn ngang, máy tính)
// - straight: nhìn thẳng từ phía Xuất phát, bàn rộng hết khung (màn dọc, điện thoại)
// az = hướng nhìn quanh bàn, el = độ nghiêng nhìn xuống (cao hơn thì chữ trên ô đỡ bị dẹt)
const VIEWS = {
  diagonal: { az: Math.PI / 4, el: THREE.MathUtils.degToRad(56), lead: 0.6 },
  straight: { az: 0, el: THREE.MathUtils.degToRad(74), lead: 0.4 },
};
const view = { name: 'diagonal', ...VIEWS.diagonal };
const FAR_DIR = new THREE.Vector3(); // hướng ra xa người xem
const NEAR_DIR = new THREE.Vector3();
const RIGHT_DIR = new THREE.Vector3();
const DICE_SPOT = new THREE.Vector3(); // xúc xắc lăn ở phía xa của giữa bàn
function setDirs(az) {
  FAR_DIR.set(-Math.sin(az), 0, -Math.cos(az));
  NEAR_DIR.copy(FAR_DIR).negate();
  RIGHT_DIR.set(Math.cos(az), 0, -Math.sin(az));
  DICE_SPOT.copy(FAR_DIR).multiplyScalar(2.4);
}
setDirs(view.az);

const shortName = (n) => n.replace(/^(Phố|Đường|Ngõ) /, (m, w) => (w === 'Ngõ' ? 'Ngõ ' : ''));
const ease = (t) => 1 - (1 - t) ** 3;

// ---------- Hình (public/assets, tạo bằng tools/xu_ly_hinh.py). Chưa tải xong thì tạm dùng emoji ----------
const ASSET_DIR = '/assets/';
const ICON_IMAGES = {
  '🍀': 'icon_chance', '🏮': 'icon_chest', '🚆': 'icon_rail', '⚡': 'icon_electric',
  '💧': 'icon_water', '📸': 'icon_camera', '\u{1F17F}': 'icon_parking',
};
const CORNER_IMAGES = { go: 'corner_go', jail: 'corner_jail', free: 'corner_free', gotojail: 'corner_gotojail' };
// Trang trí 4 ô góc trên bàn 3D: 'model' = mô hình khối dựng bằng code, 'standee' = hình tách nền dựng đứng,
// 'none' = chỉ vẽ hình phẳng trên mặt ô như trước
const CORNER_DECOR = 'model';
const STANDEE_IMAGES = { go: 'standee_go', jail: 'standee_jail', free: 'standee_free', gotojail: 'standee_gotojail' };
const DECORATED = new Set(); // các ô góc đã có mô hình / hình đứng → mặt ô chỉ còn tên
const images = {}; // tên → <img> đã tải xong
const iconImage = (sq) => images[ICON_IMAGES[(sq.icon || '').replace(/️/g, '')]];

function loadImages(names, onLoad) {
  for (const name of names) {
    const img = new Image();
    img.onload = () => {
      // Màu nền của hình (lấy ở góc) để tô phần ô góc còn trống sau khi xoay hình
      const c = document.createElement('canvas');
      c.width = 4;
      c.height = 4;
      const cx = c.getContext('2d');
      cx.drawImage(img, 0, 0, 4, 4, 0, 0, 4, 4);
      const [r, g, b] = cx.getImageData(1, 1, 1, 1).data;
      img.bgColor = `rgb(${r}, ${g}, ${b})`;
      images[name] = img;
      onLoad(name);
    };
    img.onerror = () => console.warn('Không tải được hình', name);
    img.src = `${ASSET_DIR}${name}.webp`;
  }
}

// ---------- Vị trí từng ô ----------
// x sang phải, z về phía người xem. Ô 0 (Xuất phát) ở góc (+,+), đi ngược chiều kim đồng hồ như bàn 2D.
// rotY quay ô sao cho mép ngoài (giá tiền) quay ra ngoài bàn, dải màu quay vào trong.
function tileInfo(i) {
  if (i % 10 === 0) {
    const c = HALF - CORNER / 2;
    const pos = { 0: [c, c], 10: [-c, c], 20: [-c, -c], 30: [c, -c] }[i];
    return { x: pos[0], z: pos[1], rotY: 0, w: CORNER, d: CORNER, corner: true };
  }
  const k = (i % 10) - 1;
  const off = HALF - CORNER - k * SIDE_W - SIDE_W / 2;
  const edge = HALF - CORNER / 2;
  if (i < 10) return { x: off, z: edge, rotY: 0, w: SIDE_W, d: CORNER };
  if (i < 20) return { x: -edge, z: off, rotY: -Math.PI / 2, w: SIDE_W, d: CORNER };
  if (i < 30) return { x: -off, z: -edge, rotY: Math.PI, w: SIDE_W, d: CORNER };
  return { x: edge, z: -off, rotY: Math.PI / 2, w: SIDE_W, d: CORNER };
}

// Đổi toạ độ trong ô (lx sang ngang ô, lz về mép ngoài) ra toạ độ thế giới
function tileToWorld(info, lx, lz, out = new THREE.Vector3()) {
  const c = Math.cos(info.rotY);
  const s = Math.sin(info.rotY);
  return out.set(info.x + lx * c + lz * s, 0, info.z - lx * s + lz * c);
}

// ---------- Vẽ chữ lên canvas ----------
function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function wrapLines(ctx, text, maxW) {
  const lines = [];
  let cur = '';
  for (const word of text.split(' ')) {
    const test = cur ? `${cur} ${word}` : word;
    if (!cur || ctx.measureText(test).width <= maxW) cur = test;
    else { lines.push(cur); cur = word; }
  }
  if (cur) lines.push(cur);
  return lines;
}

// Thu nhỏ chữ cho tới khi vừa số dòng cho phép
function fitText(ctx, text, maxW, maxLines, size, weight) {
  let lines = [];
  for (; size >= 18; size -= 2) {
    ctx.font = `${weight} ${size}px ${FONT}`;
    lines = wrapLines(ctx, text, maxW);
    if (lines.length <= maxLines && lines.every((l) => ctx.measureText(l).width <= maxW)) break;
  }
  return { lines, size };
}

// halo: viền sáng quanh chữ (dùng trên nền màu pastel cho chữ không bị lẫn vào nền)
function drawLines(ctx, lines, size, cx, cy, halo = false) {
  const lh = size * 1.15;
  lines.forEach((l, k) => {
    const y = cy + (k - (lines.length - 1) / 2) * lh;
    if (halo) {
      ctx.save();
      ctx.lineJoin = 'round';
      ctx.lineWidth = Math.max(6, size * 0.16);
      ctx.strokeStyle = 'rgba(255, 255, 255, .85)';
      ctx.strokeText(l, cx, y);
      ctx.restore();
    }
    ctx.fillText(l, cx, y);
  });
}

// Pha màu: tint(c, t) = pha trắng t phần (pastel), shade(c, f) = tối đi còn f phần
function hexRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const tint = (hex, t) => `rgb(${hexRgb(hex).map((v) => Math.round(v + (255 - v) * t)).join(', ')})`;
const shade = (hex, f) => `rgb(${hexRgb(hex).map((v) => Math.round(v * f)).join(', ')})`;

function tileIcon(sq) {
  return sq.type === 'jail' ? '👮' : sq.icon || '';
}

// Ô cạnh: canvas 256×410, mép trên = phía trong bàn (dải màu luôn ở mép trong).
// Chữ và hình được xoay `rot` (bội số 90°) cho thẳng về phía người xem: rot 0/180 thì xếp dọc
// (hình trên, tên giữa, giá dưới), rot ±90 thì ô nằm ngang trên màn hình nên xếp ngang (hình trái, chữ phải).
// Nền chung cho cặp Điện lực / Nước sạch: chấm bi xanh thép trên nền xanh nhạt,
// dải sọc chéo xanh thép–trắng ở mép trong ô, CAO BẰNG dải màu khu của ô đất (84px + vạch 3px).
// Khớp với .cell.util ở bàn 2D.
const UTIL_BG = '#e6f0f5';
const UTIL_STEEL = '#5b7c99';
const BAND_H = 84; // cao dải màu khu / dải sọc ở mép trong ô (canvas 410px)
function drawUtilPattern(ctx, w, h) {
  ctx.fillStyle = UTIL_BG;
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = 'rgba(91, 124, 153, .22)';
  for (let y = BAND_H + 18, row = 0; y < h; y += 24, row++) {
    for (let x = row % 2 ? 24 : 12; x < w; x += 24) {
      ctx.beginPath();
      ctx.arc(x, y, 4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, w, BAND_H);
  ctx.clip();
  ctx.fillStyle = '#eef4f8';
  ctx.fillRect(0, 0, w, BAND_H);
  ctx.fillStyle = UTIL_STEEL;
  for (let x = -BAND_H - 20; x < w + BAND_H; x += 40) {
    ctx.beginPath();
    ctx.moveTo(x, BAND_H);
    ctx.lineTo(x + 20, BAND_H);
    ctx.lineTo(x + 20 + BAND_H, 0);
    ctx.lineTo(x + BAND_H, 0);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
  ctx.fillStyle = LINE;
  ctx.fillRect(0, BAND_H, w, 3);
}

// Nền chung cho 4 nhà ga: gạch lát sân ga (ô vuông xám kem xen nhau, có ron trắng),
// dải đường ray ở mép trong ô (cao bằng dải màu khu): nền đá dăm, tà vẹt gỗ, 2 thanh ray xám.
// Khớp với .cell.rail ở bàn 2D.
function drawRailPattern(ctx, w, h) {
  const T = 32; // cỡ viên gạch
  ctx.fillStyle = '#f6f4ef'; // ron
  ctx.fillRect(0, 0, w, h);
  for (let y = 0, r = 0; y < h; y += T, r++) {
    for (let x = 0, c = 0; x < w; x += T, c++) {
      ctx.fillStyle = (r + c) % 2 ? '#e3dfd6' : '#ece9e2';
      ctx.fillRect(x + 1.5, y + 1.5, T - 3, T - 3);
    }
  }
  ctx.fillStyle = '#cfc6b8'; // đá dăm
  ctx.fillRect(0, 0, w, BAND_H);
  ctx.fillStyle = '#8a5a33'; // tà vẹt
  for (let x = 6; x < w; x += 26) ctx.fillRect(x, 10, 12, BAND_H - 20);
  ctx.fillStyle = '#5d6670'; // 2 thanh ray
  ctx.fillRect(0, BAND_H * 0.3 - 4, w, 8);
  ctx.fillRect(0, BAND_H * 0.7 - 4, w, 8);
  ctx.fillStyle = 'rgba(255, 255, 255, .35)'; // ánh sáng trên mặt ray
  ctx.fillRect(0, BAND_H * 0.3 - 4, w, 2);
  ctx.fillRect(0, BAND_H * 0.7 - 4, w, 2);
  ctx.fillStyle = LINE;
  ctx.fillRect(0, BAND_H, w, 3);
}

// rentLabel: ô đã có chủ thì vẽ tiền thuê hiện tại ("Thuê …") thay cho giá mua
function drawSideTile(ctx, sq, owner, mortgaged, rot = 0, rentLabel = null, blackout = false) {
  const w = 256;
  const h = 410;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = PAPER;
  ctx.fillRect(0, 0, w, h);
  const isProp = sq.type === 'prop';
  // ô có dải ở mép trong: dải màu khu (đất), dải sọc (Điện lực / Nước sạch), dải đường ray (4 nhà ga)
  const banded = isProp || sq.type === 'util' || sq.type === 'rail';
  const top = banded ? BAND_H + 3 : 0; // phần dưới dải là chỗ cho chữ và hình
  if (isProp) {
    // Ô đất phủ kín màu pastel của khu; dải mép trong (chỗ đặt nhà) cùng màu, đậm hơn một chút
    const gc = GROUPS[sq.group].color;
    ctx.fillStyle = tint(gc, 0.58);
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = tint(gc, 0.3);
    ctx.fillRect(0, 0, w, BAND_H);
    ctx.fillStyle = 'rgba(43, 33, 24, .35)';
    ctx.fillRect(0, BAND_H, w, 3);
  } else if (sq.type === 'util') drawUtilPattern(ctx, w, h);
  else if (sq.type === 'rail') drawRailPattern(ctx, w, h);
  const quarter = ((Math.round(rot / (Math.PI / 2)) % 4) + 4) % 4;
  const landscape = quarter % 2 === 1;
  const bw = landscape ? h - top : w; // khung chữ sau khi xoay
  const bh = landscape ? w : h - top;
  const price = rentLabel || (sq.price ? String(sq.price) : sq.amount ? `-${sq.amount}` : '');
  // Ô có hình biểu tượng: Vận may, Cơ hội, thuế... Ga, Điện lực, Nước sạch không có (đã có công trình + nền hoa văn)
  const hasIcon = !banded;
  const img = hasIcon && iconImage(sq);
  const drawIcon = (x, y, s) => {
    if (img) ctx.drawImage(img, x - s / 2, y - s / 2, s, s);
    else if (!isProp) {
      ctx.font = `${Math.round(s * 0.62)}px ${EMOJI}`;
      ctx.fillStyle = INK;
      ctx.fillText(tileIcon(sq), x, y);
    }
  };
  ctx.save();
  ctx.translate(w / 2, (top + h) / 2);
  ctx.rotate(quarter * (Math.PI / 2));
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const y0 = -bh / 2;
  // Ô đất nền pastel: chữ tên màu tối có viền sáng, giá màu đậm cùng tông khu (có viền sáng) cho khỏi lẫn.
  // Ô đã có chủ: thay giá mua bằng tiền thuê hiện tại ("Thuê …", đỏ đậm), co chữ cho vừa bề ngang ô.
  const priceColor = rentLabel ? '#a61b29' : isProp ? shade(GROUPS[sq.group].color, 0.42) : MUTED;
  const drawPrice = (x, y, maxW) => {
    let fs = 46;
    ctx.font = `800 ${fs}px ${FONT}`;
    while (fs > 26 && ctx.measureText(price).width > maxW) ctx.font = `800 ${(fs -= 2)}px ${FONT}`;
    if (isProp || rentLabel) {
      ctx.save();
      ctx.lineJoin = 'round';
      ctx.lineWidth = 7;
      ctx.strokeStyle = 'rgba(255, 255, 255, .85)';
      ctx.strokeText(price, x, y);
      ctx.restore();
    }
    ctx.fillStyle = priceColor;
    ctx.fillText(price, x, y);
  };
  if (!landscape) {
    // Xếp dọc: chữ to hết cỡ ô cho được (điện thoại xem ô rất nhỏ): ô đất 3 dòng, ô có hình 2 dòng
    if (hasIcon) drawIcon(0, y0 + 126, 164);
    ctx.fillStyle = INK;
    const { lines, size } = fitText(ctx, shortName(sq.name), bw - 18, hasIcon ? 2 : 3, 58, 800);
    drawLines(ctx, lines, size, 0, y0 + (banded ? 125 : 272), isProp);
    if (price) drawPrice(0, y0 + (banded ? 295 : 382), bw - 16);
  } else {
    // Xếp ngang: ô có hình thì hình bên trái, chữ bên phải; ô đất thì tên trên, giá dưới
    const textX = hasIcon ? 70 : 0;
    const textW = hasIcon ? bw - 170 : bw - 24;
    if (hasIcon) drawIcon(-bw / 2 + 80, 0, 140);
    ctx.fillStyle = INK;
    const { lines, size } = fitText(ctx, shortName(sq.name), textW, 2, 58, 800);
    drawLines(ctx, lines, size, textX, price ? -28 : 0, isProp);
    if (price) drawPrice(textX, 78, textW);
  }
  if (mortgaged || blackout) {
    // Cắm sổ: phủ xám. Mất điện (thẻ Cắt điện): phủ tối xanh đêm, chữ vàng "MẤT ĐIỆN". Có cả hai thì ghi cả hai.
    ctx.restore();
    ctx.fillStyle = blackout ? 'rgba(12, 16, 40, .66)' : 'rgba(90, 90, 90, .55)';
    ctx.fillRect(0, 0, w, h);
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate(quarter * (Math.PI / 2));
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 6;
    ctx.strokeStyle = INK;
    const labels = [];
    if (blackout) labels.push([`⚡ MẤT ĐIỆN · ${blackout}`, '#ffd84a']);
    if (mortgaged) labels.push(['CẮM SỔ', '#fff']);
    labels.forEach(([text, color], k) => {
      const y = (k - (labels.length - 1) / 2) * 48;
      let fs = 36;
      ctx.font = `800 ${fs}px ${FONT}`;
      while (fs > 22 && ctx.measureText(text).width > (landscape ? h - 20 : w - 16)) ctx.font = `800 ${(fs -= 2)}px ${FONT}`;
      ctx.strokeText(text, 0, y);
      ctx.fillStyle = color;
      ctx.fillText(text, 0, y);
    });
  }
  ctx.restore();
  // Chủ đất không còn tô viền ô: hiện bằng cờ / nhà màu chủ dựng trên ô (buildProperty)
  ctx.lineWidth = 4;
  ctx.strokeStyle = LINE;
  ctx.strokeRect(2, 2, w - 4, h - 4);
}

const CORNER_STYLE = {
  go: { bg: '#fff1c2', sub: `Nhận ${GD.GO_SALARY} ${GD.CURRENCY}` },
  jail: { bg: '#e6ecfb', sub: 'Đi ngang: ghé thăm' },
  free: { bg: '#e2f4e2', sub: 'Chở đi đâu cũng được' },
  gotojail: { bg: '#fde0e0', sub: 'Bị tuýt còi!' },
};

// Ô góc: chữ xoay 45° cho thẳng với góc nhìn chéo của camera
function drawCornerTile(ctx, sq) {
  const s = 410;
  if (DECORATED.has(sq.type)) {
    // Có mô hình / hình đứng trên ô: mặt ô chỉ còn màu nền + tên ô to ở mép gần người xem (mô hình ở phía xa)
    const style = CORNER_STYLE[sq.type] || { bg: PAPER, sub: '' };
    ctx.fillStyle = style.bg;
    ctx.fillRect(0, 0, s, s);
    ctx.save();
    ctx.translate(s / 2, s / 2);
    ctx.rotate(-view.az); // chữ thẳng theo góc nhìn
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = INK;
    const { lines, size: fs } = fitText(ctx, sq.name, 300, 2, 56, 800);
    drawLines(ctx, lines, fs, 0, 95);
    ctx.font = `600 26px ${FONT}`;
    ctx.fillStyle = MUTED;
    ctx.fillText(style.sub, 0, 95 + fs * 0.6 * lines.length + 20);
    ctx.restore();
    ctx.lineWidth = 4;
    ctx.strokeStyle = LINE;
    ctx.strokeRect(2, 2, s - 4, s - 4);
    return;
  }
  const img = images[CORNER_IMAGES[sq.type]];
  if (img) {
    // Có hình: hình xoay 45° cho thẳng góc nhìn, tên ô trên nhãn kem ở mép gần người xem
    ctx.fillStyle = img.bgColor;
    ctx.fillRect(0, 0, s, s);
    ctx.save();
    ctx.translate(s / 2, s / 2);
    ctx.rotate(-view.az); // chữ thẳng theo góc nhìn
    const size = s * 0.98;
    ctx.drawImage(img, -size / 2, -size / 2 - 18, size, size);
    const { lines, size: fs } = fitText(ctx, sq.name, 300, 1, 40, 800);
    const tw = ctx.measureText(lines[0]).width;
    ctx.fillStyle = 'rgba(255, 250, 240, .88)';
    ctx.beginPath();
    ctx.roundRect(-tw / 2 - 16, 118 - fs * 0.75, tw + 32, fs * 1.5, 14);
    ctx.fill();
    ctx.fillStyle = INK;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(lines[0], 0, 118);
    ctx.restore();
    ctx.lineWidth = 4;
    ctx.strokeStyle = LINE;
    ctx.strokeRect(2, 2, s - 4, s - 4);
    return;
  }
  const style = CORNER_STYLE[sq.type] || { bg: PAPER, sub: '' };
  ctx.clearRect(0, 0, s, s);
  ctx.fillStyle = style.bg;
  ctx.fillRect(0, 0, s, s);
  ctx.save();
  ctx.translate(s / 2, s / 2);
  ctx.rotate(-view.az); // chữ thẳng theo góc nhìn
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `120px ${EMOJI}`;
  ctx.fillText(tileIcon(sq), 0, -70);
  ctx.fillStyle = INK;
  const { lines, size } = fitText(ctx, sq.name, 300, 2, 46, 800);
  drawLines(ctx, lines, size, 0, 45);
  ctx.font = `600 28px ${FONT}`;
  ctx.fillStyle = MUTED;
  ctx.fillText(style.sub, 0, 110);
  ctx.restore();
  ctx.lineWidth = 4;
  ctx.strokeStyle = LINE;
  ctx.strokeRect(2, 2, s - 4, s - 4);
}

function drawCenter(ctx, s) {
  const art = images.center;
  if (art) {
    ctx.drawImage(art, 0, 0, s, s); // Hồ Gươm
  } else {
    const g = ctx.createRadialGradient(s / 2, s / 2, s * 0.05, s / 2, s / 2, s * 0.72);
    g.addColorStop(0, '#e6f4dd');
    g.addColorStop(1, '#c6e0b8');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
  }
  ctx.lineWidth = 8;
  ctx.strokeStyle = 'rgba(59, 47, 37, .35)';
  ctx.strokeRect(24, 24, s - 48, s - 48);
  ctx.save();
  ctx.translate(s / 2, s / 2);
  ctx.rotate(-view.az); // chữ thẳng theo góc nhìn
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  if (art) {
    // Nhãn kem sau logo cho dễ đọc trên nền phố
    ctx.fillStyle = 'rgba(255, 250, 240, .82)';
    ctx.beginPath();
    ctx.roundRect(-225, -500, 450, 160, 48);
    ctx.fill();
  } else {
    // Chỗ lăn xúc xắc
    const diceY = -(DICE_SPOT.length() / (2 * HALF - 2 * CORNER)) * s;
    ctx.fillStyle = 'rgba(46, 110, 60, .18)';
    ctx.beginPath();
    ctx.ellipse(0, diceY, 150, 120, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // Logo phía xa
  // (logo nằm trong vùng còn rộng của hình thoi, không chạm chỗ xúc xắc lăn)
  ctx.font = `700 34px ${FONT}`;
  ctx.fillStyle = INK;
  ctx.fillText('C Ờ   T Ỷ   P H Ú', 0, -472);
  ctx.font = `800 96px ${FONT}`;
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#fff';
  ctx.strokeText('Hà Nội', -40, -398);
  ctx.fillStyle = '#c8102e';
  ctx.fillText('Hà Nội', -40, -398);
  if (images.token_turtle) ctx.drawImage(images.token_turtle, 125, -450, 96, 96);
  else {
    ctx.font = `80px ${EMOJI}`;
    ctx.fillText('🐢', 170, -402);
  }
  ctx.restore();
}

// ---------- Khởi tạo ----------
function init() {
  const wrap = document.querySelector('.board-wrap');
  if (!wrap) throw new Error('Không thấy .board-wrap');
  const box = document.createElement('div');
  box.className = 'board3d';
  wrap.prepend(box);

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  // Vẽ dư độ phân giải (ít nhất 1.5 lần) rồi thu nhỏ: chữ nhỏ trên ô nét hơn hẳn
  renderer.setPixelRatio(Math.min(2, Math.max(1.5, window.devicePixelRatio || 1)));
  renderer.setClearColor(0x000000, 0);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  box.appendChild(renderer.domElement);
  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  // Camera cố định (không xoay, không phóng to). Góc nhìn chọn trong VIEWS ở đầu file, theo hình dạng khung.
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 200);
  const VIEW_DIR = new THREE.Vector3();
  const VIEW_TARGET = new THREE.Vector3();
  function updateViewVectors() {
    VIEW_DIR.set(Math.cos(view.el) * Math.sin(view.az), Math.sin(view.el), Math.cos(view.el) * Math.cos(view.az));
    // Nhìn lệch về phía gần một chút: phần bàn gần người xem to hơn do phối cảnh, đẩy lên cho cân khung
    VIEW_TARGET.copy(NEAR_DIR).multiplyScalar(view.lead);
  }
  updateViewVectors();
  camera.position.copy(VIEW_TARGET).addScaledVector(VIEW_DIR, 26);
  camera.lookAt(VIEW_TARGET);

  const makeTexture = (canvas) => {
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = maxAniso;
    return t;
  };

  // Ánh sáng
  // Ánh sáng nền vừa phải + nắng xiên mạnh hơn: mặt ô sáng rõ, thành ô tối hơn cho nổi khối
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a7356, 1.5));
  const sun = new THREE.DirectionalLight(0xfff4e0, 2.1);
  sun.position.set(5, 14, 8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 40 });
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.02;
  scene.add(sun);

  // Đế bàn
  const base = new THREE.Mesh(
    new THREE.BoxGeometry(2 * HALF + 0.5, 0.5, 2 * HALF + 0.5),
    new THREE.MeshLambertMaterial({ color: 0x5a4330 }),
  );
  base.position.y = -0.25;
  base.receiveShadow = true;
  scene.add(base);

  // Giữa bàn
  const inner = 2 * HALF - 2 * CORNER;
  const centerCanvas = makeCanvas(1024, 1024);
  const centerCtx = centerCanvas.getContext('2d');
  drawCenter(centerCtx, 1024);
  const centerTex = makeTexture(centerCanvas);
  const center = new THREE.Mesh(new THREE.PlaneGeometry(inner - GAP, inner - GAP), new THREE.MeshLambertMaterial({ map: centerTex }));
  center.rotation.x = -Math.PI / 2;
  center.position.y = 0.02;
  center.receiveShadow = true;
  scene.add(center);

  // Các ô
  const tiles = BOARD.map((sq, idx) => {
    const info = tileInfo(idx);
    const canvas = info.corner ? makeCanvas(410, 410) : makeCanvas(256, 410);
    const ctx = canvas.getContext('2d');
    const tex = makeTexture(canvas);
    const topMat = new THREE.MeshLambertMaterial({ map: tex, emissive: 0xffd84a, emissiveIntensity: 0 });
    const sideColor = sq.type === 'prop' ? GROUPS[sq.group].color : '#e8d9bd';
    const sideMat = new THREE.MeshLambertMaterial({ color: sideColor });
    const mesh = new THREE.Mesh(
      new THREE.BoxGeometry(info.w - GAP, TILE_H, info.d - GAP),
      [sideMat, sideMat, topMat, sideMat, sideMat, sideMat],
    );
    mesh.position.set(info.x, TILE_H / 2, info.z);
    mesh.rotation.y = info.rotY;
    mesh.receiveShadow = true;
    mesh.userData.idx = idx;
    scene.add(mesh);
    const houses = new THREE.Group();
    mesh.add(houses);
    return {
      idx, sq, info, mesh, topMat, sideMat, sideColor: new THREE.Color(sideColor),
      ctx, tex, texKey: null, propKey: null, houses, flag: null, flash: 0, lift: 0, dim: 0,
    };
  });
  const tileMeshes = tiles.map((t) => t.mesh);

  function redrawTile(t, owner, mortgaged, rentLabel, blackout) {
    if (t.info.corner) drawCornerTile(t.ctx, t.sq);
    else drawSideTile(t.ctx, t.sq, owner, mortgaged, textRotation(t.info), rentLabel, blackout);
    t.tex.needsUpdate = true;
  }

  // Góc xoay chữ (0/90/180/270°) để chữ trên ô thẳng nhất về phía người xem.
  // Mép trên canvas nằm về phía trong bàn; chọn góc có "đầu chữ" chỉ gần nhất hướng ra xa người xem (FAR_DIR).
  // Hai góc ngang nhau (góc nhìn chéo) thì giữ chữ chạy theo chiều ngắn của ô (0° hoặc 180°).
  function textRotation(info) {
    const c = Math.cos(info.rotY);
    const s = Math.sin(info.rotY);
    const up = { x: -s, z: -c }; // mép trên canvas trên bàn
    const right = { x: c, z: -s }; // mép phải canvas trên bàn
    let best = 0;
    let bestScore = -Infinity;
    for (let q = 0; q < 4; q++) {
      const th = q * (Math.PI / 2);
      const wx = Math.sin(th) * right.x + Math.cos(th) * up.x;
      const wz = Math.sin(th) * right.z + Math.cos(th) * up.z;
      const score = wx * FAR_DIR.x + wz * FAR_DIR.z + (q % 2 === 0 ? 1e-3 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = th;
      }
    }
    return best;
  }

  // ---------- Đất có chủ: cờ / nhà mang màu chủ đất (thay cho viền màu quanh ô) ----------
  // Xem thử mọi bậc nhà: mở /demo-nha.html
  // Mua đất: cắm cờ màu chủ. 1–4 nhà: mỗi bậc một kiểu nhà khác hình dáng (addLevelHouse).
  // Khách sạn: lâu đài mái màu chủ, cờ chủ trên đỉnh. Đang cắm sổ thì cờ xám.
  // Đặt trên dải màu ở mép trong ô. Nhóm t.houses là con của khối ô nên toạ độ y tính từ tâm khối ô.
  const FLOOR_H = 0.2;
  const TOP = TILE_H / 2; // mặt trên ô trong toạ độ của khối ô
  const colorMats = new Map();
  const colorMat = (color) => {
    if (!colorMats.has(color)) colorMats.set(color, new THREE.MeshLambertMaterial({ color }));
    return colorMats.get(color);
  };
  const trimMat = new THREE.MeshLambertMaterial({ color: 0xf5efe2 });
  const roofMat = new THREE.MeshLambertMaterial({ color: 0xb5532b });
  const goldRoofMat = new THREE.MeshLambertMaterial({ color: 0xf4b400 });
  const windowMat = new THREE.MeshLambertMaterial({ color: 0x2d3a4a });
  const poleMat = new THREE.MeshLambertMaterial({ color: 0xe8e4dc });
  function addMesh(parent, geo, material, x, y, z) {
    const m = new THREE.Mesh(geo, material);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }
  // Nhà `floors` tầng: tường kem, vạch trắng giữa các tầng, cửa sổ mặt ngoài (+z), MÁI MÀU CHỦ ĐẤT
  // (nhìn từ trên xuống thì mái là phần thấy rõ nhất, nên mái mang màu chủ cho dễ nhận ra)
  const wallMat = new THREE.MeshLambertMaterial({ color: 0xf3ead8 });
  function addHouse(parent, floors, x, z, color, { w = 0.44, d = 0.34, floorH = FLOOR_H, roofH = 0.18 } = {}) {
    const h = floors * floorH;
    addMesh(parent, new THREE.BoxGeometry(w, h, d), wallMat, x, TOP + h / 2, z);
    for (let f = 1; f < floors; f++) addMesh(parent, new THREE.BoxGeometry(w + 0.02, 0.02, d + 0.02), colorMat(color), x, TOP + f * floorH, z);
    for (let f = 0; f < floors; f++) {
      addMesh(parent, new THREE.BoxGeometry(w * 0.55, floorH * 0.38, 0.012), windowMat, x, TOP + f * floorH + floorH * 0.55, z + d / 2 + 0.006);
    }
    // Mái chóp 4 mặt: xoay 45° cho đáy vuông theo tường, rồi co theo chiều hẹp (co ở nhóm ngoài cho khỏi méo xiên)
    const roofBox = new THREE.Group();
    roofBox.position.set(x, TOP + h + roofH / 2, z);
    roofBox.scale.set(w >= d ? 1 : w / d, 1, d >= w ? 1 : d / w);
    addMesh(roofBox, new THREE.ConeGeometry(Math.max(w, d) * 0.82, roofH, 4), colorMat(color), 0, 0, 0).rotation.y = Math.PI / 4;
    parent.add(roofBox);
  }
  // ---- Bậc nhà 1–4: mỗi bậc một KIỂU NHÀ khác hình dáng (không chồng tầng), nhìn từ trên xuống nhận ra ngay ----
  // 1: nhà vuông nhỏ mái chóp · 2: nhà dài mái dốc có ống khói · 3: nhà chữ L · 4: lâu đài nhỏ (2 tháp, không cờ)
  const WALL_H = 0.17; // cao tường (1 tầng)
  // Mái dốc 2 bên (lăng trụ tam giác): `len` dọc theo nóc, `span` bề ngang, `rise` cao; alongX: nóc chạy theo trục x
  function addGable(parent, x, y, z, len, span, rise, color, alongX) {
    const s = new THREE.Shape();
    s.moveTo(-span / 2, 0);
    s.lineTo(span / 2, 0);
    s.lineTo(0, rise);
    s.closePath();
    const geo = new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: false });
    geo.translate(0, 0, -len / 2);
    const m = addMesh(parent, geo, colorMat(color), x, y, z);
    if (alongX) m.rotation.y = Math.PI / 2;
    return m;
  }
  // Một dãy nhà: tường kem + cửa sổ mặt ngoài (+z) + mái dốc màu chủ
  function addWing(parent, x, z, len, depth, color, alongX) {
    const w = alongX ? len : depth;
    const d = alongX ? depth : len;
    addMesh(parent, new THREE.BoxGeometry(w, WALL_H, d), wallMat, x, TOP + WALL_H / 2, z);
    addMesh(parent, new THREE.BoxGeometry(Math.min(w, d) * 0.5, WALL_H * 0.42, 0.012), windowMat, x, TOP + WALL_H * 0.55, z + d / 2 + 0.006);
    addGable(parent, x, TOP + WALL_H, z, len + 0.05, depth + 0.06, depth * 0.55, color, alongX);
  }
  function addLevelHouse(parent, level, z, color) {
    if (level === 1) {
      // Nhà vuông nhỏ, mái chóp
      addHouse(parent, 1, 0, z, color, { w: 0.24, d: 0.22, floorH: WALL_H, roofH: 0.13 });
    } else if (level === 2) {
      // Nhà dài mái dốc, ống khói
      addWing(parent, 0, z, 0.46, 0.24, color, true);
      addMesh(parent, new THREE.BoxGeometry(0.05, 0.12, 0.05), colorMat(color), 0.14, TOP + WALL_H + 0.12, z - 0.04);
    } else if (level === 3) {
      // Nhà chữ L: dãy dọc theo x + dãy dọc theo z ở đầu phải
      addWing(parent, -0.06, z + 0.05, 0.4, 0.22, color, true);
      addWing(parent, 0.17, z - 0.03, 0.38, 0.2, color, false);
    } else {
      // Lâu đài nhỏ: tường đá có răng cưa, 2 tháp tròn hai bên mái nón màu chủ, cổng vòm
      // (khác lâu đài khách sạn: không có tháp giữa, không cắm cờ, nhỏ hơn hẳn)
      // Cỡ to hơn nhà chữ L (nhà 3) cả ngang lẫn cao, nhưng vẫn nhỏ hơn lâu đài khách sạn
      const W = 0.48;
      const D = 0.3;
      const H = 0.25;
      const TOWER_H = 0.4;
      addMesh(parent, new THREE.BoxGeometry(W, H, D), stoneMat, 0, TOP + H / 2, z);
      const merlon = new THREE.BoxGeometry(0.06, 0.06, 0.06);
      for (let i = 0; i < 4; i++) {
        const mx = -W / 2 + 0.1 + i * ((W - 0.2) / 3);
        addMesh(parent, merlon, stoneMat, mx, TOP + H + 0.03, z + D / 2 - 0.03);
        addMesh(parent, merlon, stoneMat, mx, TOP + H + 0.03, z - D / 2 + 0.03);
      }
      addMesh(parent, new THREE.BoxGeometry(0.12, 0.15, 0.012), gateMat, 0, TOP + 0.075, z + D / 2 + 0.006);
      for (const tx of [-W / 2, W / 2]) {
        addMesh(parent, new THREE.CylinderGeometry(0.085, 0.09, TOWER_H, 18), stoneMat, tx, TOP + TOWER_H / 2, z + 0.02);
        addMesh(parent, new THREE.ConeGeometry(0.12, 0.24, 18), colorMat(color), tx, TOP + TOWER_H + 0.12, z + 0.02);
      }
    }
  }
  // Cờ cắm đất: đế nhỏ, cán trắng, cờ đuôi nheo tam giác màu chủ.
  // Lá cờ là tấm luôn quay thẳng mặt về phía người xem (không bị dẹt khi nhìn chéo), mép trái gắn vào cán,
  // bay ra bên phải màn hình, phất phơ nhẹ (xem vòng vẽ).
  // base: độ cao chân cờ (mặc định mặt ô), pole: dài cán, size: cỡ lá cờ
  const FLAG_LEN = 0.62; // dài lá cờ (từ cán ra mũi)
  const FLAG_TALL = 0.42; // cao lá cờ ở phía cán
  const pennantTextures = new Map();
  function pennantTexture(color) {
    if (pennantTextures.has(color)) return pennantTextures.get(color);
    const w = 256;
    const h = Math.round((w * FLAG_TALL) / FLAG_LEN);
    const c = makeCanvas(w, h);
    const g = c.getContext('2d');
    g.beginPath();
    g.moveTo(6, 6);
    g.lineTo(w - 8, h / 2);
    g.lineTo(6, h - 6);
    g.closePath();
    g.fillStyle = color;
    g.fill();
    g.lineJoin = 'round';
    g.lineWidth = 8;
    g.strokeStyle = '#fffdf8'; // viền trắng cho nổi trên mọi nền
    g.stroke();
    g.beginPath(); // vệt sáng nhẹ cho có khối
    g.moveTo(14, 16);
    g.lineTo(w * 0.62, h * 0.4);
    g.lineTo(14, h * 0.42);
    g.closePath();
    g.fillStyle = 'rgba(255, 255, 255, .18)';
    g.fill();
    const tex = makeTexture(c);
    pennantTextures.set(color, tex);
    return tex;
  }
  function addFlag(parent, x, z, color, { base = TOP, pole = 0.72, size = 1, foot = true } = {}) {
    if (foot) addMesh(parent, new THREE.CylinderGeometry(0.055, 0.065, 0.03, 16), poleMat, x, base + 0.015, z);
    addMesh(parent, new THREE.CylinderGeometry(0.016, 0.016, pole, 8), poleMat, x, base + pole / 2, z);
    addMesh(parent, new THREE.SphereGeometry(0.03, 10, 8), goldRoofMat, x, base + pole + 0.014, z);
    const pivot = new THREE.Group();
    pivot.position.set(x, base + pole - (FLAG_TALL / 2) * size, z);
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: pennantTexture(color), alphaTest: 0.1 }));
    sprite.center.set(0, 0.5); // mép trái (phía cán) neo vào cán
    sprite.scale.set(FLAG_LEN * size, FLAG_TALL * size, 1);
    sprite.userData.w = FLAG_LEN * size;
    pivot.add(sprite);
    pivot.userData.sprite = sprite;
    parent.add(pivot);
    return pivot;
  }

  // Khách sạn: lâu đài tường đá sáng, 4 tháp góc + 1 tháp giữa cao, mái chóp màu chủ, cờ chủ trên tháp giữa
  const stoneMat = new THREE.MeshLambertMaterial({ color: 0xe9e1cf });
  const gateMat = new THREE.MeshLambertMaterial({ color: 0x5a4330 });
  function addCastle(parent, x, z, color) {
    const W = 0.58;
    const D = 0.3;
    const H = 0.3;
    const roof = colorMat(color);
    addMesh(parent, new THREE.BoxGeometry(W, H, D), stoneMat, x, TOP + H / 2, z); // thân lâu đài
    // Răng cưa trên tường trước và sau
    const merlon = new THREE.BoxGeometry(0.05, 0.05, 0.05);
    for (let i = 0; i < 5; i++) {
      const mx = x - W / 2 + 0.09 + i * ((W - 0.18) / 4);
      addMesh(parent, merlon, stoneMat, mx, TOP + H + 0.025, z + D / 2 - 0.025);
      addMesh(parent, merlon, stoneMat, mx, TOP + H + 0.025, z - D / 2 + 0.025);
    }
    // Cổng vòm mặt ngoài (+z)
    addMesh(parent, new THREE.BoxGeometry(0.12, 0.15, 0.012), gateMat, x, TOP + 0.075, z + D / 2 + 0.006);
    addMesh(parent, new THREE.CylinderGeometry(0.06, 0.06, 0.012, 16, 1, false, 0, Math.PI), gateMat, x, TOP + 0.15, z + D / 2 + 0.006)
      .rotation.set(Math.PI / 2, 0, Math.PI / 2);
    // 4 tháp góc, mái chóp màu chủ
    const towerGeo = new THREE.CylinderGeometry(0.065, 0.07, 0.42, 16);
    const capGeo = new THREE.ConeGeometry(0.09, 0.17, 16);
    for (const tx of [-W / 2, W / 2]) for (const tz of [-D / 2, D / 2]) {
      addMesh(parent, towerGeo, stoneMat, x + tx, TOP + 0.21, z + tz);
      addMesh(parent, capGeo, roof, x + tx, TOP + 0.42 + 0.085, z + tz);
    }
    // Tháp giữa cao, mái chóp màu chủ, cắm lá cờ nhỏ màu chủ trên đỉnh
    addMesh(parent, new THREE.CylinderGeometry(0.09, 0.1, 0.56, 18), stoneMat, x, TOP + 0.28, z);
    addMesh(parent, new THREE.ConeGeometry(0.13, 0.22, 18), roof, x, TOP + 0.56 + 0.11, z);
    return addSmallFlag(parent, x, z, color, TOP + 0.76);
  }

  // Lá cờ nhỏ kiểu thường (tấm mỏng tam giác có khối, bay theo gió quanh cán) cho đỉnh lâu đài
  const smallPennantGeo = (() => {
    const s = new THREE.Shape();
    s.moveTo(0, 0.05);
    s.lineTo(0.15, 0);
    s.lineTo(0, -0.05);
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: 0.01, bevelEnabled: false });
    g.translate(0, 0, -0.005);
    return g;
  })();
  function addSmallFlag(parent, x, z, color, base) {
    addMesh(parent, new THREE.CylinderGeometry(0.008, 0.008, 0.2, 6), poleMat, x, base + 0.1, z);
    const pivot = new THREE.Group();
    pivot.position.set(x, base + 0.15, z);
    addMesh(pivot, smallPennantGeo, colorMat(color), 0, 0, 0);
    parent.add(pivot);
    return pivot;
  }

  // ---- Điện lực / Nước sạch: có chủ là có ngay nhà máy (1 lần, không có bậc), to cỡ nhà 4 ----
  // Hai ô là một cặp nên dùng chung một kiểu nhà máy (và chung nền hoa văn trên mặt ô).
  const plantWallMat = new THREE.MeshLambertMaterial({ color: 0xd8d4cb });
  // Nhà máy: xưởng mái răng cưa (3 mái dốc), dải cửa kính, 2 ống khói khoanh màu chủ
  function addFactory(parent, z, color) {
    const W = 0.44;
    const D = 0.3;
    const H = 0.2;
    addMesh(parent, new THREE.BoxGeometry(W, H, D), plantWallMat, -0.06, TOP + H / 2, z);
    addMesh(parent, new THREE.BoxGeometry(W * 0.85, 0.05, 0.012), windowMat, -0.06, TOP + H * 0.6, z + D / 2 + 0.006);
    for (let i = 0; i < 3; i++) addGable(parent, -0.06 - W / 3 + i * (W / 3), TOP + H, z, D + 0.02, W / 3, 0.1, color, false);
    for (const [cx, ch] of [[0.24, 0.56], [0.24, 0.4]]) {
      const cz = ch > 0.5 ? z - 0.06 : z + 0.08;
      addMesh(parent, new THREE.CylinderGeometry(0.045, 0.055, ch, 14), plantWallMat, cx, TOP + ch / 2, cz);
      addMesh(parent, new THREE.CylinderGeometry(0.05, 0.05, 0.05, 14), colorMat(color), cx, TOP + ch - 0.04, cz);
    }
  }

  // ---- 4 nhà ga: có chủ là có ngay đầu tàu hoả (1 lần), cùng một kiểu, to cỡ nhà 4 ----
  // Đầu tàu hơi nước kiểu đồ chơi đứng trên dải đường ray, chạy dọc theo ray (trục x của ô), đầu tàu hướng +x:
  // nồi hơi màu chủ có viền vàng, ống khói, cabin lái có mái và cửa sổ, gầm + mũi gạt + 3 cặp bánh, đèn pha.
  const ironMat = new THREE.MeshLambertMaterial({ color: 0x2d3436 });
  const lampMat = new THREE.MeshLambertMaterial({ color: 0xffe27a, emissive: 0x6b5200 });
  function addLocomotive(parent, z, color) {
    const body = colorMat(color);
    const WH = 0.055; // bán kính bánh
    const deckY = TOP + WH * 2 + 0.01; // mặt sàn tàu
    // Gầm
    addMesh(parent, new THREE.BoxGeometry(0.5, 0.05, 0.17), ironMat, 0, TOP + WH * 2 - 0.01, z);
    // 3 cặp bánh hai bên
    const wheel = new THREE.CylinderGeometry(WH, WH, 0.03, 18);
    for (const wx of [-0.15, 0, 0.15]) for (const wz of [-0.1, 0.1]) {
      addMesh(parent, wheel, ironMat, wx, TOP + WH, z + wz).rotation.x = Math.PI / 2;
    }
    // Nồi hơi nằm ngang (phía trước) + viền vàng + nắp đầu
    const boiler = addMesh(parent, new THREE.CylinderGeometry(0.085, 0.085, 0.3, 22), body, 0.06, deckY + 0.085, z);
    boiler.rotation.z = Math.PI / 2;
    for (const bx of [-0.02, 0.12]) {
      addMesh(parent, new THREE.CylinderGeometry(0.089, 0.089, 0.02, 22), goldRoofMat, bx, deckY + 0.085, z).rotation.z = Math.PI / 2;
    }
    addMesh(parent, new THREE.CylinderGeometry(0.07, 0.085, 0.03, 22), ironMat, 0.225, deckY + 0.085, z).rotation.z = Math.PI / 2;
    // Ống khói + vòm hơi
    addMesh(parent, new THREE.CylinderGeometry(0.04, 0.03, 0.12, 14), ironMat, 0.16, deckY + 0.17 + 0.06, z);
    addMesh(parent, new THREE.CylinderGeometry(0.05, 0.05, 0.02, 14), ironMat, 0.16, deckY + 0.17 + 0.12, z);
    addMesh(parent, new THREE.SphereGeometry(0.04, 14, 10), goldRoofMat, 0.04, deckY + 0.17, z);
    // Cabin lái (phía sau) + mái + cửa sổ 2 bên
    addMesh(parent, new THREE.BoxGeometry(0.16, 0.24, 0.2), body, -0.17, deckY + 0.12, z);
    addMesh(parent, new THREE.BoxGeometry(0.2, 0.03, 0.24), ironMat, -0.17, deckY + 0.255, z);
    for (const sz of [-1, 1]) addMesh(parent, new THREE.BoxGeometry(0.09, 0.07, 0.012), windowMat, -0.17, deckY + 0.17, z + sz * 0.106);
    // Mũi gạt (nêm) + đèn pha
    // Mũi gạt: chóp 4 mặt xoay 45° quanh trục của nó (trong nhóm), rồi cả nhóm quay cho mũi chỉ về +x
    const plow = new THREE.Group();
    plow.position.set(0.27, TOP + WH + 0.005, z);
    plow.rotation.z = -Math.PI / 2;
    plow.scale.set(0.6, 0.8, 1); // thấp (trục x nhóm = chiều cao sau khi quay), ngắn (trục y = chiều dài)
    addMesh(plow, new THREE.ConeGeometry(0.1, 0.1, 4), ironMat, 0, 0, 0).rotation.y = Math.PI / 4;
    parent.add(plow);
    addMesh(parent, new THREE.SphereGeometry(0.028, 12, 8), lampMat, 0.24, deckY + 0.16, z);
  }

  function buildProperty(t, owner, count, mortgaged) {
    t.houses.clear();
    t.flag = null;
    if (!owner) return;
    const z = -t.info.d / 2 + 0.17; // giữa dải màu, mép trong ô
    const c = owner.color;
    if (t.sq.type === 'rail') {
      // Nhà ga: đầu tàu hoả ngay khi có chủ, thân màu chủ (cắm sổ chỉ làm mờ ô, công trình vẫn màu chủ)
      addLocomotive(t.houses, z, c);
      return;
    }
    if (t.sq.type === 'util') {
      // Điện lực / Nước sạch: cùng một kiểu nhà máy ngay khi có chủ, mái màu chủ (cắm sổ vẫn giữ màu chủ)
      addFactory(t.houses, z, c);
      return;
    }
    if (count === 0) t.flag = addFlag(t.houses, -0.1, z, c);
    else if (count <= 4) addLevelHouse(t.houses, count, z, c); // mỗi bậc một kiểu nhà khác hình dáng
    else {
      // khách sạn: lâu đài mái màu chủ, cờ chủ trên đỉnh (phóng to cho nổi bật)
      const castle = new THREE.Group();
      castle.position.set(0, TOP, z);
      castle.scale.setScalar(1.18);
      castle.position.y = TOP - TOP * 1.18; // giữ chân lâu đài trên mặt ô khi phóng to
      t.flag = addCastle(castle, 0, 0, c);
      t.houses.add(castle);
    }
  }

  // Quân cờ: nhân vật theo hình dáng người chơi chọn (FIGURES), màu người chơi, tên treo trên đầu
  const tokens = new Map();
  const LABEL_H = 0.22; // chiều cao bảng tên (đơn vị 3D)

  // Bảng tên: nền trắng, viền màu người chơi, chữ đậm. Đang ở tù thì nền xám và có ổ khoá.
  // Bị thẻ mất lượt thì thêm "ZZZ" xanh ở cuối.
  const ZZZ = ' ZZZ';
  function nameTexture(name, color, jailed, sleeping) {
    const text = jailed ? `🔒 ${name}` : name;
    const h = 72;
    const probe = makeCanvas(8, 8).getContext('2d');
    probe.font = `800 44px ${FONT}`;
    const nameW = Math.ceil(probe.measureText(text).width);
    const zzzW = sleeping ? Math.ceil(probe.measureText(ZZZ).width) : 0;
    const w = nameW + zzzW + 40;
    const c = makeCanvas(w, h);
    const ctx = c.getContext('2d');
    ctx.fillStyle = jailed ? '#d9d4cc' : '#fffdf8';
    ctx.strokeStyle = color;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.roundRect(4, 4, w - 8, h - 8, 22);
    ctx.fill();
    ctx.stroke();
    ctx.font = `800 44px ${FONT}`;
    ctx.fillStyle = INK;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 20, h / 2 + 2);
    if (sleeping) {
      ctx.fillStyle = '#2f6fd6';
      ctx.fillText(ZZZ, 20 + nameW, h / 2 + 2);
    }
    const tex = makeTexture(c);
    tex.userData = { aspect: w / h };
    return tex;
  }
  function setLabel(tok, p) {
    const sleeping = (p.skipTurns || 0) > 0;
    const key = `${p.name}|${p.color}|${p.inJail}|${sleeping}|${fontsKey}`;
    if (tok.labelKey === key) return;
    tok.labelKey = key;
    const tex = nameTexture(p.name, p.color, p.inJail, sleeping);
    if (tok.label.material.map) tok.label.material.map.dispose();
    tok.label.material.map = tex;
    tok.label.material.needsUpdate = true;
    tok.label.scale.set(LABEL_H * tex.userData.aspect, LABEL_H, 1);
  }

  // ---- Nhân vật người chơi: mỗi hình dáng dựng từ khối đơn giản, phần chính mang màu người chơi ----
  // Mặt trước nhân vật là trục +z (cả nhóm được xoay cho quay về người xem). Mỗi hàm trả về độ cao đỉnh đầu.
  const figWhite = new THREE.MeshLambertMaterial({ color: 0xfbfaf6 });
  const figBlack = new THREE.MeshLambertMaterial({ color: 0x1f1b18 });
  const figOrange = new THREE.MeshLambertMaterial({ color: 0xf39c12 });
  const figPink = new THREE.MeshLambertMaterial({ color: 0xf28fa6 });
  const figSkin = new THREE.MeshLambertMaterial({ color: 0x9ccc65 }); // da rùa xanh lá nhạt
  const figCream = new THREE.MeshLambertMaterial({ color: 0xf3e2b3 }); // viền mai rùa
  function fig(parent, geo, material, x, y, z) {
    const m = new THREE.Mesh(geo, material);
    m.position.set(x, y, z);
    m.castShadow = true;
    parent.add(m);
    return m;
  }
  // 2 mắt to (tròng trắng + con ngươi) nhìn về phía trước
  function figEyes(g, y, z, gap, r = 0.045) {
    for (const sx of [-1, 1]) {
      fig(g, new THREE.SphereGeometry(r, 14, 10), figWhite, sx * gap, y, z);
      fig(g, new THREE.SphereGeometry(r * 0.5, 10, 8), figBlack, sx * gap, y, z + r * 0.7);
    }
  }
  // Miệng cười: nửa vòng xuyến mảnh
  function figSmile(g, y, z, r = 0.035) {
    const m = fig(g, new THREE.TorusGeometry(r, 0.008, 6, 14, Math.PI), figBlack, 0, y, z);
    m.rotation.z = Math.PI;
  }
  const FIGURES = {
    // Thỏ: ngồi, thân + đầu màu người chơi, bụng và mõm trắng, 2 tai dài dựng đứng (lòng tai hồng),
    // mũi hồng, đuôi bông trắng, 2 bàn chân trắng
    rabbit(g, body) {
      const torso = fig(g, new THREE.SphereGeometry(0.15, 20, 16), body, 0, 0.16, 0);
      torso.scale.set(1, 1.1, 0.95);
      const belly = fig(g, new THREE.SphereGeometry(0.1, 16, 12), figWhite, 0, 0.15, 0.08);
      belly.scale.set(1, 1.15, 0.8);
      fig(g, new THREE.SphereGeometry(0.11, 18, 14), body, 0, 0.37, 0.02); // đầu
      const muzzle = fig(g, new THREE.SphereGeometry(0.045, 12, 10), figWhite, 0, 0.335, 0.105);
      muzzle.scale.set(1.25, 0.8, 0.8);
      fig(g, new THREE.SphereGeometry(0.016, 8, 6), figPink, 0, 0.355, 0.142); // mũi
      figEyes(g, 0.395, 0.105, 0.045, 0.03);
      for (const sx of [-1, 1]) {
        const ear = fig(g, new THREE.CapsuleGeometry(0.035, 0.16, 6, 12), body, sx * 0.045, 0.56, 0);
        ear.rotation.z = -sx * 0.15;
        const inner = fig(g, new THREE.CapsuleGeometry(0.018, 0.12, 6, 10), figPink, sx * 0.047, 0.56, 0.022);
        inner.rotation.z = -sx * 0.15;
        const foot = fig(g, new THREE.SphereGeometry(0.045, 10, 8), figWhite, sx * 0.07, 0.025, 0.09);
        foot.scale.set(0.9, 0.5, 1.3);
      }
      fig(g, new THREE.SphereGeometry(0.05, 12, 10), figWhite, 0, 0.12, -0.15); // đuôi bông
      return 0.67;
    },
    // Cục ị: 3 tầng xoắn nhỏ dần, chóp cong, mắt và miệng cười
    poo(g, body) {
      [[0.2, 0.09, 0.08], [0.155, 0.08, 0.2], [0.105, 0.07, 0.3]].forEach(([r, h, y]) => {
        const m = fig(g, new THREE.SphereGeometry(r, 22, 14), body, 0, y, 0);
        m.scale.y = h / r;
      });
      const tip = fig(g, new THREE.ConeGeometry(0.06, 0.12, 14), body, 0.02, 0.4, 0);
      tip.rotation.z = -0.5;
      figEyes(g, 0.21, 0.135, 0.06, 0.042);
      figSmile(g, 0.13, 0.19, 0.045);
      return 0.47;
    },
    // Corgi: đứng thẳng trên 2 chân sau, mặt nhìn thẳng ra trước, tai nhọn vểnh (lòng tai hồng),
    // mõm + ngực + bàn chân trắng, mũi đen, lè lưỡi hồng, 2 tay nhỏ, đuôi cong sau lưng
    corgi(g, body) {
      for (const sx of [-1, 1]) {
        fig(g, new THREE.CylinderGeometry(0.035, 0.04, 0.1, 10), body, sx * 0.06, 0.06, 0); // chân
        const foot = fig(g, new THREE.SphereGeometry(0.042, 10, 8), figWhite, sx * 0.06, 0.02, 0.035);
        foot.scale.set(1, 0.5, 1.4);
        const arm = fig(g, new THREE.CapsuleGeometry(0.028, 0.08, 6, 10), body, sx * 0.12, 0.23, 0.04);
        arm.rotation.z = sx * 0.35;
        arm.rotation.x = -0.35;
        fig(g, new THREE.SphereGeometry(0.032, 10, 8), figWhite, sx * 0.137, 0.17, 0.075); // bàn tay
        const ear = fig(g, new THREE.ConeGeometry(0.048, 0.12, 12), body, sx * 0.065, 0.55, 0);
        ear.rotation.z = -sx * 0.3;
        const inner = fig(g, new THREE.ConeGeometry(0.028, 0.08, 10), figPink, sx * 0.064, 0.545, 0.018);
        inner.rotation.z = -sx * 0.3;
      }
      const torso = fig(g, new THREE.SphereGeometry(0.13, 20, 16), body, 0, 0.23, 0);
      torso.scale.set(1, 1.25, 0.9);
      const chest = fig(g, new THREE.SphereGeometry(0.085, 16, 12), figWhite, 0, 0.23, 0.07); // ngực trắng
      chest.scale.set(1, 1.35, 0.75);
      fig(g, new THREE.SphereGeometry(0.11, 18, 14), body, 0, 0.43, 0.01); // đầu
      const muzzle = fig(g, new THREE.SphereGeometry(0.055, 12, 10), figWhite, 0, 0.4, 0.085); // mõm
      muzzle.scale.set(1.15, 0.8, 1);
      fig(g, new THREE.SphereGeometry(0.02, 8, 6), figBlack, 0, 0.42, 0.14); // mũi
      fig(g, new THREE.SphereGeometry(0.024, 8, 6), figPink, 0, 0.365, 0.115); // lưỡi
      figEyes(g, 0.465, 0.09, 0.045, 0.028);
      const tail = fig(g, new THREE.CapsuleGeometry(0.03, 0.07, 6, 10), body, 0, 0.17, -0.13); // đuôi
      tail.rotation.x = -0.7;
      return 0.62;
    },
    // Cánh cụt: thân tròn màu người chơi, bụng trắng, mỏ và chân cam, 2 cánh hai bên
    penguin(g, body) {
      const b = fig(g, new THREE.SphereGeometry(0.16, 20, 16), body, 0, 0.23, 0);
      b.scale.y = 1.35;
      const belly = fig(g, new THREE.SphereGeometry(0.13, 18, 14), figWhite, 0, 0.21, 0.05);
      belly.scale.set(1, 1.25, 0.9);
      figEyes(g, 0.36, 0.13, 0.055, 0.035);
      const beak = fig(g, new THREE.ConeGeometry(0.035, 0.08, 10), figOrange, 0, 0.31, 0.17);
      beak.rotation.x = Math.PI / 2;
      for (const sx of [-1, 1]) {
        const wing = fig(g, new THREE.SphereGeometry(0.06, 12, 10), body, sx * 0.16, 0.22, 0);
        wing.scale.set(0.35, 1.3, 0.8);
        wing.rotation.z = sx * 0.25;
        const foot = fig(g, new THREE.SphereGeometry(0.045, 10, 8), figOrange, sx * 0.06, 0.015, 0.07);
        foot.scale.set(1, 0.35, 1.3);
      }
      return 0.45;
    },
    // Rùa (Hồ Gươm): mai tròn khum màu người chơi có các mảng vảy nổi, viền mai màu kem, đầu xanh lá thò ra phía
    // trước, mắt to + miệng cười, 4 chân ngắn và đuôi nhỏ
    turtle(g, body) {
      const shell = fig(g, new THREE.SphereGeometry(0.2, 24, 16, 0, Math.PI * 2, 0, Math.PI / 2), body, 0, 0.07, -0.02);
      shell.scale.set(1, 0.95, 1.1);
      const rim = fig(g, new THREE.TorusGeometry(0.2, 0.03, 8, 28), figCream, 0, 0.075, -0.02);
      rim.rotation.x = Math.PI / 2;
      rim.scale.set(1, 1.1, 1);
      fig(g, new THREE.SphereGeometry(0.06, 12, 10), body, 0, 0.255, -0.02).scale.y = 0.5; // vảy giữa
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        const sc = fig(g, new THREE.SphereGeometry(0.05, 10, 8), body, Math.sin(a) * 0.12, 0.2, -0.02 + Math.cos(a) * 0.13);
        sc.scale.y = 0.5;
      }
      for (const [sx, sz] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) { // 4 chân
        const leg = fig(g, new THREE.SphereGeometry(0.055, 12, 10), figSkin, sx * 0.16, 0.04, -0.02 + sz * 0.15);
        leg.scale.set(1, 0.6, 1.2);
      }
      const neck = fig(g, new THREE.CapsuleGeometry(0.05, 0.08, 6, 12), figSkin, 0, 0.17, 0.2);
      neck.rotation.x = 0.9;
      fig(g, new THREE.SphereGeometry(0.095, 18, 14), figSkin, 0, 0.26, 0.26); // đầu
      figEyes(g, 0.295, 0.34, 0.04, 0.03);
      figSmile(g, 0.235, 0.35, 0.03);
      const tail = fig(g, new THREE.ConeGeometry(0.03, 0.08, 8), figSkin, 0, 0.06, -0.27);
      tail.rotation.x = -Math.PI / 2;
      return 0.38;
    },
    // Cậu nhỏ (cách điệu kiểu hoạt hình): 2 "bi" tròn ở chân, thân trụ đứng, đầu tròn to hơn thân một chút
    // màu hồng, mắt và miệng cười trên đầu
    willy(g, body) {
      for (const sx of [-1, 1]) {
        const ball = fig(g, new THREE.SphereGeometry(0.085, 18, 14), body, sx * 0.075, 0.085, 0);
        ball.scale.set(1, 0.95, 0.95);
      }
      fig(g, new THREE.CapsuleGeometry(0.075, 0.24, 8, 18), body, 0, 0.27, 0.01); // thân
      const head = fig(g, new THREE.SphereGeometry(0.095, 20, 16), figPink, 0, 0.47, 0.01); // đầu
      head.scale.set(1, 0.85, 1);
      const rim = fig(g, new THREE.TorusGeometry(0.08, 0.018, 8, 22), figPink, 0, 0.43, 0.01); // vành đầu
      rim.rotation.x = Math.PI / 2;
      figEyes(g, 0.485, 0.085, 0.035, 0.026);
      figSmile(g, 0.44, 0.09, 0.028);
      return 0.58;
    },
  };

  // Nhân vật ngửa ra sau 20° (quanh chân) để mặt hướng lên phía người chơi đang nhìn từ trên xuống
  const FIGURE_TILT = -20 * Math.PI / 180;
  function makeToken(p) {
    const group = new THREE.Group();
    const figure = new THREE.Group(); // nhân vật (xoay quay về người xem), tách khỏi bảng tên
    figure.rotation.order = 'YXZ'; // quay theo hướng nhìn trước, rồi mới ngửa ra sau
    figure.rotation.x = FIGURE_TILT;
    group.add(figure);
    const mat = new THREE.MeshLambertMaterial({ color: p.color });
    const top = (FIGURES[p.shape] || FIGURES.rabbit)(figure, mat);
    // Tên luôn nổi trên cùng (không bị mô hình góc hay quân khác che) và luôn quay về camera
    const label = new THREE.Sprite(new THREE.SpriteMaterial({ depthTest: false, transparent: true }));
    label.center.set(0.5, 0);
    // Gắn bảng tên vào nhân vật để nó ngửa theo, luôn nằm ngay trên đỉnh đầu (không đè xuống mặt)
    label.position.y = top + 0.1;
    label.renderOrder = 10;
    figure.add(label);
    scene.add(group);
    const tok = { id: p.id, group, figure, label, labelKey: null, shown: p.pos, target: p.pos, path: [], hopT: 0, hopDur: 0.17, wait: 0, trailSeq: null, from: new THREE.Vector3(), order: 0 };
    setLabel(tok, p);
    return tok;
  }

  // Ô trống để đặt quân: tối đa 6 quân một ô
  const SIDE_SLOTS = [[-0.22, 0.12], [0.22, 0.12], [-0.22, 0.5], [0.22, 0.5], [-0.22, -0.26], [0.22, -0.26]];
  const CORNER_SLOTS = [[-0.28, -0.22], [0.28, -0.22], [-0.28, 0.22], [0.28, 0.22], [0, 0], [0, 0.44]];
  function slotPos(idx, slot, count, out) {
    const info = tiles[idx].info;
    const [lx, lz] = count <= 1 ? [0, info.corner ? 0 : 0.18] : (info.corner ? CORNER_SLOTS : SIDE_SLOTS)[slot % 6];
    tileToWorld(info, lx, lz, out);
    // Ô góc có mô hình / hình đứng ở phía xa: quân đứng lệch về phía người xem cho khỏi bị che
    if (info.corner && decor[idx]) out.addScaledVector(NEAR_DIR, 0.3);
    return out;
  }

  // ---------- Trang trí 4 ô góc ----------
  // 'model'  : mô hình 3D dựng bằng code từ khối đơn giản (hộp, trụ, nón), có bóng đổ thật
  // 'standee': hình tách nền (public/assets/standee_*.webp) dựng đứng, luôn quay mặt về camera
  // Cả hai đặt ở nửa xa của ô góc (quân đứng nửa gần) và tự xoay theo góc nhìn.
  const decor = {}; // idx ô góc → Group
  function addDecor(type, obj) {
    const idx = BOARD.findIndex((sq) => sq.type === type);
    if (idx < 0 || decor[idx]) return;
    decor[idx] = obj;
    DECORATED.add(type);
    scene.add(obj);
    placeDecor();
  }
  function placeDecor() {
    for (const [idx, obj] of Object.entries(decor)) {
      const info = tiles[idx].info;
      if (obj.userData.layout) {
        // Mô hình bám theo cạnh ô (song sắt ô Đi tù): đặt ở tâm ô, tự xếp theo góc nhìn
        obj.position.set(info.x, TILE_H, info.z);
        obj.rotation.y = 0;
        obj.userData.layout(info);
        continue;
      }
      obj.position.set(info.x + FAR_DIR.x * 0.38, TILE_H, info.z + FAR_DIR.z * 0.38);
      obj.rotation.y = view.az; // mặt trước mô hình (trục +z) quay về phía người xem
    }
  }

  // --- Mô hình khối ---
  const mat = (color, extra = {}) => new THREE.MeshLambertMaterial({ color, ...extra });
  function part(parent, geo, material, x, y, z) {
    const m = new THREE.Mesh(geo, material);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }
  const checkerTex = (() => {
    const c = makeCanvas(128, 32);
    const g = c.getContext('2d');
    for (let i = 0; i < 8; i++) for (let j = 0; j < 2; j++) {
      g.fillStyle = (i + j) % 2 ? '#222' : '#fff';
      g.fillRect(i * 16, j * 16, 16, 16);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.magFilter = THREE.NearestFilter;
    return t;
  })();

  const MODELS = {
    // Xuất phát: cổng đích 2 cột sọc đỏ trắng + băng rôn ca rô, chồng tiền vàng, bao lì xì
    go() {
      const g = new THREE.Group();
      const red = mat(0xe03c31);
      const white = mat(0xfaf6ee);
      const seg = new THREE.CylinderGeometry(0.055, 0.055, 0.16, 16);
      for (const x of [-0.5, 0.5]) {
        for (let i = 0; i < 6; i++) part(g, seg, i % 2 ? white : red, x, 0.08 + i * 0.16, 0);
        part(g, new THREE.SphereGeometry(0.08, 16, 12), red, x, 1.0, 0);
        part(g, new THREE.CylinderGeometry(0.11, 0.13, 0.06, 16), red, x, 0.03, 0);
      }
      part(g, new THREE.BoxGeometry(1.0, 0.24, 0.04), new THREE.MeshLambertMaterial({ map: checkerTex }), 0, 0.86, 0);
      const gold = mat(0xf2b81c);
      const coin = new THREE.CylinderGeometry(0.11, 0.11, 0.035, 20);
      for (let i = 0; i < 6; i++) part(g, coin, gold, 0.3, 0.02 + i * 0.037, 0.3).rotation.y = i * 0.4;
      for (let i = 0; i < 3; i++) part(g, coin, gold, 0.05, 0.02 + i * 0.037, 0.42);
      const env = part(g, new THREE.BoxGeometry(0.28, 0.38, 0.05), mat(0xd7262e), -0.3, 0.2, 0.3);
      env.rotation.x = -0.35;
      const seal = part(env, new THREE.CylinderGeometry(0.05, 0.05, 0.02, 16), gold, 0, 0.04, 0.03);
      seal.rotation.x = Math.PI / 2;
      return g;
    },
    // Đi tù: 2 tấm song sắt nhỏ chạy sát 2 cạnh phía xa của ô, ghép vuông góc ở góc xa của ô.
    // Cạnh nào là "phía xa" tuỳ góc nhìn nên tấm được xếp lại mỗi lần đổi góc nhìn (userData.layout).
    jail() {
      const g = new THREE.Group();
      const iron = mat(0x3b3f46);
      const E = CORNER / 2 - GAP / 2 - 0.07; // khoảng cách từ tâm ô tới đường chạy song sắt (sát mép ô)
      const L = 1.25; // dài mỗi tấm (gần hết cạnh ô)
      const H = 0.58; // cao
      const rail = new THREE.BoxGeometry(L, 0.04, 0.04);
      const bar = new THREE.CylinderGeometry(0.017, 0.017, H, 8);
      const post = new THREE.CylinderGeometry(0.03, 0.03, H + 0.03, 10);
      const panel = () => {
        // Tấm song sắt chạy dọc trục x của nó từ 0 tới L: thanh ngang trên + dưới, song đứng đều nhau, cột đầu tấm
        const p = new THREE.Group();
        part(p, rail, iron, L / 2, 0.03, 0);
        part(p, rail, iron, L / 2, H - 0.02, 0);
        for (let i = 1; i <= 9; i++) part(p, bar, iron, (i * L) / 10, H / 2, 0);
        part(p, post, iron, L, (H + 0.03) / 2, 0);
        return p;
      };
      const pa = panel();
      const pb = panel();
      const corner = part(g, post, iron, 0, (H + 0.03) / 2, 0);
      g.add(pa, pb);
      g.userData.layout = (info) => {
        // Chọn cạnh x và cạnh z quay ra xa người xem nhất; ngang nhau thì lấy cạnh phía ngoài bàn
        const sx = FAR_DIR.x < -1e-6 ? -1 : FAR_DIR.x > 1e-6 ? 1 : Math.sign(info.x);
        const sz = FAR_DIR.z < -1e-6 ? -1 : FAR_DIR.z > 1e-6 ? 1 : Math.sign(info.z);
        const cx = sx * E;
        const cz = sz * E;
        corner.position.set(cx, (H + 0.03) / 2, cz);
        // Tấm a chạy dọc cạnh z (từ góc theo hướng -sx), tấm b chạy dọc cạnh x (theo hướng -sz)
        pa.position.set(cx, 0, cz);
        pa.rotation.y = Math.atan2(0, -sx);
        pb.position.set(cx, 0, cz);
        pb.rotation.y = Math.atan2(sz, 0);
      };
      return g;
    },
    // Xe ôm truyền thống: xe Cub cổ đỗ trên vỉa hè. Dáng xe số gầm thấp: yếm chắn gió màu kem, khung bước qua
    // (thấp ở giữa), thân xanh, yên dài, đèn pha tròn trên đầu xe, baga sau, ống pô dài, bánh căm mảnh.
    // Mũ bảo hiểm xanh để trên yên, biển "XE ÔM" cắm bên cạnh.
    free() {
      const g = new THREE.Group();
      part(g, new THREE.BoxGeometry(1.25, 0.04, 1.05), mat(0xb9b4aa), 0, 0.02, 0);
      const bike = new THREE.Group();
      g.add(bike);
      const black = mat(0x222222);
      const chrome = mat(0xc9ccd1);
      const paint = mat(0x2f6db5); // xanh dương kiểu Cub cổ
      const cream = mat(0xf1ead6);
      const R = 0.15; // bán kính bánh
      for (const x of [-0.33, 0.33]) {
        part(bike, new THREE.TorusGeometry(R, 0.024, 10, 28), black, x, R + 0.02, 0); // lốp
        part(bike, new THREE.TorusGeometry(R - 0.03, 0.008, 6, 24), chrome, x, R + 0.02, 0); // vành
        part(bike, new THREE.CylinderGeometry(0.03, 0.03, 0.08, 12), chrome, x, R + 0.02, 0).rotation.x = Math.PI / 2; // moay-ơ
        const fender = part(bike, new THREE.TorusGeometry(R + 0.03, 0.022, 6, 18, Math.PI * 0.75), paint, x, R + 0.02, 0);
        fender.rotation.z = Math.PI * 0.125; // chắn bùn: cung 135° ôm phía trên bánh
      }
      for (const dz of [-0.04, 0.04]) { // phuộc trước
        const fork = part(bike, new THREE.CylinderGeometry(0.014, 0.014, 0.4, 8), chrome, 0.3, 0.36, dz);
        fork.rotation.z = 0.22;
      }
      const shield = part(bike, new THREE.BoxGeometry(0.04, 0.32, 0.24), cream, 0.19, 0.38, 0); // yếm
      shield.rotation.z = -0.28;
      const frame = part(bike, new THREE.BoxGeometry(0.28, 0.05, 0.08), paint, 0.03, 0.27, 0); // khung bước qua
      frame.rotation.z = -0.15;
      part(bike, new THREE.BoxGeometry(0.15, 0.11, 0.12), mat(0x7d8187), -0.02, 0.2, 0); // máy
      part(bike, new THREE.BoxGeometry(0.3, 0.12, 0.17), paint, -0.18, 0.36, 0); // ốp thân sau
      part(bike, new THREE.BoxGeometry(0.34, 0.05, 0.15), black, -0.16, 0.445, 0); // yên dài
      part(bike, new THREE.BoxGeometry(0.15, 0.015, 0.13), chrome, -0.39, 0.43, 0); // baga sau
      part(bike, new THREE.BoxGeometry(0.03, 0.035, 0.08), mat(0xd23b2e), -0.47, 0.4, 0); // đèn hậu
      const pipe = part(bike, new THREE.CylinderGeometry(0.02, 0.024, 0.38, 10), chrome, -0.14, 0.15, 0.09); // ống pô
      pipe.rotation.z = Math.PI / 2 + 0.08;
      part(bike, new THREE.BoxGeometry(0.12, 0.07, 0.14), paint, 0.25, 0.57, 0); // đầu xe
      const lamp = part(bike, new THREE.CylinderGeometry(0.045, 0.045, 0.03, 18), mat(0xfff3b0), 0.315, 0.57, 0); // đèn pha tròn
      lamp.rotation.z = Math.PI / 2;
      const bar = part(bike, new THREE.CylinderGeometry(0.012, 0.012, 0.34, 8), chrome, 0.24, 0.61, 0); // ghi đông
      bar.rotation.x = Math.PI / 2;
      for (const dz of [-0.15, 0.15]) part(bike, new THREE.CylinderGeometry(0.018, 0.018, 0.06, 8), black, 0.24, 0.61, dz).rotation.x = Math.PI / 2; // tay nắm
      const helmet = part(bike, new THREE.SphereGeometry(0.085, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2), mat(0x2e9e5b), -0.14, 0.47, 0);
      helmet.scale.set(1, 0.9, 1);
      bike.rotation.y = 0.5;
      bike.position.set(0.05, 0, 0.05);
      // Biển "XE ÔM" bìa các-tông cắm cạnh xe
      part(g, new THREE.CylinderGeometry(0.015, 0.015, 0.5, 8), mat(0x8d5a2b), -0.42, 0.27, -0.3);
      const sign = makeCanvas(256, 128).getContext('2d');
      sign.fillStyle = '#e9d3a8';
      sign.fillRect(0, 0, 256, 128);
      sign.fillStyle = '#1f1b18';
      sign.font = `900 64px ${FONT}`;
      sign.textAlign = 'center';
      sign.textBaseline = 'middle';
      sign.fillText('XE ÔM', 128, 68);
      part(g, new THREE.BoxGeometry(0.34, 0.17, 0.01), new THREE.MeshLambertMaterial({ map: makeTexture(sign.canvas) }), -0.42, 0.55, -0.29);
      return g;
    },
    // Ô Bị đi tù: biển cấm đi ngược chiều, 2 cọc nón giao thông
    gotojail() {
      const g = new THREE.Group();
      const grey = mat(0x9aa0a8);
      part(g, new THREE.CylinderGeometry(0.14, 0.16, 0.05, 20), mat(0x3b3f46), 0, 0.025, 0);
      part(g, new THREE.CylinderGeometry(0.035, 0.035, 0.95, 12), grey, 0, 0.5, 0);
      const disk = part(g, new THREE.CylinderGeometry(0.3, 0.3, 0.05, 32), mat(0xe03c31), 0, 1.0, 0);
      disk.rotation.x = Math.PI / 2;
      part(g, new THREE.BoxGeometry(0.38, 0.09, 0.02), mat(0xffffff), 0, 1.0, 0.03);
      part(g, new THREE.BoxGeometry(0.38, 0.09, 0.02), mat(0xffffff), 0, 1.0, -0.03);
      const orange = mat(0xf2791c);
      const band = mat(0xffffff);
      for (const x of [-0.42, 0.42]) {
        part(g, new THREE.BoxGeometry(0.26, 0.03, 0.26), orange, x, 0.015, 0.22);
        part(g, new THREE.ConeGeometry(0.1, 0.32, 20), orange, x, 0.19, 0.22);
        part(g, new THREE.CylinderGeometry(0.062, 0.072, 0.05, 20), band, x, 0.2, 0.22);
      }
      return g;
    },
  };

  // --- Hình dựng đứng (tách nền) ---
  const STANDEE_SIZE = 2.3; // rộng hơn ô góc một chút cho nổi bật (hình đặt ở nửa xa nên không che quân)
  const shadowTex = (() => {
    const c = makeCanvas(128, 128);
    const g = c.getContext('2d');
    const grad = g.createRadialGradient(64, 64, 4, 64, 64, 62);
    grad.addColorStop(0, 'rgba(30, 20, 10, .45)');
    grad.addColorStop(1, 'rgba(30, 20, 10, 0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  })();
  function addStandee(type) {
    const img = images[STANDEE_IMAGES[type]];
    if (CORNER_DECOR !== 'standee' || !img) return;
    const tex = new THREE.Texture(img);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = maxAniso;
    tex.needsUpdate = true;
    const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, alphaTest: 0.05 }));
    sprite.center.set(0.5, 0.04);
    sprite.scale.set(STANDEE_SIZE, STANDEE_SIZE, 1);
    const shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1.9, 1.9),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.012;
    const g = new THREE.Group();
    g.add(sprite, shadow);
    addDecor(type, g);
  }
  if (CORNER_DECOR === 'model') for (const [type, build] of Object.entries(MODELS)) addDecor(type, build());

  // Vòng sáng dưới quân của người đang tới lượt
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.3, 0.4, 40),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, side: THREE.DoubleSide }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.visible = false;
  scene.add(ring);

  // Xúc xắc 3D. Mặt đối nhau cộng lại bằng 7. Thứ tự mặt của BoxGeometry: +x, -x, +y, -y, +z, -z
  const FACE_VALUES = [2, 5, 1, 6, 3, 4];
  const FACE_UP = { 1: [0, 0, 0], 2: [0, 0, Math.PI / 2], 3: [-Math.PI / 2, 0, 0], 4: [Math.PI / 2, 0, 0], 5: [0, 0, -Math.PI / 2], 6: [Math.PI, 0, 0] };
  const PIPS = {
    1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]],
    5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]],
  };
  function dieFace(v) {
    const c = makeCanvas(128, 128);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fffdf7';
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = v === 1 || v === 4 ? '#c8102e' : INK; // xúc xắc kiểu Á: mặt 1 và 4 chấm đỏ
    for (const [px, py] of PIPS[v]) {
      ctx.beginPath();
      ctx.arc(64 + px * 32, 64 + py * 32, v === 1 ? 20 : 12, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.lineWidth = 6;
    ctx.strokeStyle = '#d8ccb8';
    ctx.strokeRect(3, 3, 122, 122);
    return new THREE.MeshLambertMaterial({ map: makeTexture(c) });
  }
  const dieMats = FACE_VALUES.map(dieFace);
  const dieGeo = new THREE.BoxGeometry(0.62, 0.62, 0.62);
  const dice = [-1, 1].map((side) => {
    const mesh = new THREE.Mesh(dieGeo, dieMats);
    mesh.castShadow = true;
    const rest = DICE_SPOT.clone().addScaledVector(RIGHT_DIR, side * 0.5);
    rest.y = 0.33;
    mesh.position.copy(rest);
    scene.add(mesh);
    return { mesh, rest, target: new THREE.Quaternion(), anim: null };
  });
  function faceQuat(v) {
    const qFace = new THREE.Quaternion().setFromEuler(new THREE.Euler(...FACE_UP[v]));
    const yaw = view.az + Math.floor(Math.random() * 4) * (Math.PI / 2) + (Math.random() - 0.5) * 0.3;
    return new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw).multiply(qFace);
  }
  function setDice(values, animate) {
    dice.forEach((d, k) => {
      d.target = faceQuat(values[k]);
      if (animate) {
        d.anim = { t: 0, dur: 1 + k * 0.15, axis: new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize() };
      } else {
        d.anim = null;
        d.mesh.quaternion.copy(d.target);
        d.mesh.position.copy(d.rest);
      }
    });
  }
  setDice([5, 2], false);

  // Đổi góc nhìn (chéo ↔ thẳng): xếp lại xúc xắc, vẽ lại chữ ô góc và giữa bàn cho thẳng góc nhìn mới
  function setView(name) {
    if (view.name === name) return;
    Object.assign(view, { name }, VIEWS[name]);
    setDirs(view.az);
    updateViewVectors();
    placeDecor(); // mô hình góc luôn ở nửa xa của ô góc, quay mặt theo góc nhìn mới
    dice.forEach((d, k) => d.rest.copy(DICE_SPOT).addScaledVector(RIGHT_DIR, (k ? 1 : -1) * 0.5).setY(0.33));
    setDice((lastState && lastState.dice) || [5, 2], false);
    drawCenter(centerCtx, 1024);
    centerTex.needsUpdate = true;
    if (lastState) update(lastState, me);
  }

  // ---------- Cập nhật theo trạng thái ván ----------
  let lastState = null;
  let me = null;
  let lastRollKey = null;
  let fontsKey = 0;
  let assetsKey = 0;

  // Các ô người xem được chọn để phá (đang tới lượt mình, vừa bốc thẻ phá đất); không thì null
  function pickTargets() {
    const s = lastState;
    if (!s || !['disaster', 'pickMove'].includes(s.phase) || !s.disasterTargets) return null;
    const cur = s.players[s.turn];
    return cur && cur.id === me ? new Set(s.disasterTargets) : null;
  }

  function update(state, meId) {
    lastState = state;
    me = meId;
    const playerById = (id) => state.players.find((p) => p.id === id);

    for (const t of tiles) {
      const st = state.props[t.idx];
      const owner = st && st.owner ? playerById(st.owner) : null;
      const mortgaged = !!(st && st.mortgaged);
      // Ô có chủ: hiện tiền thuê hiện tại thay cho giá mua (đổi theo số nhà, đủ khu, số ga...)
      const rent = owner && GD.rentInfo ? GD.rentInfo(state.props, t.idx) : null;
      const rentLabel = rent ? rent.label : null;
      const blackout = st && st.blackout ? st.blackout.left || 0 : 0; // bị thẻ Cắt điện: ô tối, chữ MẤT ĐIỆN + số lần đổ còn lại
      const key = `${owner ? owner.color : ''}|${mortgaged}|${blackout}|${rentLabel}|${fontsKey}|${assetsKey}|${view.name}`;
      if (key !== t.texKey) {
        t.texKey = key;
        redrawTile(t, owner, mortgaged, rentLabel, blackout);
      }
      const count = st ? st.houses : 0;
      const propKey = `${owner ? owner.color : ''}|${count}|${mortgaged}`;
      if (propKey !== t.propKey) {
        t.propKey = propKey;
        buildProperty(t, owner, count, mortgaged);
      }
    }

    // Quân cờ. Mỗi bước trong tok.path: { to, fly, pause }. Có chặng đi của server (moveTrail) thì đi đúng
    // chặng đó: tới ô Vận may/Cơ hội, dừng một chút, rồi thẻ dời đi tiếp từng ô.
    const trail = state.moveTrail;
    const alive = new Set();
    state.players.forEach((p, order) => {
      alive.add(p.id);
      let tok = tokens.get(p.id);
      if (!tok) {
        tok = makeToken(p);
        tokens.set(p.id, tok);
        slotPos(p.pos, 0, 1, tok.group.position).setY(TILE_H);
        if (trail && trail.id === p.id) tok.trailSeq = trail.seq; // mới vào xem thì không diễn lại lượt cũ
      }
      tok.order = order;
      tok.group.visible = !p.bankrupt;
      setLabel(tok, p); // đổi tên / vào tù thì vẽ lại bảng tên
      tok.group.scale.setScalar(p.id === me ? 1.12 : 1);
      const from = tok.path.length ? tok.path[tok.path.length - 1].to : tok.shown;
      let steps = null;
      if (trail && trail.id === p.id && trail.seq !== tok.trailSeq && trail.stops.length && GD.trailSteps) {
        tok.trailSeq = trail.seq;
        steps = GD.trailSteps(from, trail.stops);
      } else if (p.pos !== tok.target) {
        const dist = (p.pos - from + 40) % 40;
        steps = [];
        if (dist > 0 && dist <= 12 && !p.inJail) for (let k = 1; k <= dist; k++) steps.push({ to: (from + k) % 40 });
      }
      if (steps) {
        const end = steps.length ? steps[steps.length - 1].to : from;
        if (end !== p.pos) steps.push({ to: p.pos, fly: true }); // lệch thì bay thẳng tới chỗ đúng
        // Quân đang đứng yên (vd vừa lật thẻ ở ô cuối) thì bỏ thời gian chờ còn sót lại, đi ngay
        if (!tok.path.length) tok.wait = 0;
        tok.path.push(...steps);
        // Đường dài (thẻ bắt đi gần hết vòng) thì đi nhanh hơn cho khỏi chờ lâu
        const walking = tok.path.filter((s) => !s.fly).length;
        tok.hopDur = Math.min(0.17, Math.max(0.07, 2.6 / Math.max(1, walking)));
        tok.target = p.pos;
      }
    });
    for (const [id, tok] of tokens) {
      if (!alive.has(id)) {
        scene.remove(tok.group);
        tokens.delete(id);
      }
    }

    // Xúc xắc: lăn khi có dòng nhật ký đổ xúc xắc mới
    const rollLog = [...state.log].reverse().find((l) => l.text.startsWith('🎲') && l.text.includes('đổ được'));
    const rollKey = rollLog ? `${rollLog.t}|${rollLog.text}` : '';
    if (rollKey !== lastRollKey) {
      const first = lastRollKey === null;
      lastRollKey = rollKey;
      if (state.dice) setDice(state.dice, !first);
    }
  }

  // Tải hình: xong hình nào thì vẽ lại chỗ dùng hình đó
  loadImages(
    // token_turtle: chỉ dùng cho con rùa cạnh logo giữa bàn (người chơi giờ là hình nộm, không dùng hình quân)
    ['token_turtle', ...Object.values(ICON_IMAGES), ...Object.values(CORNER_IMAGES),
      ...(CORNER_DECOR === 'standee' ? Object.values(STANDEE_IMAGES) : []), 'center'],
    (name) => {
      if (name.startsWith('standee_')) addStandee(name.slice('standee_'.length));
      if (name === 'center' || name === 'token_turtle') {
        drawCenter(centerCtx, 1024);
        centerTex.needsUpdate = true;
      }
      if (name.startsWith('icon_') || name.startsWith('corner_') || name.startsWith('standee_')) {
        assetsKey += 1;
        if (lastState) update(lastState, me);
      }
    },
  );

  // Phông chữ tải xong thì vẽ lại chữ trên các ô cho đúng phông
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => {
      fontsKey += 1;
      drawCenter(centerCtx, 1024);
      centerTex.needsUpdate = true;
      if (lastState) update(lastState, me);
    });
  }

  // ---------- Chuột: bấm ô để xem, rê chuột để nhấc ô ----------
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  let hovered = null;
  let pointer = null;
  let downAt = null;
  const el = renderer.domElement;

  function pick(ev) {
    const r = el.getBoundingClientRect();
    ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    const hit = raycaster.intersectObjects(tileMeshes, true)[0];
    let o = hit && hit.object;
    while (o && o.userData.idx === undefined) o = o.parent;
    return o ? o.userData.idx : null;
  }
  el.addEventListener('pointerdown', (e) => { downAt = { x: e.clientX, y: e.clientY }; });
  el.addEventListener('pointerup', (e) => {
    if (downAt && Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) < 6) {
      const idx = pick(e);
      if (idx !== null && api.onTileClick) api.onTileClick(idx);
    }
    downAt = null;
  });
  el.addEventListener('pointermove', (e) => { pointer = e; });
  el.addEventListener('pointerleave', () => { pointer = null; hovered = null; el.classList.remove('hover'); });

  // ---------- Khung hình ----------
  // Khung đổi cỡ: chọn góc nhìn (màn hẹp → nhìn thẳng, máy tính → nhìn chéo),
  // rồi tìm khoảng cách camera gần nhất mà cả bàn (kể cả quân đứng ở mép xa) vẫn nằm gọn trong khung.
  // Điện thoại có thêm chế độ "Theo quân": phóng to một vùng FOLLOW_R quanh quân của người đang tới lượt,
  // camera trượt theo quân (góc nhìn vẫn cố định, chỉ dời chỗ). Tắt thì xem cả bàn.
  const FOLLOW_R = 3.7;
  const camTarget = new THREE.Vector3(); // điểm camera đang nhìn (trượt dần tới điểm muốn nhìn)
  const camWant = new THREE.Vector3();
  const cam = { full: 26, follow: 14 }; // khoảng cách camera: xem cả bàn / theo quân
  let follow = (() => { try { return localStorage.getItem('ctp_follow') !== '0'; } catch { return true; } })();
  const followOn = () => follow && view.name === 'straight';

  const boxPts = (r, cx = 0, cz = 0) => {
    const pts = [];
    for (const x of [-r, r]) for (const z of [-r, r]) for (const y of [-0.5, 1.1]) pts.push(new THREE.Vector3(cx + x, y, cz + z));
    return pts;
  };
  // Xem cả bàn: phóng to hết cỡ. Mép xa và 2 bên lấy đủ (kể cả mô hình cao ở 2 góc xa); mép gần người xem
  // (hàng Xuất phát ... Đi tù) cho phép cắt bớt nửa ô góc Xuất phát và Đi tù, chỉ cần thấy đủ các ô giữa
  const fullPts = (() => {
    const pts = [];
    const r = HALF + 0.05;
    const nearX = HALF - CORNER * 0.5; // cắt nửa ô góc gần người xem
    for (const x of [-r, r]) for (const y of [-0.2, 1.1]) pts.push(new THREE.Vector3(x, y, -r)); // 2 góc xa
    for (const x of [-r, r]) pts.push(new THREE.Vector3(x, 0.05, HALF - CORNER)); // 2 bên, sát hàng gần (mép ngoài ô, không có nhà)
    for (const x of [-nearX, nearX]) pts.push(new THREE.Vector3(x, 0.05, r)); // mép gần, đã cắt góc
    return pts;
  })();
  const fitV = new THREE.Vector3();
  function placeCamera(target, dist) {
    camera.position.copy(target).addScaledVector(VIEW_DIR, dist);
    camera.lookAt(target);
    camera.updateMatrixWorld();
  }
  // Khoảng cách camera gần nhất mà mọi điểm pts vẫn nằm gọn trong khung khi nhìn vào target
  function fitDistance(target, pts) {
    const inFrame = (dist) => {
      placeCamera(target, dist);
      return pts.every((p) => {
        fitV.copy(p).project(camera);
        return Math.abs(fitV.x) <= 0.995 && Math.abs(fitV.y) <= 0.995 && Math.abs(fitV.z) < 1;
      });
    };
    let lo = 4;
    let hi = 120;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (inFrame(mid)) hi = mid;
      else lo = mid;
    }
    return hi;
  }
  function fit() {
    const w = box.clientWidth;
    const h = box.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    // Màn hẹp (điện thoại, cùng mốc 1100px với style.css) nhìn thẳng; máy tính luôn nhìn chéo
    setView(window.matchMedia('(max-width: 1100px)').matches ? 'straight' : 'diagonal');
    box.dataset.view = view.name;
    cam.follow = fitDistance(new THREE.Vector3(), boxPts(FOLLOW_R));
    cam.full = fitDistance(VIEW_TARGET, fullPts);
    if (!followOn()) camTarget.copy(VIEW_TARGET);
    camDist = followOn() ? cam.follow : cam.full;
    placeCamera(camTarget, camDist);
  }
  new ResizeObserver(() => fit()).observe(box);

  // Nút đổi "Theo quân" / "Xem cả bàn" (chỉ hiện trên điện thoại)
  const followBtn = document.createElement('button');
  followBtn.className = 'btn ghost view-toggle';
  const labelFollow = () => { followBtn.textContent = follow ? '🔍 Xem cả bàn' : '🎯 Theo quân'; };
  labelFollow();
  followBtn.addEventListener('click', () => {
    follow = !follow;
    try { localStorage.setItem('ctp_follow', follow ? '1' : '0'); } catch { /* bỏ qua */ }
    labelFollow();
  });
  box.appendChild(followBtn);

  // Điểm muốn nhìn ở chế độ theo quân: quân của người đang tới lượt, không đi quá mép bàn
  function followPoint(out) {
    const s = lastState;
    const cur = s && s.players[s.turn];
    const tok = cur && tokens.get(cur.id);
    if (!tok || ['over', 'lobby'].includes(s.phase)) return out.copy(VIEW_TARGET);
    const lim = HALF + 0.1 - FOLLOW_R; // sát mép bàn vừa đủ, không lộ nhiều nền ngoài bàn
    out.set(tok.group.position.x, 0, tok.group.position.z);
    out.x = Math.max(-lim, Math.min(lim, out.x));
    out.z = Math.max(-lim, Math.min(lim, out.z));
    return out;
  }
  let camDist = 26;

  // ---------- Vòng vẽ ----------
  const tmp = new THREE.Vector3();
  const spinQ = new THREE.Quaternion();
  let raf = 0;
  let last = 0;
  let clock = 0;

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - (last || now)) / 1000);
    last = now;
    clock += dt;
    if (!box.clientWidth || !lastState) return;

    if (pointer) {
      hovered = pick(pointer);
      el.classList.toggle('hover', hovered !== null);
    }

    // Ô: nhấc khi rê chuột / ô đang chờ mua, nhấp nháy khi quân vừa dừng
    const pending = lastState.phase === 'buy' ? lastState.pendingBuy : null;
    // Đang chọn ô để phá (thẻ Thiên tai / Có người chống lưng, chỉ người bốc thấy): làm mờ ô không phá được,
    // ô phá được nhấp nhô mời bấm. Chọn xong (hết giai đoạn này) thì trả lại như cũ.
    const picks = pickTargets();
    for (const t of tiles) {
      const target = picks && picks.has(t.idx);
      const want = t.idx === hovered && (!picks || target) ? 0.12
        : t.idx === pending ? 0.07 + 0.04 * Math.sin(clock * 5)
          : target ? 0.05 + 0.04 * Math.sin(clock * 5 + t.idx) : 0;
      t.lift += (want - t.lift) * Math.min(1, dt * 12);
      t.mesh.position.y = TILE_H / 2 + t.lift;
      const dimWant = picks && !target ? 1 : 0;
      if (t.dim !== dimWant) {
        t.dim += (dimWant - t.dim) * Math.min(1, dt * 8);
        if (Math.abs(t.dim - dimWant) < 0.01) t.dim = dimWant;
        const k = 1 - 0.62 * t.dim;
        t.topMat.color.setScalar(k);
        t.sideMat.color.copy(t.sideColor).multiplyScalar(k);
      }
      if (t.flash > 0) {
        t.flash = Math.max(0, t.flash - dt);
        t.topMat.emissiveIntensity = t.flash * 0.7;
      }
      if (t.flag) {
        const s = t.flag.userData.sprite;
        if (s) {
          // Cờ cắm đất: lá cờ co giãn và lắc nhẹ, mặt luôn hướng về người xem
          s.scale.x = s.userData.w * (0.9 + 0.1 * Math.sin(clock * 3 + t.idx));
          s.material.rotation = 0.06 * Math.sin(clock * 2.2 + t.idx * 1.7);
        } else {
          t.flag.rotation.y = 0.5 * Math.sin(clock * 2.4 + t.idx); // cờ nhỏ trên lâu đài: bay quanh cán
        }
      }
    }

    // Quân: đi từng ô, nhảy cong; dừng thì dàn ra các chỗ trống trong ô
    const resting = new Map();
    for (const tok of tokens.values()) {
      if (!tok.path.length && tok.group.visible) {
        if (!resting.has(tok.shown)) resting.set(tok.shown, []);
        resting.get(tok.shown).push(tok);
      }
    }
    for (const list of resting.values()) list.sort((a, b) => a.order - b.order);
    for (const tok of tokens.values()) {
      const pos = tok.group.position;
      tok.figure.rotation.y = view.az; // nhân vật quay mặt về phía người xem
      if (tok.path.length && tok.wait > 0) {
        tok.wait -= dt; // đứng lại ở ô giữa chừng (vd vừa bốc thẻ Vận may)
      } else if (tok.path.length) {
        const step = tok.path[0];
        if (tok.hopT === 0) tok.from.copy(pos);
        tok.hopT += dt / (step.fly ? 0.75 : tok.hopDur || 0.17);
        const k = Math.min(1, tok.hopT);
        slotPos(step.to, 0, 1, tmp);
        pos.lerpVectors(tok.from, tmp, step.fly ? ease(k) : k);
        pos.y = TILE_H + Math.sin(Math.PI * k) * (step.fly ? 2.2 : 0.45);
        if (tok.hopT >= 1) {
          tok.path.shift();
          tok.shown = step.to;
          tok.hopT = 0;
          if (step.pause) {
            tok.wait = step.pause;
            tiles[step.to].flash = 1;
          }
          if (!tok.path.length) tiles[tok.shown].flash = 1;
        }
      } else {
        const list = resting.get(tok.shown) || [tok];
        slotPos(tok.shown, list.indexOf(tok), list.length, tmp).setY(TILE_H);
        pos.lerp(tmp, Math.min(1, dt * 10));
      }
    }

    // Vòng sáng lượt hiện tại
    const cur = lastState.players[lastState.turn];
    const curTok = cur && tokens.get(cur.id);
    ring.visible = !!(curTok && curTok.group.visible && lastState.phase !== 'over' && lastState.phase !== 'lobby');
    if (ring.visible) {
      ring.material.color.set(cur.color);
      ring.position.set(curTok.group.position.x, curTok.group.position.y + 0.012, curTok.group.position.z);
      ring.scale.setScalar(1 + 0.12 * Math.sin(clock * 4));
    }

    // Xúc xắc
    for (const d of dice) {
      if (!d.anim) continue;
      d.anim.t += dt / d.anim.dur;
      const k = Math.min(1, d.anim.t);
      const e = ease(k);
      spinQ.setFromAxisAngle(d.anim.axis, (1 - e) * Math.PI * 6);
      d.mesh.quaternion.copy(d.target).multiply(spinQ);
      d.mesh.position.copy(d.rest).addScaledVector(NEAR_DIR, (1 - e) * 2.4);
      d.mesh.position.y = d.rest.y + Math.abs(Math.sin(e * Math.PI * 3)) * (1 - e) * 1.5;
      if (k >= 1) {
        d.anim = null;
        d.mesh.quaternion.copy(d.target);
        d.mesh.position.copy(d.rest);
      }
    }

    // Camera: theo quân (điện thoại) thì trượt dần tới quân đang tới lượt; không thì đứng yên nhìn cả bàn
    if (followOn()) followPoint(camWant);
    else camWant.copy(VIEW_TARGET);
    const glide = 1 - Math.exp(-dt * 3);
    camTarget.lerp(camWant, glide);
    camDist += ((followOn() ? cam.follow : cam.full) - camDist) * glide;
    placeCamera(camTarget, camDist);

    renderer.render(scene, camera);
  }

  // Vị trí (toạ độ màn hình) ngay trên ô idx, để client.js đặt thông báo cạnh quân cờ
  const projV = new THREE.Vector3();
  api.tileScreenPos = (idx) => {
    if (!raf || !box.clientWidth || !tiles[idx]) return null;
    const info = tiles[idx].info;
    projV.set(info.x, TILE_H + 0.9, info.z).project(camera);
    const r = el.getBoundingClientRect();
    return { x: r.left + ((projV.x + 1) / 2) * r.width, y: r.top + ((1 - projV.y) / 2) * r.height };
  };
  api.update = update;
  // Còn quân nào đang đi (diễn đường đi) không
  api.busy = () => [...tokens.values()].some((tok) => tok.path.length > 0);
  api.setActive = (on) => {
    if (on && !raf) {
      last = 0;
      raf = requestAnimationFrame(frame);
      fit();
    } else if (!on && raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
  };
  api.ok = true;
}

try {
  init();
} catch (err) {
  console.warn('Không bật được bàn cờ 3D, dùng bàn 2D:', err);
  api.ok = false;
}
window.dispatchEvent(new Event('board3d-ready'));
