// Luật chơi cờ tỷ phú, theo luật chuẩn quốc tế + các luật nhà phổ biến (tuỳ chọn).
// Không phụ thuộc mạng để dễ kiểm thử. Mọi hàm nhận `now` để test được thời gian.
const crypto = require('crypto');
const GD = require('./public/game-data');
const { BOARD, GROUPS, CHANCE, CHEST, PLAYER_COLORS, RULE_OPTIONS, CURRENCY: C } = GD;

const MAX_PLAYERS = 6;
const MIN_PLAYERS = 2;
const AUCTION_START_MS = 20000; // đấu giá kéo dài tối đa 20s nếu không ai trả giá
const AUCTION_EXTEND_MS = 10000; // mỗi lần trả giá thì còn ít nhất 10s cho người khác
const AWAY_AUTO_MS = 30000; // người chơi mất kết nối quá 30s thì bot chơi thay, vào lại là lấy lại quyền
const RAP_VOTE_MS = 30000; // thẻ Rap: sau khi lật thẻ, mọi người có 30s để chấm (không chấm = không hay)
const MORTGAGE_INTEREST = 0.1;

class GameError extends Error {}
const fail = (msg) => { throw new GameError(msg); };

const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const deckOrder = (cards) => shuffle(cards.map((_, i) => i));

function randomId(len) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let s = '';
  for (let i = 0; i < len; i++) s += chars[crypto.randomInt(chars.length)];
  return s;
}

function defaultSettings() {
  const s = {};
  for (const [k, opt] of Object.entries(RULE_OPTIONS)) s[k] = opt.values[0];
  return s;
}

function newRoom(id) {
  const room = {
    id,
    hostId: null,
    players: [],
    settings: defaultSettings(),
    phase: 'lobby', // lobby | roll | buy | auction | end | over
    turn: 0,
    log: [],
    chat: [],
    lastActive: Date.now(),
  };
  resetBoard(room);
  return room;
}

function resetBoard(room) {
  room.props = {};
  BOARD.forEach((sq, i) => {
    if (sq.price) room.props[i] = { owner: null, houses: 0, mortgaged: false };
  });
  room.decks = { chance: deckOrder(CHANCE), chest: deckOrder(CHEST) };
  room.bank = { houses: GD.BANK_HOUSES, hotels: GD.BANK_HOTELS };
  room.pot = 0;
  room.trades = [];
  room.dice = null;
  room.canRollAgain = false;
  room.pendingBuy = null;
  room.pendingBuyout = null; // { idx, price }: vừa trả tiền thuê ô phố của người khác, được mua lại
  room.pendingDisaster = null;
  room.pendingKind = null; // 'disaster' (phá nhà) | 'blackout' (cắt điện)
  room.pendingMove = false; // 'cyclo' (thẻ Xích lô du lịch) | 'xeom' (ô Xe ôm truyền thống): đang chờ chọn ô muốn tới
  room.pendingSkip = false; // thẻ Mất lượt (chọn người): đang chờ người bốc chọn ai mất lượt
  room.rap = null; // thẻ Rap: { by, good, bad, votes: { id: true/false }, openAt, endsAt }
  room.moneySnap = null; // mốc tiền để tính khoản thay đổi cho từng dòng nhật ký
  room.auction = null;
  room.lastCard = null;
  room.winnerId = null;
  room.ranking = null;
  room.turn = 0;
  room.moveSeq = 0;
  room.moveTrail = null;
  room.turnKey = null;
  room.turnDeadline = null;
  room.gameEndsAt = null;
}

function resetPlayer(p, startMoney = GD.START_MONEY) {
  Object.assign(p, {
    pos: 0, money: startMoney, inJail: false, jailTurns: 0, jailCards: [],
    bankrupt: false, doublesCount: 0, debtTo: null, skipTurns: 0, // skipTurns: số lượt sắp tới bị bỏ qua (thẻ Mất lượt)
  });
}

// turn: id người đang tới lượt lúc ghi dòng này (để nhật ký chia đúng theo lượt, kể cả việc làm trước khi đổ
// xúc xắc như nộp phạt ra tù, xây nhà). Ngoài ván (phòng chờ, hết ván) thì không có.
function addLog(room, text, turn = inGame(room) && current(room) ? current(room).id : null) {
  const line = { t: Date.now(), text, turn };
  const money = takeMoneyDeltas(room);
  if (money) line.money = money;
  room.log.push(line);
  if (room.log.length > 300) room.log.shift();
}

// Tiền của từng người thay đổi bao nhiêu kể từ lần ghi nhật ký trước. Mỗi dòng nhật ký mang theo khoản tiền của
// đúng việc đó (vd qua Xuất phát +200 là 1 dòng, trả tiền thuê −80 là dòng khác), để trình duyệt thông báo từng
// khoản riêng thay vì cộng dồn.
function takeMoneyDeltas(room) {
  const snap = room.moneySnap;
  room.moneySnap = Object.fromEntries(room.players.map((p) => [p.id, p.money]));
  if (!snap) return null;
  const out = room.players
    .filter((p) => snap[p.id] !== undefined && p.money !== snap[p.id])
    .map((p) => ({ id: p.id, delta: p.money - snap[p.id] }));
  return out.length ? out : null;
}

// Tiền đổi sau dòng nhật ký cuối (vd thẻ bài ghi trước rồi mới trừ tiền) thì gắn vào dòng cuối đó
function flushMoney(room) {
  const money = takeMoneyDeltas(room);
  const last = room.log[room.log.length - 1];
  if (!money || !last) return;
  const merged = new Map((last.money || []).map((m) => [m.id, m.delta]));
  for (const m of money) merged.set(m.id, (merged.get(m.id) || 0) + m.delta);
  const list = [...merged].filter(([, d]) => d).map(([id, delta]) => ({ id, delta }));
  if (list.length) last.money = list;
  else delete last.money;
}

const getPlayer = (room, id) => room.players.find((p) => p.id === id);
const current = (room) => room.players[room.turn];
const alive = (room) => room.players.filter((p) => !p.bankrupt);
const sqName = (i) => BOARD[i].name;
const money = (n) => `${n} ${C}`;
const inGame = (room) => !['lobby', 'over'].includes(room.phase);

// ---------- Phòng chờ ----------

const BOT_NAMES = ['Bot Tèo', 'Bot Tý', 'Bot Sửu', 'Bot Dần', 'Bot Mão', 'Bot Thìn'];
const { NAME_MAX } = GD; // tên dài nhất cỡ "Minh Phương" (treo trên đầu hình nộm nên không cho dài hơn)

// Người chơi chọn màu (không trùng nhau) và hình dáng nhân vật (được trùng, xem PLAYER_SHAPES).
const SHAPE_IDS = GD.PLAYER_SHAPES.map((s) => s.id);
function addPlayer(room, { name, color, shape, isBot = false }) {
  if (room.phase !== 'lobby') fail('Ván đã bắt đầu rồi, đợi ván sau nhé!');
  if (room.players.length >= MAX_PLAYERS) fail('Phòng đã đủ 6 người.');
  name = String(name || '').normalize('NFC').trim().replace(/\s+/g, ' ');
  if (!name) fail('Nhập tên đã bạn ơi.');
  if (name.length > NAME_MAX) fail(`Tên dài quá, tối đa ${NAME_MAX} ký tự.`);
  if (room.players.some((p) => p.name.toLowerCase() === name.toLowerCase())) fail('Tên này có người dùng rồi.');
  const usedColors = room.players.map((p) => p.color);
  if (!PLAYER_COLORS.includes(color)) color = PLAYER_COLORS.find((c) => !usedColors.includes(c));
  if (usedColors.includes(color)) fail('Màu này có người chọn rồi.');
  if (!SHAPE_IDS.includes(shape)) shape = isBot ? SHAPE_IDS[crypto.randomInt(SHAPE_IDS.length)] : SHAPE_IDS[0];
  const p = {
    id: randomId(8),
    token: crypto.randomBytes(16).toString('hex'),
    name,
    color,
    shape,
    connected: true,
    isBot: !!isBot,
  };
  resetPlayer(p, room.settings.startMoney);
  room.players.push(p);
  if (!room.hostId) room.hostId = p.id;
  addLog(room, `👋 ${p.name} vào phòng.`);
  return p;
}

function removePlayer(room, id) {
  const p = getPlayer(room, id);
  if (!p || room.phase !== 'lobby') return;
  room.players = room.players.filter((x) => x.id !== id);
  addLog(room, `🚪 ${p.name} rời phòng.`);
  if (room.hostId === id) {
    // Chủ phòng chỉ là người thật. Không còn ai thật thì dọn luôn bot.
    const human = room.players.find((x) => !x.isBot);
    if (!human) room.players = [];
    room.hostId = human ? human.id : null;
  }
}

function addBot(room) {
  if (room.phase !== 'lobby') fail('Chỉ thêm bot được ở phòng chờ.');
  const name = BOT_NAMES.find((n) => !room.players.some((p) => p.name.toLowerCase() === n.toLowerCase()));
  if (!name) fail('Hết tên bot rồi.');
  return addPlayer(room, { name, isBot: true });
}

function updateSettings(room, input) {
  if (!input || typeof input !== 'object') fail('Tuỳ chọn không hợp lệ.');
  for (const [k, v] of Object.entries(input)) {
    const opt = RULE_OPTIONS[k];
    if (!opt) continue;
    const val = opt.values.find((x) => String(x) === String(v));
    if (val === undefined) fail(`Giá trị không hợp lệ cho "${opt.label}".`);
    room.settings[k] = val;
  }
}

