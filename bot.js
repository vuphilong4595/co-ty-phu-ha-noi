// Bot tự chơi, chạy trên server. Bot chỉ dùng đúng các hành động người thật có (game.handleAction),
// nên không thể "ăn gian" luật. Mỗi lần gọi step() bot làm tối đa 1 việc, có nghỉ giữa các bước
// để người chơi kịp nhìn.
const game = require('./game');
const GD = require('./public/game-data');
const { BOARD, GROUPS } = GD;

const THINK_MS = 900; // nghĩ trước mỗi bước
const AFTER_ROLL_MS = 1900; // đợi quân đi xong trên màn hình
const AUCTION_MIN_MS = 1200;
const AUCTION_MAX_MS = 2600;
const BUY_RESERVE = 120; // mua đất xong vẫn phải còn ít nhất chừng này
const BUILD_RESERVE = 200;
const UNMORTGAGE_RESERVE = 400;

const RAIL_IDX = BOARD.map((sq, i) => (sq.type === 'rail' ? i : -1)).filter((i) => i >= 0);
const GROUP_IDX = {};
BOARD.forEach((sq, i) => { if (sq.group) (GROUP_IDX[sq.group] ||= []).push(i); });
const GROUP_PRICE = Object.fromEntries(Object.entries(GROUP_IDX).map(([g, idxs]) => [g, idxs.reduce((s, i) => s + BOARD[i].price, 0)]));

const sum = (arr) => arr.reduce((s, x) => s + x, 0);
const ownedBy = (room, id) => Object.keys(room.props).map(Number).filter((i) => room.props[i].owner === id);
const countType = (room, id, type) => ownedBy(room, id).filter((i) => BOARD[i].type === type).length;
const groupHasHouses = (room, g) => GROUP_IDX[g].some((i) => room.props[i].houses > 0);
const ownsGroup = (room, id, g) => GROUP_IDX[g].every((i) => room.props[i].owner === id);

// Ô này đáng giá gấp mấy lần giá gốc với bot?
function wantFactor(room, bot, idx) {
  const sq = BOARD[idx];
  if (sq.type === 'prop') {
    const owners = GROUP_IDX[sq.group].filter((i) => i !== idx).map((i) => room.props[i].owner);
    if (owners.every((o) => o === bot.id)) return 1.8; // mua là gom đủ khu
    const opp = owners[0];
    if (opp && opp !== bot.id && owners.every((o) => o === opp)) return 1.4; // chặn người khác gom khu
    if (owners.includes(bot.id)) return 1.15;
    return 1;
  }
  if (sq.type === 'rail') {
    if (!room.settings.railWin) return 1 + 0.15 * countType(room, bot.id, 'rail');
    // Luật "gom đủ 4 ga thì thắng": ga càng quý khi mình đã có nhiều ga, và phải chặn người sắp đủ
    const mine = countType(room, bot.id, 'rail');
    if (mine === RAIL_IDX.length - 1) return 8; // mua là thắng
    const oppMax = Math.max(0, ...room.players.filter((p) => p.id !== bot.id && !p.bankrupt).map((p) => countType(room, p.id, 'rail')));
    if (oppMax === RAIL_IDX.length - 1) return 4; // người khác sắp đủ: chặn bằng mọi giá
    return 1.2 + 0.35 * mine;
  }
  return 0.8; // điện, nước
}

function buyDecision(room, bot) {
  const idx = room.pendingBuy;
  const price = BOARD[idx].price;
  if (bot.money < price) return 'skipBuy';
  if (bot.money - price >= BUY_RESERVE) return 'buy';
  return wantFactor(room, bot, idx) >= 1.4 ? 'buy' : 'skipBuy';
}

// Mua lại ô phố của người khác: giá đắt hơn giá gốc nên chỉ mua khi gom được khu / chặn người khác gom,
// hoặc khi tiền còn rất dư
function buyoutDecision(room, bot) {
  const b = room.pendingBuyout;
  const left = bot.money - b.price;
  if (left < BUY_RESERVE) return 'skipBuyout';
  const want = wantFactor(room, bot, b.idx);
  if (want >= 1.8) return 'buyout'; // mua là gom đủ khu
  if (want >= 1.4 && left >= BUILD_RESERVE) return 'buyout';
  return left >= 3 * BUILD_RESERVE && want >= 1.15 ? 'buyout' : 'skipBuyout';
}