// ---------- Tiền & di chuyển ----------

// toPot: tiền thuế/phạt, nếu bật luật "Hũ tiền" thì dồn vào hũ thay vì ngân hàng.
function pay(room, from, to, amount, { toPot = false } = {}) {
  if (amount <= 0) return;
  if (from) {
    from.money -= amount;
    if (from.money < 0) from.debtTo = to ? to.id : null;
  }
  if (to) to.money += amount;
  else if (toPot && room.settings.jackpot) room.pot += amount;
}

function collectSalary(room, p, landedOnGo) {
  const amount = landedOnGo && room.settings.doubleGo ? GD.GO_SALARY * 2 : GD.GO_SALARY;
  p.money += amount;
  addLog(room, landedOnGo && room.settings.doubleGo
    ? `🤑 ${p.name} dừng đúng Xuất phát, lĩnh lương gấp đôi ${money(amount)}! Sếp hôm nay vui.`
    : `💸 ${p.name} qua Xuất phát, nhận ${money(amount)} lương. Hết tháng nhanh thế!`);
}

// Ghi lại từng chặng đi trong lượt (đi xúc xắc, thẻ bài dời tiếp, bị đưa đi tù)
// để trình duyệt diễn lại đúng đường đi thay vì nhảy thẳng tới ô cuối.
function addTrail(room, p, to, mode) {
  if (room.moveTrail && room.moveTrail.id === p.id) room.moveTrail.stops.push({ to, mode });
}

function moveForward(room, p, steps) {
  const next = p.pos + steps;
  if (next >= 40) collectSalary(room, p, next % 40 === 0);
  p.pos = next % 40;
  addTrail(room, p, p.pos, 'walk');
}

// salary: qua Xuất phát có nhận lương không (xe ôm thì không)
function moveTo(room, p, dest, { salary = true } = {}) {
  if (salary && dest <= p.pos) collectSalary(room, p, dest === 0); // vòng qua Xuất phát
  p.pos = dest;
  addTrail(room, p, dest, 'walk');
}

function sendToJail(room, p, reason) {
  addTrail(room, p, GD.JAIL_POS, 'jail');
  p.pos = GD.JAIL_POS;
  p.inJail = true;
  p.jailTurns = 0;
  p.doublesCount = 0;
  if (current(room) === p) room.canRollAgain = false;
  addLog(room, `👮 ${p.name} ${reason} Bị đưa đi tù.`);
}

function groupIndexes(group) {
  return BOARD.map((sq, i) => (sq.group === group ? i : -1)).filter((i) => i >= 0);
}

function ownsGroup(room, ownerId, group) {
  return groupIndexes(group).every((i) => room.props[i].owner === ownerId);
}

function countOwned(room, ownerId, type) {
  return BOARD.filter((sq, i) => sq.type === type && room.props[i].owner === ownerId).length;
}

function calcRent(room, idx, diceTotal) {
  const sq = BOARD[idx];
  const st = room.props[idx];
  if (sq.type === 'prop') {
    if (st.houses > 0) return sq.rent[st.houses];
    return ownsGroup(room, st.owner, sq.group) ? sq.rent[0] * 2 : sq.rent[0];
  }
  if (sq.type === 'rail') return 25 * 2 ** (countOwned(room, st.owner, 'rail') - 1);
  if (sq.type === 'util') return diceTotal * (countOwned(room, st.owner, 'util') === 2 ? 10 : 4);
  return 0;
}

const RENT_QUIPS = [
  'Chủ nhà dặn: "Điện nước tính riêng nhé em!"',
  'Chủ nhà nhắn thêm: "Tháng sau tăng giá nha."',
  'Chủ nhà đếm tiền mà mắt sáng như đèn pha.',
  'Người trả tiền rưng rưng như vừa mất sổ đỏ.',
  'Chủ nhà nhắc: "Không được nuôi chó mèo đâu đấy."',
  'Hai bên bắt tay, nhưng chỉ một bên cười.',
];

// fixedRent: dùng cho thẻ bài có cách tính riêng (ga x2, điện nước x10)
function chargeRent(room, p, idx, diceTotal, fixedRent) {
  const st = room.props[idx];
  const owner = getPlayer(room, st.owner);
  if (!owner || owner === p || owner.bankrupt) return;
  if (st.mortgaged) {
    addLog(room, `😌 ${sqName(idx)} đang cắm sổ đỏ nên ${p.name} ở chùa miễn phí.`);
    offerBuyout(room, p, idx); // đất đang cắm sổ: được mua với giá chuộc sổ
    return;
  }
  if (st.blackout) {
    addLog(room, `🕯️ ${sqName(idx)} đang mất điện nên ${p.name} không phải trả tiền thuê.`);
    offerBuyout(room, p, idx); // mất điện vẫn được hỏi mua lại
    return;
  }
  const rent = fixedRent !== undefined ? fixedRent : calcRent(room, idx, diceTotal);
  pay(room, p, owner, rent);
  addLog(room, `🏠 ${p.name} trả ${owner.name} ${money(rent)} ở ${sqName(idx)}. ${pick(RENT_QUIPS)}`);
  offerBuyout(room, p, idx);
}

// Trả thuê xong (hoặc ô đang mất điện / đang cắm sổ) được hỏi mua lại cả ô: chỉ ô phố chưa lên khách sạn,
// người đang đi lượt, không đang nợ.
// Ô đang cắm sổ: mua ngang giá chuộc sổ (110% giá đất + nhà), tiền trả ngân hàng, ô hết cắm sổ về tay người mua.
function offerBuyout(room, p, idx) {
  const st = room.props[idx];
  if (GD.buyoutPrice(idx, st.houses, st.buyouts || 0) === null || current(room) !== p || p.money < 0) return;
  room.pendingBuyout = st.mortgaged
    ? { idx: Number(idx), price: GD.unmortgageCost(BOARD[idx], st.houses), mortgaged: true }
    : { idx: Number(idx), price: GD.buyoutPrice(idx, st.houses, st.buyouts || 0) };
}

// Mua lại ô phố của người khác (cả nhà trên đó), tiền trả thẳng cho chủ cũ. Nhà giữ nguyên trên đất.
function buyout(room, p) {
  const b = room.pendingBuyout;
  const st = room.props[b.idx];
  const owner = getPlayer(room, st.owner);
  if (p.money < b.price) fail('Không đủ tiền mua lại. Cắm sổ đất khác hoặc bỏ qua.');
  const houses = st.houses ? ` cùng ${st.houses} nhà` : '';
  if (b.mortgaged) {
    // Chuộc sổ từ ngân hàng: tiền trả ngân hàng (chủ cũ đã vay 90% lúc cắm), ô hết cắm sổ, sang tên người mua
    pay(room, p, null, b.price);
    Object.assign(st, { owner: p.id, mortgaged: false });
    room.pendingBuyout = null;
    addLog(room, `🏦 ${p.name} chuộc sổ đỏ ${sqName(b.idx)}${houses} của ${owner.name} từ ngân hàng, giá ${money(b.price)}. Đất về tay ${p.name}.`);
    updateBlackouts(room);
    allowBuildIfGroupDone(room, p, b.idx);
    return;
  }
  pay(room, p, owner, b.price);
  st.owner = p.id;
  st.buyouts = (st.buyouts || 0) + 1; // lần mua lại sau giá đất tăng thêm 20% giá gốc
  room.pendingBuyout = null;
  addLog(room, `🤝 ${p.name} mua lại ${sqName(b.idx)}${houses} của ${owner.name} giá ${money(b.price)}. ${pick(['Tiền tươi thóc thật!', 'Sổ đỏ sang tên trong một nốt nhạc.', 'Chủ cũ cầm tiền mà lòng nặng trĩu.', 'Có tiền mua tiên cũng được.'])}`);
  updateBlackouts(room); // đổi chủ: có điện lại luôn
  allowBuildIfGroupDone(room, p, b.idx);
}

// Vừa có được ô đang đứng (mua đất trống, mua lại, chuộc ra mua) mà gom đủ khu màu thì xây luôn trong lượt,
// tới 4 nhà (khách sạn vẫn phải đợi lần đứng vào sau)
function allowBuildIfGroupDone(room, p, idx) {
  const sq = BOARD[idx];
  if (sq.type !== 'prop' || room.landedIdx !== idx || p.pos !== idx || !ownsGroup(room, p.id, sq.group)) return;
  if (room.props[idx].houses >= 4) return;
  room.landedHouses = 0;
  addLog(room, `🎯 ${p.name} gom đủ khu ${GROUPS[sq.group].name}, được xây nhà ở ${sq.name} luôn!`);
}