// Mỗi phiên đấu giá, mỗi bot chốt sẵn một mức giá tối đa (có chút ngẫu nhiên cho đỡ đoán được)
const auctionCaps = new WeakMap();
function auctionCap(room, bot) {
  const a = room.auction;
  if (!auctionCaps.has(a)) auctionCaps.set(a, new Map());
  const caps = auctionCaps.get(a);
  if (!caps.has(bot.id)) {
    const price = BOARD[a.idx].price;
    caps.set(bot.id, Math.floor(price * wantFactor(room, bot, a.idx) * (0.8 + Math.random() * 0.25)));
  }
  return Math.min(caps.get(bot.id), bot.money - 30);
}

function auctionAction(room, bot) {
  const a = room.auction;
  const price = BOARD[a.idx].price;
  const cap = auctionCap(room, bot);
  const step = Math.max(10, Math.round((price * 0.1) / 5) * 5);
  let next = a.highBid ? a.highBid + step : Math.max(10, Math.round((price * 0.4) / 10) * 10);
  if (next > cap) next = cap;
  if (next <= a.highBid || next <= 0) return { type: 'passAuction' };
  return { type: 'bid', amount: next };
}

// Đang nợ: bán nhà trước, rồi cắm đất lẻ/rẻ trước, hết cách mới phá sản
function debtAction(room, bot) {
  const mine = ownedBy(room, bot.id);
  const withHouses = mine.filter((i) => room.props[i].houses > 0 && !room.props[i].mortgaged)
    .sort((a, b) => room.props[b].houses - room.props[a].houses);
  if (withHouses.length) return { type: 'sell', idx: withHouses[0] };
  const inSet = (i) => (BOARD[i].group && ownsGroup(room, bot.id, BOARD[i].group) ? 1 : 0);
  const canMortgage = mine
    .filter((i) => !room.props[i].mortgaged)
    .sort((a, b) => inSet(a) - inSet(b) || BOARD[a].price - BOARD[b].price);
  if (canMortgage.length) return { type: 'mortgage', idx: canMortgage[0] };
  return { type: 'bankrupt' };
}

// Luật: chỉ xây được ở ô đất đang đứng (vừa dừng chân trong lượt). Khu đã gom đủ, không cắm sổ,
// còn dư tiền thì xây (không cần xây đều các ô trong khu).
function buildAction(room, bot) {
  const i = bot.pos;
  // Lần đầu đứng vào (vừa mua) chưa được xây; khách sạn chỉ khi lúc đứng vào đã đủ 4 nhà
  if (room.landedIdx !== i || room.landedHouses < 0) return null;
  const sq = BOARD[i];
  const st = room.props[i];
  if (!st || sq.type !== 'prop' || st.owner !== bot.id) return null;
  const g = sq.group;
  const idxs = GROUP_IDX[g];
  if (!ownsGroup(room, bot.id, g) || idxs.some((k) => room.props[k].mortgaged)) return null;
  if (bot.money - GROUPS[g].houseCost < BUILD_RESERVE) return null;
  if (st.houses >= 5 || (st.houses === 4 && room.landedHouses < 4)) return null;
  return { type: 'build', idx: i };
}

// Dư dả thì chuộc sổ, ưu tiên đất thuộc khu đã gom đủ (để còn xây nhà)
function unmortgageAction(room, bot) {
  const inSet = (i) => (BOARD[i].group && ownsGroup(room, bot.id, BOARD[i].group) ? 0 : 1);
  const list = ownedBy(room, bot.id).filter((i) => room.props[i].mortgaged).sort((a, b) => inSet(a) - inSet(b));
  for (const i of list) {
    const cost = GD.unmortgageCost(BOARD[i], room.props[i].houses);
    if (bot.money - cost >= UNMORTGAGE_RESERVE) return { type: 'unmortgage', idx: i };
  }
  return null;
}

// Người khác gạ kèo: bot chỉ chốt khi lời rõ ràng, và rất ngại để đối phương gom đủ khu
function tradeAccept(room, bot, t) {
  const ownerAfter = (i) => (t.give.props.includes(i) ? t.to : t.get.props.includes(i) ? t.from : room.props[i].owner);
  const val = (i) => (room.props[i].mortgaged ? BOARD[i].price * 0.45 : BOARD[i].price);
  let gain = t.give.money + sum(t.give.props.map(val));
  let loss = t.get.money + sum(t.get.props.map(val));
  for (const g of Object.keys(GROUP_IDX)) {
    const before = (id) => GROUP_IDX[g].every((i) => room.props[i].owner === id);
    const after = (id) => GROUP_IDX[g].every((i) => ownerAfter(i) === id);
    if (after(bot.id) && !before(bot.id)) gain += GROUP_PRICE[g] * 1.2;
    if (after(t.from) && !before(t.from)) loss += GROUP_PRICE[g] * 1.5;
  }
  if (room.settings.railWin) {
    // Luật "gom đủ 4 ga thì thắng": nhận đủ 4 ga là thắng → chốt ngay; để người kia đủ 4 ga → không bao giờ
    const railsAfter = (id) => RAIL_IDX.filter((i) => ownerAfter(i) === id).length;
    if (railsAfter(t.from) === RAIL_IDX.length) return false;
    if (railsAfter(bot.id) === RAIL_IDX.length && bot.money - t.get.money >= 0) return true;
  }
  return gain >= loss * 1.1 + 10;
}

function turnAction(room, bot) {
  if (room.phase === 'roll') {
    if (bot.inJail && bot.jailTurns < 3) { // ngồi đủ 3 lượt thì lượt này được thả miễn phí, cứ đổ
      if (bot.jailCards.length) return { type: 'useJailCard' };
      const unowned = Object.values(room.props).filter((st) => !st.owner).length;
      // Đầu ván còn nhiều đất trống thì nộp phạt ra mua đất, cuối ván thì ngồi tù cho an toàn
      if (unowned >= 10 && bot.money >= 300) return { type: 'payJail' };
    }
    return { type: 'roll' };
  }
  if (room.phase === 'buy') return { type: buyDecision(room, bot) };
  if (room.phase === 'buyout') return { type: buyoutDecision(room, bot) };
  if (room.phase === 'disaster') return { type: 'disaster', idx: game.bestDisasterTarget(room, bot) };
  if (room.phase === 'xeomAsk') {
    // Đi xe ôm khi có đất trống đáng mua và vẫn dư tiền sau khi trả tiền xe
    const fare = BOARD[bot.pos].fare || 150;
    const dest = game.bestMoveTarget(room, bot);
    const worth = room.props[dest] && !room.props[dest].owner && bot.money - fare - BOARD[dest].price >= BUY_RESERVE;
    return { type: worth ? 'xeomRide' : 'xeomSkip' };
  }
  if (room.phase === 'pickMove') return { type: 'pickMove', idx: game.bestMoveTarget(room, bot) };
  if (room.phase === 'pickSkip') return { type: 'pickSkip', target: game.bestSkipTarget(room, bot) };
  if (room.phase === 'end') return buildAction(room, bot) || unmortgageAction(room, bot) || { type: 'endTurn' };
  return null;
}

// Hành động dự phòng nếu hành động chính bị luật từ chối, để bot không bị kẹt
function fallbackFor(room, msg) {
  if (msg.type === 'bid') return { type: 'passAuction' };
  if (['build', 'unmortgage'].includes(msg.type)) return { type: 'endTurn' };
  if (msg.type === 'buy') return { type: 'skipBuy' };
  if (msg.type === 'buyout') return { type: 'skipBuyout' };
  if (msg.type === 'xeomRide') return { type: 'xeomSkip' };
  if (['sell', 'mortgage'].includes(msg.type)) return { type: 'bankrupt' };
  if (['payJail', 'useJailCard'].includes(msg.type)) return { type: 'roll' };
  if (msg.type === 'tradeRespond') return { ...msg, accept: false };
  return null;
}