function landOn(room, p, diceTotal) {
  const idx = p.pos;
  const sq = BOARD[idx];
  if (current(room) === p) {
    // Ô vừa dừng chân trong lượt này (chỉ được xây nhà ở đây) và số nhà lúc vừa đứng vào:
    // -1 = lúc đứng vào chưa phải đất của mình (lần đầu đứng vào chỉ được mua, chưa được xây)
    room.landedIdx = idx;
    const own = room.props[idx];
    room.landedHouses = own && own.owner === p.id ? own.houses : -1;
  }
  switch (sq.type) {
    case 'prop':
    case 'rail':
    case 'util': {
      const st = room.props[idx];
      if (!st.owner) room.pendingBuy = idx;
      else if (st.owner !== p.id) chargeRent(room, p, idx, diceTotal);
      else addLog(room, `😎 ${p.name} về thăm ${sq.name} của mình, ngắm nghía tài sản.`);
      break;
    }
    case 'tax':
      pay(room, p, null, sq.amount, { toPot: true });
      addLog(room, `${sq.icon} ${p.name} dính ${sq.name}: nộp ${money(sq.amount)}.`);
      break;
    case 'chance':
    case 'chest':
      drawCard(room, p, sq.type, diceTotal);
      break;
    case 'gotojail':
      sendToJail(room, p, 'bị tuýt còi, đi tù!');
      break;
    case 'free':
      // Xe ôm truyền thống: như thẻ Xích lô du lịch, chọn 1 ô bất kỳ để tới. Bật luật hũ tiền thì ẵm hũ trước.
      if (room.settings.jackpot && room.pot > 0) {
        const pot = room.pot;
        room.pot = 0;
        p.money += pot;
        addLog(room, `💰 ${p.name} tới chỗ xe ôm, nhặt được HŨ TIỀN ${money(pot)}! Cả phố ghen tị.`);
      }
      // Hỏi có trả tiền xe (150 củ) để được chở đi không; không đủ tiền thì thôi
      if (current(room) === p) {
        if (p.money >= sq.fare) room.pendingMove = 'xeomAsk';
        else addLog(room, `🛵 ${p.name} tới chỗ xe ôm nhưng không đủ ${money(sq.fare)} tiền xe, đành đứng nhìn.`);
      }
      break;
    default:
      break;
  }
}

function nearest(pos, type) {
  let dest = pos;
  do dest = (dest + 1) % 40; while (BOARD[dest].type !== type);
  return dest;
}

function drawCard(room, p, deck, diceTotal) {
  const cards = deck === 'chance' ? CHANCE : CHEST;
  const order = room.decks[deck];
  const cardIdx = order.shift();
  const card = cards[cardIdx];
  if (card.a.t !== 'jailCard') order.push(cardIdx); // thẻ ra tù giữ lại cho tới khi dùng
  room.lastCard = { deck, text: card.text, playerId: p.id, at: Date.now() };
  // Đánh dấu chặng tới ô thẻ: trình duyệt dừng quân ở đây, lật thẻ cho cả bàn đọc rồi mới cho quân làm theo thẻ
  const trail = room.moveTrail;
  if (trail && trail.id === p.id && trail.stops.length) {
    trail.stops[trail.stops.length - 1].card = { deck, text: card.text, a: card.a };
  }
  addLog(room, `${deck === 'chance' ? '🍀 Vận may' : '🏮 Cơ hội'} → ${p.name}: ${card.text}`);
  const cardLine = room.log[room.log.length - 1];
  applyCard(room, p, deck, cardIdx, card, diceTotal);
  // Thẻ dính tới tiền (nhận / nộp / sửa nhà / trả hoặc thu mỗi người) luôn có thông báo tiền cho người bốc,
  // kể cả không mất đồng nào (±0)
  if (['money', 'repairs', 'payEach', 'collectEach'].includes(card.a.t)) {
    flushMoney(room);
    const from = room.log.indexOf(cardLine);
    const lines = from >= 0 ? room.log.slice(from) : [room.log[room.log.length - 1]];
    if (!lines.some((l) => l.money && l.money.some((m) => m.id === p.id))) {
      const last = room.log[room.log.length - 1];
      last.money = [...(last.money || []), { id: p.id, delta: 0 }];
    }
  }
}

function applyCard(room, p, deck, cardIdx, card, diceTotal) {
  const a = card.a;
  switch (a.t) {
    case 'money':
      if (a.n >= 0) p.money += a.n;
      else pay(room, p, null, -a.n, { toPot: true });
      break;
    case 'move':
      moveTo(room, p, a.to);
      landOn(room, p, diceTotal);
      break;
    case 'back':
      p.pos = (p.pos - a.n + 40) % 40;
      addTrail(room, p, p.pos, 'back');
      landOn(room, p, diceTotal);
      break;
    case 'jail':
      sendToJail(room, p, 'bị tóm!');
      break;
    case 'jailCard':
      p.jailCards.push({ deck, cardIdx });
      break;
    case 'nearestRail': {
      const dest = nearest(p.pos, 'rail');
      moveTo(room, p, dest);
      const st = room.props[dest];
      if (!st.owner) room.pendingBuy = dest;
      else if (st.owner !== p.id) chargeRent(room, p, dest, diceTotal, calcRent(room, dest, diceTotal) * 2);
      break;
    }
    case 'nearestUtil': {
      const dest = nearest(p.pos, 'util');
      moveTo(room, p, dest);
      const st = room.props[dest];
      if (!st.owner) room.pendingBuy = dest;
      else if (st.owner !== p.id && !st.mortgaged) {
        const [d1, d2] = rollDice();
        addLog(room, `🎲 ${p.name} đổ lại được ${d1} + ${d2}, nhân 10.`);
        chargeRent(room, p, dest, d1 + d2, (d1 + d2) * 10);
      } else if (st.owner !== p.id) chargeRent(room, p, dest, diceTotal);
      break;
    }
    case 'repairs': {
      let total = 0;
      for (const [i, st] of Object.entries(room.props)) {
        if (st.owner !== p.id || BOARD[i].type !== 'prop') continue;
        total += st.houses === 5 ? a.hotel : st.houses * a.house;
      }
      pay(room, p, null, total, { toPot: true });
      addLog(room, total
        ? `🔧 ${p.name} tốn ${money(total)} sửa nhà.`
        : `😅 ${p.name} chưa có cái nhà nào để sửa, thoát nạn!`);
      break;
    }
    case 'payEach':
      for (const o of alive(room)) if (o !== p) pay(room, p, o, a.n);
      break;
    case 'collectEach':
      for (const o of alive(room)) if (o !== p) pay(room, o, p, a.n);
      break;
    case 'cyclo':
      room.pendingMove = 'cyclo'; // chờ người bốc bấm ô muốn tới
      break;
    case 'skipSelf':
      p.skipTurns = 1; // không cộng dồn: đang mất lượt rồi thì vẫn chỉ mất 1 lượt
      if (current(room) === p) room.canRollAgain = false; // ngủ quên thì đổ đôi cũng không được đổ tiếp
      break;
    case 'skipOther':
      // Chờ người bốc chọn 1 người khác (chưa bị mất lượt) để bắt mất lượt tiếp theo
      if (skipTargets(room, p).length) room.pendingSkip = true;
      else addLog(room, `🍻 Ai cũng đang say sẵn rồi, không rủ thêm được ai. Thẻ của ${p.name} bỏ phí.`);
      break;
    case 'rap': {
      // Người bốc rap cho cả bàn nghe (nói qua loa / gọi điện), những người còn lại bấm chấm: hay thì cho a.good,
      // không hay thì cho a.bad. Hết giờ ai chưa chấm tính là không hay.
      const openAt = Date.now() + GD.cardPause(card) * 1000;
      room.rap = { by: p.id, good: a.good, bad: a.bad, votes: {}, openAt, endsAt: openAt + RAP_VOTE_MS };
      if (!alive(room).some((o) => o !== p)) room.rap = null;
      break;
    }
    case 'disaster':
    case 'blackout':
      // Chờ người bốc chọn ô (nhớ bộ thẻ và kiểu thẻ: Vận may = thiên tai, Cơ hội = có người chống lưng / cắt điện)
      if (disasterTargets(room, p, a.t).length) {
        room.pendingDisaster = deck;
        room.pendingKind = a.t;
      } else {
        addLog(room, `🌤️ Không có đất nào của đối thủ để ${a.t === 'blackout' ? 'cắt điện' : 'phá'}, thẻ của ${p.name} bỏ phí.`);
      }
      break;
    default:
      break;
  }
}

// ---------- Thẻ tấn công: Thiên tai / Có người chống lưng (phá nhà), Cắt điện ----------
// Ô chọn được: đất của người chơi khác còn đang chơi.
// - Phá nhà: chỉ đất màu (không tính ga, điện nước), chưa lên khách sạn.
// - Cắt điện: ô bất kỳ của đối thủ (kể cả khách sạn, ga, điện nước), trừ ô đang mất điện sẵn.
function disasterTargets(room, p, kind = room.pendingKind || 'disaster') {
  return Object.keys(room.props).map(Number).filter((i) => {
    const st = room.props[i];
    if (!st.owner || st.owner === p.id) return false;
    if (kind === 'blackout') {
      if (st.blackout) return false;
    } else if (BOARD[i].type !== 'prop' || st.houses >= 5 || st.mortgaged) return false; // không phá khách sạn, ô đang cắm sổ
    const o = getPlayer(room, st.owner);
    return o && !o.bankrupt;
  });
}

// Cắt điện: ô mất điện cho tới khi CHỦ ô đó bấm đổ xúc xắc đủ BLACKOUT_ROLLS lần (mọi lần đổ đều tính: đổ đôi
// được đổ thêm, đổ cầu đôi trong tù). Ô đổi chủ (mua lại, trao đổi, phá sản) thì có điện lại luôn.
// st.blackout = { by: id người cắt, owner: id chủ lúc bị cắt, left: số lần đổ còn lại }
const BLACKOUT_ROLLS = 5;

function applyBlackout(room, p, idx) {
  const st = room.props[idx];
  const owner = getPlayer(room, st.owner);
  st.blackout = { by: p.id, owner: owner.id, left: BLACKOUT_ROLLS };
  addLog(room, `🔌 Cắt điện! ${p.name} cắt điện ${sqName(idx)} của ${owner.name}, ${owner.name} đổ xúc xắc ${BLACKOUT_ROLLS} lần nữa mới có điện lại.`);
}

// Chủ ô mất điện vừa bấm đổ xúc xắc: bớt 1 lần, hết thì có điện
function rollBlackouts(room, p) {
  updateBlackouts(room);
  for (const [i, st] of Object.entries(room.props)) {
    if (!st.blackout || st.owner !== p.id) continue;
    st.blackout.left -= 1;
    if (st.blackout.left <= 0) {
      delete st.blackout;
      addLog(room, `💡 ${sqName(i)} có điện trở lại (${p.name} đã đổ đủ ${BLACKOUT_ROLLS} lần).`);
    }
  }
}

// Ô về ngân hàng (chủ phá sản / bị san phẳng) hoặc đổi chủ (mua lại, trao đổi) thì có điện lại luôn
function updateBlackouts(room) {
  for (const [i, st] of Object.entries(room.props)) {
    if (!st.blackout) continue;
    if (!st.owner) delete st.blackout;
    else if (st.blackout.owner !== st.owner) {
      delete st.blackout;
      addLog(room, `💡 ${sqName(i)} đổi chủ nên có điện trở lại.`);
    }
  }
}

// Phá 1 bậc: còn 2–4 nhà thì bớt 1 nhà; đất trống hoặc 1 nhà thì xoá công trình và người kia mất luôn đất
function applyDisaster(room, p, idx) {
  idx = Number(idx);
  const kind = room.pendingKind || 'disaster';
  if (!disasterTargets(room, p, kind).includes(idx)) {
    fail(kind === 'blackout' ? 'Không cắt điện được ô này (chỉ ô của đối thủ, chưa bị cắt điện).'
      : 'Không phá được ô này (chỉ phá đất của người khác, không phá khách sạn).');
  }
  if (kind === 'blackout') {
    applyBlackout(room, p, idx);
    room.pendingDisaster = null;
    room.pendingKind = null;
    return;
  }
  const st = room.props[idx];
  const sq = BOARD[idx];
  const owner = getPlayer(room, st.owner);
  const how = room.pendingDisaster === 'chest' ? '🕴️ Có người chống lưng!' : '🌪️ Thiên tai!';
  if (st.houses >= 2) {
    st.houses -= 1;
    room.bank.houses += 1;
    addLog(room, `${how} ${p.name} phá 1 nhà của ${owner.name} ở ${sq.name}, còn ${st.houses} nhà.`);
  } else {
    if (st.houses === 1) room.bank.houses += 1;
    Object.assign(st, { owner: null, houses: 0, mortgaged: false, buyouts: 0 });
    delete st.blackout;
    addLog(room, `${how} ${p.name} san phẳng ${sq.name}, ${owner.name} mất luôn mảnh đất.`);
  }
  room.pendingDisaster = null;
  room.pendingKind = null;
}

// Máy chọn hộ (bot, hết giờ): phá nhà thì ưu tiên làm người kia mất đất (nhất là đất đang đủ khu), rồi tới ô
// nhiều nhà; cắt điện thì chọn ô đang thu tiền thuê cao nhất
function bestDisasterTarget(room, p) {
  const score = (i) => {
    const st = room.props[i];
    const sq = BOARD[i];
    if (room.pendingKind === 'blackout') return st.mortgaged ? 0 : calcRent(room, i, 7);
    if (st.houses >= 2) return GROUPS[sq.group].houseCost + st.houses * 10;
    const full = ownsGroup(room, st.owner, sq.group) ? 400 : 0;
    return (st.mortgaged ? GD.mortgageValue(sq) : sq.price) + st.houses * GROUPS[sq.group].houseCost + full;
  };
  return disasterTargets(room, p).sort((a, b) => score(b) - score(a))[0];
}

// Sau khi đi xong (và mua/đấu giá xong): còn được đổ tiếp không?
function afterMove(room, p) {
  if (room.pendingBuy !== null) room.phase = 'buy';
  else if (room.pendingBuyout) room.phase = 'buyout';
  else if (room.rap) room.phase = 'rap';
  else if (room.pendingSkip) room.phase = 'pickSkip';
  else if (room.pendingMove === 'xeomAsk') room.phase = 'xeomAsk';
  else if (room.pendingMove) room.phase = 'pickMove';
  else if (room.pendingDisaster) room.phase = 'disaster';
  else room.phase = room.canRollAgain && !p.inJail ? 'roll' : 'end';
}

function rollDice() {
  return [crypto.randomInt(1, 7), crypto.randomInt(1, 7)];
}

// ---------- Đấu giá (luật chuẩn) ----------

function startAuction(room, idx, now) {
  room.pendingBuy = null;
  room.phase = 'auction';
  room.auction = { idx, highBid: 0, highBidder: null, passed: [], endsAt: now + AUCTION_START_MS };
  addLog(room, `🔨 ĐẤU GIÁ ${sqName(idx)} (giá gốc ${money(BOARD[idx].price)})! Ai trả cao nhất thì về tay người đó.`);
}

function auctionDone(room, now) {
  const a = room.auction;
  if (!a) return false;
  if (now >= a.endsAt) return true;
  const stillIn = alive(room).filter((p) => p.connected && !a.passed.includes(p.id) && p.id !== a.highBidder);
  return stillIn.length === 0;
}

function finishAuction(room) {
  const a = room.auction;
  const winner = a.highBidder && getPlayer(room, a.highBidder);
  if (winner && !winner.bankrupt && winner.money >= a.highBid) {
    winner.money -= a.highBid;
    room.props[a.idx].owner = winner.id;
    addLog(room, `🔨 Chốt! ${winner.name} thắng đấu giá ${sqName(a.idx)} với ${money(a.highBid)}. ${a.highBid < BOARD[a.idx].price ? 'Mua rẻ như cho!' : 'Đắt nhưng đáng.'}`);
  } else {
    addLog(room, `🔨 Không ai trả giá, ${sqName(a.idx)} vẫn để trống.`);
  }
  room.auction = null;
  afterMove(room, current(room));
  checkRailWin(room);
}

function bid(room, p, amount, now) {
  const a = room.auction;
  if (room.phase !== 'auction' || !a) fail('Không có phiên đấu giá nào.');
  if (a.passed.includes(p.id)) fail('Bạn đã bỏ cuộc đấu giá này.');
  amount = Math.floor(Number(amount));
  if (!Number.isFinite(amount) || amount <= a.highBid) fail(`Phải trả cao hơn ${money(a.highBid)}.`);
  if (amount > p.money) fail('Không đủ tiền trả giá đó.');
  a.highBid = amount;
  a.highBidder = p.id;
  a.endsAt = Math.max(a.endsAt, now + AUCTION_EXTEND_MS);
  addLog(room, `🙋 ${p.name} trả ${money(amount)} cho ${sqName(a.idx)}.`);
}

function passAuction(room, p) {
  const a = room.auction;
  if (room.phase !== 'auction' || !a) fail('Không có phiên đấu giá nào.');
  if (a.highBidder === p.id) fail('Bạn đang trả giá cao nhất, cứ đợi thôi.');
  if (!a.passed.includes(p.id)) a.passed.push(p.id);
}

// ---------- Kết thúc lượt / phá sản / tổng tài sản ----------

function nextTurn(room) {
  const p = current(room);
  if (p) p.doublesCount = 0;
  room.canRollAgain = false;
  room.pendingBuy = null;
  room.pendingBuyout = null;
  room.landedIdx = null;
  room.landedHouses = -1;
  room.pendingDisaster = null;
  room.pendingKind = null;
  room.rap = null;
  room.pendingSkip = false;
  room.pendingMove = false;
  if (alive(room).length === 0) return;
  let i = room.turn;
  // Người bị thẻ Mất lượt thì bỏ qua (mỗi lần bỏ qua trừ 1). Chặn vòng lặp vô tận cho chắc.
  for (let guard = 0; guard < room.players.length * 4; guard++) {
    do i = (i + 1) % room.players.length; while (room.players[i].bankrupt);
    const q = room.players[i];
    if (!q.skipTurns) break;
    q.skipTurns -= 1;
    addLog(room, `💤 ${q.name} mất lượt này, ngồi xem người khác chơi.`, q.id);
  }
  room.turn = i;
  room.phase = 'roll';
}

function buildingValue(sq, st) {
  return sq.type === 'prop' ? st.houses * GROUPS[sq.group].houseCost : 0;
}

function netWorth(room, p) {
  let worth = p.money;
  for (const [i, st] of Object.entries(room.props)) {
    if (st.owner !== p.id) continue;
    const sq = BOARD[i];
    // Ô cắm sổ (cả đất lẫn nhà): giá trị còn lại sau khi chuộc (chuộc tốn hơn giá trị nên tính 0)
    if (st.mortgaged) worth += Math.max(0, sq.price + buildingValue(sq, st) - GD.unmortgageCost(sq, st.houses));
    else worth += sq.price + buildingValue(sq, st);
  }
  return worth;
}

// ---------- Thẻ Rap: cả bàn chấm điểm ----------