// Bot thật và người chơi mất kết nối quá 30 giây (bot chơi thay tới khi họ vào lại)
function choose(room) {
  const now = Date.now();
  const bots = room.players.filter((p) => game.autoPlayed(p, now) && !p.bankrupt);
  if (!bots.length) return null;

  const inDebt = bots.find((b) => b.money < 0);
  if (inDebt) return { bot: inDebt, msg: debtAction(room, inDebt) };

  if (room.phase === 'auction' && room.auction) {
    const a = room.auction;
    const waiting = bots.filter((b) => !a.passed.includes(b.id) && a.highBidder !== b.id);
    if (!waiting.length) return null;
    const bot = waiting[Math.floor(Math.random() * waiting.length)];
    return { bot, msg: auctionAction(room, bot) };
  }

  // Thẻ Rap: bot nghe xong (lật thẻ + vài giây) thì chấm, phần nhiều là khen hay
  if (room.phase === 'rap' && room.rap) {
    const r = room.rap;
    const bot = bots.find((b) => b.id !== r.by && !(b.id in r.votes));
    if (bot) {
      if (!r.botAt) r.botAt = r.openAt + 3000 + Math.random() * 4000;
      if (Date.now() < r.botAt) return null;
      r.botAt = 0;
      return { bot, msg: { type: 'rapVote', good: Math.random() < 0.7 } };
    }
    return null;
  }

  for (const t of room.trades) {
    const bot = bots.find((b) => b.id === t.to);
    if (bot) return { bot, msg: { type: 'tradeRespond', tradeId: t.id, accept: tradeAccept(room, bot, t) } };
  }

  const cur = room.players[room.turn];
  if (cur && game.autoPlayed(cur, now) && !cur.bankrupt) {
    const msg = turnAction(room, cur);
    if (msg) return { bot: cur, msg };
  }
  return null;
}

function stateKey(room) {
  const a = room.auction;
  return [room.phase, room.turn, room.moveSeq, a ? `${a.highBid}:${a.highBidder}` : '', room.trades.map((t) => t.id).join(',')].join('|');
}

function act(room, bot, msg, now) {
  try {
    game.handleAction(room, bot.id, msg, now);
    return msg;
  } catch (err) {
    if (!(err instanceof game.GameError)) throw err;
    const fb = fallbackFor(room, msg);
    if (!fb) return null;
    try {
      game.handleAction(room, bot.id, fb, now);
      return fb;
    } catch (err2) {
      if (!(err2 instanceof game.GameError)) throw err2;
      return null;
    }
  }
}

// Gọi định kỳ. Trả về true nếu bot vừa làm gì đó (cần gửi trạng thái mới cho mọi người).
function step(room, now = Date.now()) {
  if (!['roll', 'buy', 'buyout', 'auction', 'disaster', 'pickSkip', 'xeomAsk', 'pickMove', 'rap', 'end'].includes(room.phase)) return false;
  const key = stateKey(room);
  if (key !== room.botKey) {
    // Có gì mới (người thật vừa đi, vừa trả giá...) thì bot nghĩ một chút rồi mới làm
    room.botKey = key;
    room.botNextAt = Math.max(room.botNextAt || 0, now + THINK_MS);
  }
  if (now < (room.botNextAt || 0)) return false;
  const plan = choose(room);
  if (!plan) return false;
  const done = act(room, plan.bot, plan.msg, now);
  const type = done ? done.type : '';
  let wait = THINK_MS;
  if (type === 'roll') {
    // Thẻ bài dời quân đi tiếp (vd Vận may → về Xuất phát) thì quân đi lâu hơn, đợi người xem thấy hết
    const trail = room.moveTrail && room.moveTrail.id === plan.bot.id ? room.moveTrail : null;
    const stops = trail ? trail.stops.length : 1;
    // Bốc thẻ thì đợi cả bàn xem lật thẻ xong (thẻ ngắn / dài treo lâu khác nhau) rồi mới làm tiếp
    const cardStop = trail && trail.stops.find((s) => s.card);
    const card = cardStop ? GD.cardPause(cardStop.card) * 1000 : 0;
    wait = AFTER_ROLL_MS + card + (stops > 1 ? 3200 : 0);
  }
  else if (type === 'pickMove') wait = AFTER_ROLL_MS + 3200; // đợi xích lô chở quân tới nơi
  else if (type === 'bid' || type === 'passAuction') wait = AUCTION_MIN_MS + Math.random() * (AUCTION_MAX_MS - AUCTION_MIN_MS);
  room.botNextAt = now + wait;
  room.botKey = stateKey(room); // thay đổi do chính bot làm thì không cần chờ thêm
  return !!done;
}

module.exports = { step, tradeAccept };