// Thẻ Xích lô du lịch: đi tới ô bất kỳ (theo chiều đi, qua Xuất phát vẫn nhận lương), rồi làm theo ô đó như thường
// Ô chọn được: trừ ô đang đứng, các nhà ga (để luật gom đủ 4 ga không thành quá dễ) và ô Bị đi tù
function moveTargets(room, p) {
  return BOARD.map((_, i) => i).filter((i) => i !== p.pos && BOARD[i].type !== 'rail' && BOARD[i].type !== 'gotojail');
}
function applyCycloMove(room, p, idx) {
  idx = Number(idx);
  if (!moveTargets(room, p).includes(idx)) fail('Không chọn được ô này (ô đang đứng, nhà ga, ô Bị đi tù).');
  const via = room.pendingMove;
  room.pendingMove = false;
  room.moveSeq += 1;
  room.moveTrail = { id: p.id, seq: room.moveSeq, stops: [] };
  addLog(room, via === 'xeom'
    ? `🛵 ${p.name} vẫy xe ôm, bác tài phóng một mạch tới ${sqName(idx)}.`
    : `🛺 ${p.name} lên xích lô dạo phố, bác tài đạp tới ${sqName(idx)}.`);
  // Xích lô (thẻ miễn phí) qua Xuất phát vẫn nhận lương; xe ôm (trả tiền) thì không.
  moveTo(room, p, idx, { salary: via !== 'xeom' });
  landOn(room, p, room.dice ? room.dice[0] + room.dice[1] : 7);
}
// Bot / hết giờ: tới đất trống mua được (đắt nhất), không có thì về Xuất phát lĩnh lương
function bestMoveTarget(room, p) {
  const ok = new Set(moveTargets(room, p));
  const buyable = BOARD.map((sq, i) => i)
    .filter((i) => ok.has(i) && room.props[i] && !room.props[i].owner && BOARD[i].price <= p.money - 120)
    .sort((a, b) => BOARD[b].price - BOARD[a].price);
  return buyable.length ? buyable[0] : (p.pos === 0 ? 10 : 0);
}

// Thẻ Mất lượt (chọn người): bắt 1 người khác mất lượt tiếp theo của họ
// Người có thể bị chọn: còn chơi, không phải mình, chưa đang bị mất lượt
function skipTargets(room, p) {
  return alive(room).filter((o) => o !== p && !o.skipTurns);
}

function applySkipOther(room, p, targetId) {
  const t = getPlayer(room, targetId);
  if (!t || !skipTargets(room, p).includes(t)) fail('Chọn 1 người khác đang chơi và chưa bị mất lượt.');
  t.skipTurns = 1;
  room.pendingSkip = false;
  addLog(room, `🍻 ${p.name} rủ ${t.name} đi nhậu, ${t.name} say bí tỉ, mất lượt tiếp theo.`);
}

// Bot / hết giờ: bắt người giàu nhất mất lượt
function bestSkipTarget(room, p) {
  return skipTargets(room, p).sort((a, b) => netWorth(room, b) - netWorth(room, a))[0].id;
}

// Người này đang do máy điều khiển? (bot thật, hoặc người thật mất kết nối quá AWAY_AUTO_MS)
function autoPlayed(p, now = Date.now()) {
  return !!p.isBot || (!p.connected && !!p.disconnectedAt && now - p.disconnectedAt >= AWAY_AUTO_MS);
}

function rapVoters(room) {
  return room.rap ? alive(room).filter((o) => o.id !== room.rap.by) : [];
}

function rapVote(room, p, good) {
  const r = room.rap;
  if (room.phase !== 'rap' || !r) fail('Không có ai đang rap.');
  if (p.id === r.by) fail('Tự chấm cho mình thì không được đâu!');
  if (p.id in r.votes) fail('Bạn chấm rồi.');
  r.votes[p.id] = !!good;
  const rapper = getPlayer(room, r.by);
  addLog(room, good ? `🔥 ${p.name} thấy ${rapper.name} rap hay, cho ${money(r.good)}.` : `😐 ${p.name} thấy ${rapper.name} rap chưa tới, cho ${money(r.bad)}.`);
  if (rapVoters(room).every((o) => o.id in r.votes)) finishRap(room);
}

// Chấm xong (hoặc hết giờ): mỗi người trả tiền cho người rap theo điểm mình chấm, rồi lượt đi tiếp
function finishRap(room) {
  const r = room.rap;
  const rapper = getPlayer(room, r.by);
  for (const o of rapVoters(room)) {
    if (!(o.id in r.votes)) {
      r.votes[o.id] = false;
      addLog(room, `😶 ${o.name} không chấm, tính là chưa hay: cho ${rapper.name} ${money(r.bad)}.`);
    }
  }
  let total = 0;
  for (const o of rapVoters(room)) {
    const n = r.votes[o.id] ? r.good : r.bad;
    pay(room, o, rapper, n);
    total += n;
  }
  const fans = Object.values(r.votes).filter(Boolean).length;
  addLog(room, `🎤 ${rapper.name} rap xong, ${fans}/${Object.keys(r.votes).length} người khen hay, thu về ${money(total)}.`);
  room.rap = null;
  afterMove(room, rapper);
}

function finishGame(room, winner, reason) {
  room.phase = 'over';
  room.winnerId = winner.id;
  room.pendingBuy = null;
  room.pendingBuyout = null;
  room.rap = null;
  room.pendingSkip = false;
  room.pendingMove = false;
  room.auction = null;
  room.turnDeadline = null;
  room.ranking = room.players
    .map((p) => ({ id: p.id, worth: p.bankrupt ? 0 : netWorth(room, p) }))
    .sort((a, b) => b.worth - a.worth);
  addLog(room, `🏆 ${winner.name} trở thành TỶ PHÚ HÀ NỘI${reason}! Cả phố cổ mở tiệc ăn mừng.`);
}

function checkWinner(room) {
  const left = alive(room);
  if (left.length === 1) {
    finishGame(room, left[0], '');
    return true;
  }
  return false;
}

// Luật nhà "Gom đủ 4 nhà ga thì thắng": ai sở hữu cả 4 ga (kể cả ga đang cắm sổ) là thắng ngay.
// Gọi sau mọi lúc có người nhận thêm ga: mua, thắng đấu giá, trao đổi, nhận tài sản người phá sản.
const RAIL_COUNT = BOARD.filter((sq) => sq.type === 'rail').length;
function checkRailWin(room) {
  if (!room.settings.railWin || room.phase === 'over') return false;
  const p = alive(room).find((x) => countOwned(room, x.id, 'rail') === RAIL_COUNT);
  if (!p) return false;
  const names = BOARD.filter((sq) => sq.type === 'rail').map((sq) => sq.name).join(', ');
  addLog(room, `🚆 ${p.name} gom đủ ${RAIL_COUNT} nhà ga: ${names}!`);
  finishGame(room, p, ` nhờ gom đủ ${RAIL_COUNT} nhà ga`);
  return true;
}

function returnBuildings(room, st) {
  if (st.houses === 5) room.bank.hotels += 1;
  else room.bank.houses += st.houses;
  st.houses = 0;
}

// Phá sản: bán hết tài sản cho ngân hàng (nhà 100% giá xây, đất chưa cắm sổ được 90% giá đất, đất đang cắm sổ thì không
// còn gì), đất trả về ngân hàng cho người khác mua. Nợ người chơi thì toàn bộ tiền bán được đưa cho chủ nợ
// (không chuyển đất cho chủ nợ), nhưng chỉ tới đủ số còn nợ: nợ 500 mà bán được 400 thì chủ nợ nhận 400.
function declareBankrupt(room, p) {
  const creditor = p.debtTo ? getPlayer(room, p.debtTo) : null;
  const heir = creditor && !creditor.bankrupt && creditor !== p ? creditor : null;
  let saleCash = 0;
  for (const [i, st] of Object.entries(room.props)) {
    if (st.owner !== p.id) continue;
    // Ô đang cắm sổ (cả đất lẫn nhà) thì đã vay hết rồi, không bán thêm được gì
    if (!st.mortgaged) {
      if (st.houses) saleCash += st.houses * GD.houseSellValue(BOARD[i].group); // nhà bán lại 100% giá xây (khách sạn tính 5 nhà)
      saleCash += GD.mortgageValue(BOARD[i]); // đất bán cho ngân hàng 90% giá
    }
    returnBuildings(room, st);
    Object.assign(st, { owner: null, mortgaged: false, buyouts: 0 }); // về ngân hàng, ai dừng vào thì mua/đấu giá
  }
  saleCash = Math.floor(saleCash);
  if (heir) {
    // Chủ nợ đã được cộng đủ tiền lúc trả; trừ lại phần còn nợ, rồi đưa tiền bán tài sản (tối đa bằng phần còn nợ)
    const unpaid = Math.max(0, -p.money);
    const paid = Math.min(unpaid, saleCash);
    heir.money += paid - unpaid;
    addLog(room, `🏦 Ngân hàng phát mại tài sản của ${p.name} được ${money(saleCash)}, trả ${heir.name} ${money(paid)}`
      + `${paid < unpaid ? ` (còn thiếu ${money(unpaid - paid)}, đành chịu)` : ''}.`);
  }
  for (const jc of p.jailCards) room.decks[jc.deck].push(jc.cardIdx);
  p.jailCards = [];
  p.money = 0;
  p.bankrupt = true;
  p.inJail = false;
  room.trades = room.trades.filter((t) => t.from !== p.id && t.to !== p.id);
  if (room.auction) {
    if (room.auction.highBidder === p.id) Object.assign(room.auction, { highBidder: null, highBid: 0 });
    if (!room.auction.passed.includes(p.id)) room.auction.passed.push(p.id);
  }
  addLog(room, `💀 ${p.name} phá sản! Đất đai về ngân hàng. Thôi về quê nuôi cá trồng rau.`);
  updateBlackouts(room); // đất của người phá sản về ngân hàng thì bỏ cắt điện
  if (checkRailWin(room) || checkWinner(room)) return;
  if (current(room) === p) {
    room.auction = null;
    nextTurn(room);
  }
}

// ---------- Nhà & cắm sổ ----------

function ownedProp(room, p, idx) {
  idx = Number(idx);
  const st = room.props[idx];
  if (!st) fail('Ô này không phải đất.');
  if (st.owner !== p.id) fail('Đất này không phải của bạn.');
  return { idx, st, sq: BOARD[idx] };
}

// Luật xây nhà:
// - Chỉ xây ở ô đất mình đang đứng, là ô vừa dừng chân trong lượt này.
// - Lần đầu đứng vào ô trống thì chỉ được mua; các lần sau đứng vào (đất đã là của mình) mới được xây.
//   Riêng ô cuối cùng của khu màu: mua xong là gom đủ khu thì xây luôn được (tới 4 nhà) trong lượt đó.
// - Mỗi lần đứng vào xây thoải mái tới 4 nhà; khách sạn thì phải đợi lần đứng vào sau (lúc đứng vào đã đủ 4 nhà).
function canBuildHere(room, p, idx) {
  return p.pos === Number(idx) && room.landedIdx === Number(idx) && room.landedHouses >= 0;
}

function build(room, p, idx, to) {
  const { st, sq } = ownedProp(room, p, idx);
  if (current(room) !== p || !['roll', 'end'].includes(room.phase)) fail('Chỉ xây được trong lượt của mình.');
  if (sq.type !== 'prop') fail('Ga tàu với điện nước thì không xây nhà được.');
  if (!canBuildHere(room, p, idx)) {
    fail(room.landedIdx === Number(idx) && p.pos === Number(idx)
      ? 'Lần đầu đứng vào chỉ được mua đất. Lần sau đứng vào ô này mới được xây.'
      : 'Phải đứng trên ô đất này (vừa đi tới trong lượt) mới được xây.');
  }
  if (st.houses === 4 && room.landedHouses < 4) fail('Khách sạn phải đợi lần sau đứng vào ô này (khi đã đủ 4 nhà).');
  if (!ownsGroup(room, p.id, sq.group)) fail(`Phải gom đủ cả khu ${GROUPS[sq.group].name} mới được xây.`);
  const group = groupIndexes(sq.group).map((i) => room.props[i]);
  if (group.some((g) => g.mortgaged)) fail('Có đất trong khu đang cắm sổ, chuộc về trước đã.');
  if (st.houses >= 5) fail('Lên khách sạn rồi, xây nữa là thành chung cư mini đấy!');
  // to: xây một lần lên tới bao nhiêu nhà (bảng gợi ý xây: nhà 1–4). Không có thì xây thêm 1.
  // Khách sạn luôn xây riêng (chỉ từ 4 nhà lên).
  const target = to === undefined ? st.houses + 1 : Number(to);
  if (!Number.isInteger(target) || target <= st.houses || target > 5 || (target === 5 && st.houses !== 4)) fail('Số nhà muốn xây không hợp lệ.');
  const count = target - st.houses;
  const cost = GROUPS[sq.group].houseCost * count;
  if (p.money < cost) fail('Không đủ tiền xây.');
  // Không giới hạn số nhà / khách sạn: room.bank chỉ còn để đếm (có thể âm), không chặn xây
  if (target === 5) {
    room.bank.hotels -= 1;
    room.bank.houses += 4;
  } else {
    room.bank.houses -= count;
  }
  p.money -= cost;
  st.houses = target;
  addLog(room, target === 5
    ? `🏨 ${p.name} lên khách sạn ở ${sq.name}! Homestay view phố, khách Tây xếp hàng.`
    : count > 1 ? `🏗️ ${p.name} xây một lèo lên ${target} nhà ở ${sq.name} (thêm ${count} nhà, ${money(cost)}). Hàng xóm kêu ồn.`
    : `🏗️ ${p.name} xây nhà thứ ${target} ở ${sq.name}. Hàng xóm kêu ồn.`);
}

function sellHouse(room, p, idx) {
  const { st, sq } = ownedProp(room, p, idx);
  if (st.houses <= 0) fail('Ô này chưa có nhà để bán.');
  if (st.mortgaged) fail('Nhà đang cắm sổ cùng đất, chuộc sổ về rồi mới bán được.');
  const half = GD.houseSellValue(sq.group); // bán lại 100% giá xây
  if (st.houses === 5) {
    room.bank.hotels += 1;
    room.bank.houses -= 4;
  } else {
    room.bank.houses += 1;
  }
  st.houses -= 1;
  p.money += half;
  addLog(room, `🔨 ${p.name} bán bớt nhà ở ${sq.name}, thu về ${money(half)}.`);
}

function mortgage(room, p, idx) {
  const { st, sq } = ownedProp(room, p, idx);
  if (st.mortgaged) fail('Đã cắm sổ rồi.');
  // Ô có nhà thì cắm cả đất lẫn nhà (nhà vẫn đứng trên đất nhưng không thu tiền thuê cho tới khi chuộc)
  const value = GD.mortgageValue(sq, st.houses);
  st.mortgaged = true;
  p.money += value;
  addLog(room, `🏦 ${p.name} cắm sổ đỏ ${sq.name}${st.houses ? (st.houses === 5 ? ' cả đất lẫn khách sạn' : ` cả đất lẫn ${st.houses} nhà`) : ''}, vay được ${money(value)}.`);
}

// Chuộc lại 110% giá trị lúc chuộc (đất + nhà đang có trên ô)
const unmortgageCost = (sq, st) => GD.unmortgageCost(sq, st ? st.houses : 0);

function unmortgage(room, p, idx) {
  const { st, sq } = ownedProp(room, p, idx);
  if (!st.mortgaged) fail('Đất này có cắm sổ đâu.');
  const cost = unmortgageCost(sq, st);
  if (p.money < cost) fail(`Cần ${money(cost)} để chuộc sổ.`);
  p.money -= cost;
  st.mortgaged = false;
  addLog(room, `📜 ${p.name} chuộc sổ đỏ ${sq.name} về, mất ${money(cost)} cả gốc lẫn lãi.`);
}

// ---------- Trao đổi ----------

function cleanTradeSide(side) {
  const m = Math.floor(Number(side && side.money) || 0);
  const props = Array.isArray(side && side.props) ? [...new Set(side.props.map(Number))] : [];
  if (m < 0) fail('Số tiền không hợp lệ.');
  return { money: m, props };
}

// Nhận đất đang cắm sổ phải nộp ngay 10% lãi của số tiền đã vay (luật chuẩn)
function mortgageFees(room, props) {
  return props.reduce((s, i) => s + (room.props[i].mortgaged ? Math.ceil(GD.mortgageValue(BOARD[i], room.props[i].houses) * MORTGAGE_INTEREST) : 0), 0);
}

function validateTrade(room, t) {
  const from = getPlayer(room, t.from);
  const to = getPlayer(room, t.to);
  if (!from || !to || from.bankrupt || to.bankrupt) fail('Người chơi không còn trong ván.');
  if (from === to) fail('Tự đổi với mình à?');
  const check = (owner, side) => {
    for (const i of side.props) {
      const st = room.props[i];
      if (!st || st.owner !== owner.id) fail(`${sqName(i)} không còn là của ${owner.name}.`);
      const sq = BOARD[i];
      if (sq.group && groupIndexes(sq.group).some((g) => room.props[g].houses > 0)) fail(`Khu của ${sq.name} đang có nhà, bán nhà trước đã.`);
    }
    if (owner.money < side.money) fail(`${owner.name} không đủ tiền.`);
  };
  check(from, t.give);
  check(to, t.get);
  if (!t.give.props.length && !t.get.props.length && !t.give.money && !t.get.money) fail('Đề nghị trống trơn.');
  const fromAfter = from.money - t.give.money + t.get.money - mortgageFees(room, t.get.props);
  const toAfter = to.money - t.get.money + t.give.money - mortgageFees(room, t.give.props);
  if (fromAfter < 0) fail(`${from.name} không đủ tiền nộp lãi 10% cho đất đang cắm sổ.`);
  if (toAfter < 0) fail(`${to.name} không đủ tiền nộp lãi 10% cho đất đang cắm sổ.`);
  return { from, to };
}

function proposeTrade(room, p, msg) {
  if (!room.settings.trade) fail('Phòng này không cho trao đổi đất.');
  const t = {
    id: randomId(6),
    from: p.id,
    to: String(msg.to),
    give: cleanTradeSide(msg.give),
    get: cleanTradeSide(msg.get),
  };
  const { to } = validateTrade(room, t);
  room.trades.push(t);
  addLog(room, `🤝 ${p.name} gạ ${to.name} một kèo trao đổi.`);
}

function respondTrade(room, p, tradeId, accept) {
  const t = room.trades.find((x) => x.id === tradeId);
  if (!t || t.to !== p.id) fail('Không tìm thấy đề nghị.');
  room.trades = room.trades.filter((x) => x !== t);
  const from = getPlayer(room, t.from);
  if (!accept) {
    addLog(room, `🙅 ${p.name} từ chối kèo của ${from ? from.name : '?'}. "Thôi, em xin!"`);
    return;
  }
  validateTrade(room, t);
  const feeFrom = mortgageFees(room, t.get.props);
  const feeTo = mortgageFees(room, t.give.props);
  for (const i of t.give.props) room.props[i].owner = t.to;
  for (const i of t.get.props) room.props[i].owner = t.from;
  from.money += t.get.money - t.give.money - feeFrom;
  p.money += t.give.money - t.get.money - feeTo;
  addLog(room, `✅ ${from.name} và ${p.name} chốt kèo! Bắt tay, hẹn nhau đi nhậu.`);
  if (feeFrom || feeTo) addLog(room, `🏦 Ngân hàng thu ${money(feeFrom + feeTo)} tiền lãi 10% cho đất đang cắm sổ.`);
}

function cancelTrade(room, p, tradeId) {
  const t = room.trades.find((x) => x.id === tradeId);
  if (!t || t.from !== p.id) fail('Không tìm thấy đề nghị.');
  room.trades = room.trades.filter((x) => x !== t);
}

// ---------- Các hành động trong lượt ----------

function requireTurn(room, p, ...phases) {
  if (current(room) !== p) fail('Chưa đến lượt bạn, bình tĩnh!');
  if (phases.length && !phases.includes(room.phase)) fail('Bây giờ không làm thế được.');
}

function doRoll(room, p) {
  requireTurn(room, p, 'roll');
  if (p.money < 0) fail('Đang nợ tiền! Bán nhà, cắm sổ hoặc tuyên bố phá sản.');
  // Phòng demo (demo.js) có thể đặt sẵn kết quả xúc xắc cho vài lần đổ đầu
  const [d1, d2] = room.rigDice && room.rigDice.length ? room.rigDice.shift() : rollDice();
  room.dice = [d1, d2];
  rollBlackouts(room, p); // mỗi lần chủ đất đổ xúc xắc (kể cả trong tù, đổ đôi) bớt 1 lần chờ có điện
  room.moveSeq += 1;
  room.moveTrail = { id: p.id, seq: room.moveSeq, stops: [] };
  room.lastCard = null;
  const total = d1 + d2;
  const doubles = d1 === d2;
  addLog(room, `🎲 ${p.name} đổ được ${d1} + ${d2} = ${total}${doubles ? ' (đôi!)' : ''}.`);
  // Đã đổ 3 lần trong tù không ra đôi: lượt thứ 4 được thả tự do, không mất tiền, đổ như lượt thường
  if (p.inJail && p.jailTurns >= 3) {
    p.inJail = false;
    p.jailTurns = 0;
    addLog(room, `🔓 ${p.name} ngồi đủ 3 lượt, được thả tự do, không mất đồng nào!`);
  }
  if (p.inJail) {
    room.canRollAgain = false;
    if (doubles) {
      p.inJail = false;
      addLog(room, `🔓 ${p.name} đổ đôi, được ra tù!`);
    } else {
      p.jailTurns += 1;
      addLog(room, p.jailTurns < 3
        ? `⏳ ${p.name} vẫn ngồi tù (lần ${p.jailTurns}/3).`
        : `⏳ ${p.name} vẫn ngồi tù (lần 3/3). Lượt sau được thả tự do.`);
      room.phase = 'end';
      return;
    }
  } else if (doubles) {
    p.doublesCount += 1;
    if (p.doublesCount >= 3) {
      sendToJail(room, p, 'đổ đôi 3 lần liền, bị nghi gian lận!');
      room.phase = 'end';
      return;
    }
    room.canRollAgain = true;
  } else {
    room.canRollAgain = false;
  }
  moveForward(room, p, total);
  landOn(room, p, total);
  afterMove(room, p);
}

function declineBuy(room, p, now) {
  const idx = room.pendingBuy;
  if (room.settings.auction && alive(room).length > 1) {
    addLog(room, `🙅 ${p.name} không mua ${sqName(idx)}.`);
    startAuction(room, idx, now);
  } else {
    addLog(room, `🙅 ${p.name} chê ${sqName(idx)} đắt, đi tiếp.`);
    room.pendingBuy = null;
    afterMove(room, p);
  }
}

function handleAction(room, playerId, msg, now = Date.now()) {
  const p = getPlayer(room, playerId);
  if (!p) fail('Bạn không ở trong phòng này.');
  const type = msg && msg.type;

  if (type === 'chat') {
    const text = String(msg.text || '').trim().slice(0, 200);
    if (!text) return;
    room.chat.push({ t: Date.now(), from: p.id, text });
    if (room.chat.length > 150) room.chat.shift();
    return;
  }

  if (type === 'settings') {
    if (room.hostId !== p.id) fail('Chỉ chủ phòng mới chỉnh luật được.');
    if (room.phase !== 'lobby') fail('Ván đã bắt đầu, không chỉnh luật được nữa.');
    updateSettings(room, msg.settings);
    return;
  }

  if (type === 'start') {
    if (room.hostId !== p.id) fail('Chỉ chủ phòng mới bắt đầu được.');
    if (room.phase !== 'lobby') fail('Ván đã bắt đầu.');
    if (room.players.length < MIN_PLAYERS) fail('Cần ít nhất 2 người mới chơi được.');
    room.players = shuffle(room.players);
    room.players.forEach((x) => resetPlayer(x, room.settings.startMoney));
    resetBoard(room);
    room.phase = 'roll';
    if (room.settings.timeLimitMin) room.gameEndsAt = now + room.settings.timeLimitMin * 60000;
    addLog(room, `🎉 Ván bắt đầu! Bốc thăm thứ tự: ${room.players.map((x) => x.name).join(' → ')}. Mỗi người cầm ${money(room.settings.startMoney)} lên phố.`, null);
    touchTurn(room, now);
    return;
  }

  if (type === 'restart') {
    if (room.hostId !== p.id) fail('Chỉ chủ phòng mới làm được.');
    if (room.phase !== 'over') fail('Ván chưa kết thúc.');
    room.phase = 'lobby';
    room.players.forEach((x) => resetPlayer(x, room.settings.startMoney));
    resetBoard(room);
    room.log = [];
    addLog(room, '🔄 Quay lại phòng chờ. Chuẩn bị ván mới!');
    return;
  }

  if (type === 'addBot' || type === 'removeBot') {
    if (room.hostId !== p.id) fail('Chỉ chủ phòng mới thêm/bớt bot được.');
    if (room.phase !== 'lobby') fail('Ván đã bắt đầu, không thêm/bớt bot được nữa.');
    if (type === 'addBot') addBot(room);
    else {
      const b = getPlayer(room, String(msg.id));
      if (!b || !b.isBot) fail('Không tìm thấy bot này.');
      removePlayer(room, b.id);
    }
    return;
  }

  if (type === 'leave') {
    if (room.phase !== 'lobby') fail('Đang chơi thì không rời được, hãy tuyên bố phá sản nếu muốn bỏ cuộc.');
    removePlayer(room, p.id);
    return;
  }

  if (!inGame(room)) fail('Ván chưa bắt đầu hoặc đã kết thúc.');
  if (p.bankrupt) fail('Bạn đã phá sản, chỉ được xem thôi.');

  switch (type) {
    case 'roll': doRoll(room, p); break;
    case 'buy': {
      requireTurn(room, p, 'buy');
      const idx = room.pendingBuy;
      const sq = BOARD[idx];
      if (p.money < sq.price) fail('Không đủ tiền mua. Cắm sổ đất khác hoặc bỏ qua.');
      p.money -= sq.price;
      room.props[idx].owner = p.id;
      room.pendingBuy = null;
      addLog(room, `🔑 ${p.name} mua ${sq.name} giá ${money(sq.price)}. ${pick(['Sổ đỏ chính chủ!', 'Đất vàng đấy!', 'Mua để đó, sau này cho con.', 'Chuẩn bị treo biển "Cho thuê".'])}`);
      // Mua ô cuối cùng của khu màu (gom đủ khu) thì được xây luôn trên ô này trong lượt, tới 4 nhà
      allowBuildIfGroupDone(room, p, idx);
      afterMove(room, p);
      checkRailWin(room);
      break;
    }
    case 'skipBuy':
      requireTurn(room, p, 'buy');
      declineBuy(room, p, now);
      break;
    case 'buyout':
      requireTurn(room, p, 'buyout');
      buyout(room, p);
      afterMove(room, p);
      break;
    case 'skipBuyout':
      requireTurn(room, p, 'buyout');
      room.pendingBuyout = null;
      afterMove(room, p);
      break;
    case 'xeomRide': { // trả tiền xe ôm rồi chọn ô để tới
      requireTurn(room, p, 'xeomAsk');
      const fare = BOARD[p.pos].fare || 150;
      if (p.money < fare) fail('Không đủ tiền xe.');
      pay(room, p, null, fare, { toPot: true }); // bật luật hũ tiền thì tiền xe vào hũ
      addLog(room, `🛵 ${p.name} trả ${money(fare)} tiền xe ôm, bác tài hỏi: "Đi đâu em?"`);
      room.pendingMove = 'xeom';
      afterMove(room, p);
      break;
    }
    case 'xeomSkip':
      requireTurn(room, p, 'xeomAsk');
      room.pendingMove = false;
      addLog(room, `🙅 ${p.name} không đi xe ôm, đứng hóng gió.`);
      afterMove(room, p);
      break;
    case 'pickMove':
      requireTurn(room, p, 'pickMove');
      applyCycloMove(room, p, msg.idx);
      afterMove(room, p);
      break;
    case 'pickSkip':
      requireTurn(room, p, 'pickSkip');
      applySkipOther(room, p, msg.target);
      afterMove(room, p);
      break;
    case 'rapVote':
      rapVote(room, p, msg.good);
      break;
    case 'bid':
      bid(room, p, msg.amount, now);
      if (auctionDone(room, now)) finishAuction(room);
      break;
    case 'passAuction':
      passAuction(room, p);
      if (auctionDone(room, now)) finishAuction(room);
      break;
    case 'payJail': {
      requireTurn(room, p, 'roll');
      if (!p.inJail) fail('Bạn có ở tù đâu.');
      if (p.money < GD.JAIL_FINE) fail('Không đủ tiền nộp phạt.');
      pay(room, p, null, GD.JAIL_FINE, { toPot: true });
      p.inJail = false;
      addLog(room, `💰 ${p.name} nộp phạt ${money(GD.JAIL_FINE)}, ra tù hiên ngang.`);
      break;
    }
    case 'useJailCard': {
      requireTurn(room, p, 'roll');
      if (!p.inJail) fail('Bạn có ở tù đâu.');
      const jc = p.jailCards.shift();
      if (!jc) fail('Bạn không có thẻ người quen.');
      room.decks[jc.deck].push(jc.cardIdx);
      p.inJail = false;
      addLog(room, `🪪 ${p.name} rút thẻ "người quen" ra, được thả ngay. Quen biết là sức mạnh!`);
      break;
    }
    case 'endTurn':
      requireTurn(room, p, 'end');
      if (p.money < 0) fail('Đang nợ tiền! Bán nhà, cắm sổ hoặc tuyên bố phá sản.');
      nextTurn(room);
      break;
    case 'disaster':
      requireTurn(room, p, 'disaster');
      applyDisaster(room, p, msg.idx);
      afterMove(room, p);
      break;
    case 'build': build(room, p, msg.idx, msg.to); break;
    case 'sell': sellHouse(room, p, msg.idx); break;
    case 'mortgage': mortgage(room, p, msg.idx); break;
    case 'unmortgage': unmortgage(room, p, msg.idx); break;
    case 'bankrupt':
      if (p.money >= 0 && !msg.force) fail('Bạn chưa nợ ai, đừng nản!');
      if (msg.force) p.debtTo = null; // tự bỏ cuộc: tài sản trả về ngân hàng
      declareBankrupt(room, p);
      break;
    case 'tradePropose': proposeTrade(room, p, msg); break;
    case 'tradeRespond':
      respondTrade(room, p, String(msg.tradeId), !!msg.accept);
      updateBlackouts(room); // đất đổi chủ: có điện lại luôn
      checkRailWin(room);
      break;
    case 'tradeCancel': cancelTrade(room, p, String(msg.tradeId)); break;
    case 'skipAfk': {
      const c = current(room);
      if (c === p) fail('Đây là lượt của bạn mà.');
      if (c.connected) fail(`${c.name} vẫn đang online.`);
      if (room.phase === 'auction') fail('Đợi đấu giá xong đã.');
      addLog(room, `⏭️ ${p.name} bỏ qua lượt của ${c.name} (mất kết nối, chắc đang đi ăn phở).`);
      nextTurn(room);
      break;
    }
    default:
      fail('Hành động không hợp lệ.');
  }
  flushMoney(room);
  touchTurn(room, now);
}

// ---------- Đồng hồ: hết giờ lượt, hết giờ đấu giá, hết giờ ván ----------

const TIMED_PHASES = ['roll', 'buy', 'buyout', 'disaster', 'pickSkip', 'xeomAsk', 'pickMove', 'end']; // các giai đoạn có đồng hồ đếm ngược lượt

// Mỗi khi lượt/giai đoạn thay đổi thì đặt lại đồng hồ đếm ngược của lượt
function touchTurn(room, now) {
  if (!room.settings.turnSeconds || !TIMED_PHASES.includes(room.phase)) {
    room.turnDeadline = null;
    room.turnKey = null;
    return;
  }
  const key = `${room.turn}|${room.phase}|${room.moveSeq}`;
  if (key !== room.turnKey) {
    room.turnKey = key;
    room.turnDeadline = now + room.settings.turnSeconds * 1000;
  }
}

function autoPlay(room, now) {
  const p = current(room);
  addLog(room, `⏰ ${p.name} hết giờ suy nghĩ, máy chơi hộ!`);
  try {
    if (p.money < 0) {
      declareBankrupt(room, p);
    } else if (room.phase === 'roll') {
      doRoll(room, p);
    } else if (room.phase === 'buy') {
      declineBuy(room, p, now);
    } else if (room.phase === 'buyout') {
      room.pendingBuyout = null;
      afterMove(room, p);
    } else if (room.phase === 'disaster') {
      applyDisaster(room, p, bestDisasterTarget(room, p));
      afterMove(room, p);
    } else if (room.phase === 'xeomAsk') {
      room.pendingMove = false; // hết giờ: không đi xe ôm
      afterMove(room, p);
    } else if (room.phase === 'pickMove') {
      applyCycloMove(room, p, bestMoveTarget(room, p));
      afterMove(room, p);
    } else if (room.phase === 'pickSkip') {
      applySkipOther(room, p, bestSkipTarget(room, p));
      afterMove(room, p);
    } else if (room.phase === 'end') {
      nextTurn(room);
    }
  } catch (e) {
    if (!(e instanceof GameError)) throw e;
    nextTurn(room);
  }
}

// Gọi định kỳ (mỗi giây). Trả về true nếu trạng thái thay đổi.
function tick(room, now = Date.now()) {
  if (!inGame(room)) return false;
  let changed = false;
  if (room.phase === 'auction' && auctionDone(room, now)) {
    finishAuction(room);
    changed = true;
  }
  if (room.phase === 'rap' && room.rap && now >= room.rap.endsAt) {
    finishRap(room);
    changed = true;
  }
  if (room.gameEndsAt && now >= room.gameEndsAt && room.phase !== 'auction') {
    const ranked = alive(room).map((p) => ({ p, w: netWorth(room, p) })).sort((a, b) => b.w - a.w);
    addLog(room, '⏰ HẾT GIỜ! Kiểm kê tài sản: ' + ranked.map((r) => `${r.p.name} ${money(r.w)}`).join(', ') + '.');
    finishGame(room, ranked[0].p, ` với tổng tài sản ${money(ranked[0].w)}`);
    return true;
  }
  if (room.turnDeadline && now >= room.turnDeadline && TIMED_PHASES.includes(room.phase)) {
    autoPlay(room, now);
    changed = true;
  }
  if (changed) {
    flushMoney(room);
    touchTurn(room, now);
  }
  return changed;
}

function publicState(room, now = Date.now()) {
  return {
    id: room.id,
    hostId: room.hostId,
    settings: room.settings,
    phase: room.phase,
    turn: room.turn,
    dice: room.dice,
    moveTrail: room.moveTrail,
    canRollAgain: room.canRollAgain,
    landedIdx: room.landedIdx ?? null,
    landedHouses: room.landedHouses ?? -1,
    pendingDisaster: room.pendingDisaster || null,
    pendingKind: room.pendingKind || null,
    // Các ô người đang đi lượt được bấm chọn (thẻ phá / cắt điện, hoặc xích lô chọn ô muốn tới)
    disasterTargets: !current(room) ? []
      : room.phase === 'disaster' ? disasterTargets(room, current(room))
      : room.phase === 'pickMove' ? moveTargets(room, current(room)) : [],
    pendingBuy: room.pendingBuy,
    pendingBuyout: room.pendingBuyout || null,
    rap: room.rap || null,
    pendingMove: room.pendingMove || null,
    auction: room.auction,
    props: room.props,
    bank: room.bank,
    pot: room.pot,
    trades: room.trades,
    log: room.log.slice(-80),
    chat: room.chat.slice(-80),
    lastCard: room.lastCard,
    winnerId: room.winnerId,
    ranking: room.ranking,
    turnDeadline: room.turnDeadline,
    gameEndsAt: room.gameEndsAt,
    serverNow: now,
    players: room.players.map((p) => ({
      id: p.id, name: p.name, color: p.color, shape: p.shape, connected: p.connected, isBot: !!p.isBot,
      autoPlay: !p.isBot && inGame(room) && autoPlayed(p, now), // mất kết nối lâu, bot đang chơi thay
      pos: p.pos, money: p.money, inJail: p.inJail, jailTurns: p.jailTurns,
      jailCards: p.jailCards.length, bankrupt: p.bankrupt, skipTurns: p.skipTurns || 0,
      worth: inGame(room) || room.phase === 'over' ? (p.bankrupt ? 0 : netWorth(room, p)) : null,
    })),
  };
}

module.exports = {
  GameError, NAME_MAX, newRoom, addPlayer, addBot, removePlayer, handleAction, publicState, tick, randomId, calcRent, netWorth,
  MAX_PLAYERS, AUCTION_START_MS, AUCTION_EXTEND_MS, bestDisasterTarget, bestSkipTarget, bestMoveTarget, autoPlayed, AWAY_AUTO_MS,
};
