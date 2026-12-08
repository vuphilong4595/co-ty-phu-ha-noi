// Cho bot chơi ngẫu nhiên nhiều ván (với các tuỳ chọn luật ngẫu nhiên) để kiểm tra luật không bị lỗi.
// Chạy: npm test
const assert = require('assert');
const game = require('../game');
const GD = require('../public/game-data');
const { BOARD, RULE_OPTIONS } = GD;

let now = 1_000_000;
const rand = (arr) => arr[Math.floor(Math.random() * arr.length)];

function tryAct(room, pid, msg) {
  try { game.handleAction(room, pid, msg, now); return true; } catch (e) {
    if (!(e instanceof game.GameError)) throw e;
    return false;
  }
}

function resolveDebt(room, p) {
  for (let guard = 0; p.money < 0 && guard < 100 && !p.bankrupt; guard++) {
    const mine = Object.keys(room.props).map(Number).filter((i) => room.props[i].owner === p.id);
    if (mine.find((i) => room.props[i].houses > 0 && tryAct(room, p.id, { type: 'sell', idx: i })) !== undefined) continue;
    if (mine.find((i) => !room.props[i].mortgaged && tryAct(room, p.id, { type: 'mortgage', idx: i })) !== undefined) continue;
    tryAct(room, p.id, { type: 'bankrupt' });
    return;
  }
}

function check(room) {
  let houses = 0;
  let hotels = 0;
  for (const [i, st] of Object.entries(room.props)) {
    assert(st.houses >= 0 && st.houses <= 5, `Số nhà sai ở ô ${i}`);
    if (st.owner) assert(room.players.find((p) => p.id === st.owner && !p.bankrupt), `Chủ đất không hợp lệ ở ô ${i}`);
    if (st.houses) assert.strictEqual(BOARD[i].type, 'prop', 'Có nhà trên ga/tiện ích');
    if (st.houses === 5) hotels++; else houses += st.houses;
  }
  assert.strictEqual(houses + room.bank.houses, GD.BANK_HOUSES, 'Tổng số nhà không khớp 32');
  assert.strictEqual(hotels + room.bank.hotels, GD.BANK_HOTELS, 'Tổng số khách sạn không khớp 12');
  assert(room.pot >= 0 && Number.isFinite(room.pot), 'Hũ tiền lỗi');
  if (!room.settings.jackpot) assert.strictEqual(room.pot, 0, 'Hũ có tiền khi tắt luật');
  for (const p of room.players) {
    assert(Number.isFinite(p.money), `Tiền lỗi: ${p.name}`);
    assert(p.pos >= 0 && p.pos <= 39, `Vị trí lỗi: ${p.name}`);
  }
  assert(['roll', 'buy', 'buyout', 'auction', 'disaster', 'pickSkip', 'xeomAsk', 'pickMove', 'rap', 'end', 'over'].includes(room.phase), `Phase lỗi ${room.phase}`);
  if (room.phase === 'rap') assert(room.rap, 'Đang chấm rap mà không có ai rap');
  if (room.phase === 'buyout') assert(room.pendingBuyout && room.props[room.pendingBuyout.idx].owner !== room.players[room.turn].id, 'Mua lại đất của chính mình');
  for (const st of Object.values(room.props)) if (st.blackout) assert(st.owner && st.blackout.left > 0 && st.blackout.left <= 5 && st.blackout.owner === st.owner, 'Cắt điện lỗi');
  for (const p of room.players) assert(!p.skipTurns || p.skipTurns === 1, 'Mất lượt cộng dồn');
  if (room.phase === 'auction') assert(room.auction, 'Đang đấu giá mà không có phiên');
  if (room.phase !== 'over') assert(!room.players[room.turn].bankrupt, 'Lượt rơi vào người đã phá sản');
  JSON.stringify(game.publicState(room, now));
}

function playOne(nPlayers) {
  const room = game.newRoom('TEST');
  const names = ['Tùng', 'Lan', 'Hùng', 'Mai', 'Đức', 'Hoa'];
  for (let i = 0; i < nPlayers; i++) game.addPlayer(room, { name: names[i] });
  const host = room.players[0].id;
  const settings = {};
  for (const [k, opt] of Object.entries(RULE_OPTIONS)) settings[k] = rand(opt.values);
  game.handleAction(room, host, { type: 'settings', settings }, now);
  game.handleAction(room, host, { type: 'start' }, now);
  let steps = 0;
  while (room.phase !== 'over' && steps < 8000) {
    steps++;
    now += 500;
    for (const p of room.players) if (!p.bankrupt && p.money < 0 && room.phase !== 'over') resolveDebt(room, p);
    if (room.phase === 'over') break;
    // Thỉnh thoảng bot "ngủ gật" để đồng hồ lượt tự chơi hộ
    if (room.settings.turnSeconds && Math.random() < 0.03) now += room.settings.turnSeconds * 1000;
    game.tick(room, now);
    check(room);
    if (room.phase === 'over') break;
    const cur = room.players[room.turn];
    const props = Object.keys(room.props).map(Number);
    if (room.phase === 'auction') {
      const a = room.auction;
      const bidder = rand(room.players.filter((p) => !p.bankrupt));
      const r = Math.random();
      if (r < 0.4) tryAct(room, bidder.id, { type: 'bid', amount: a.highBid + 1 + Math.floor(Math.random() * 60) });
      else if (r < 0.8) tryAct(room, bidder.id, { type: 'passAuction' });
      else now += game.AUCTION_EXTEND_MS; // để hết giờ
    } else if (room.phase === 'roll') {
      if (cur.inJail && Math.random() < 0.3) tryAct(room, cur.id, { type: cur.jailCards.length ? 'useJailCard' : 'payJail' });
      tryAct(room, cur.id, { type: 'roll' });
    } else if (room.phase === 'buy') {
      const sq = BOARD[room.pendingBuy];
      tryAct(room, cur.id, { type: cur.money > sq.price + 50 && Math.random() < 0.8 ? 'buy' : 'skipBuy' });
    } else if (room.phase === 'buyout') {
      tryAct(room, cur.id, { type: Math.random() < 0.5 ? 'buyout' : 'skipBuyout' }) || tryAct(room, cur.id, { type: 'skipBuyout' });
    } else if (room.phase === 'disaster') {
      tryAct(room, cur.id, { type: 'disaster', idx: game.bestDisasterTarget(room, cur) });
    } else if (room.phase === 'pickSkip') {
      tryAct(room, cur.id, { type: 'pickSkip', target: game.bestSkipTarget(room, cur) });
    } else if (room.phase === 'xeomAsk') {
      tryAct(room, cur.id, { type: Math.random() < 0.5 ? 'xeomRide' : 'xeomSkip' }) || tryAct(room, cur.id, { type: 'xeomSkip' });
    } else if (room.phase === 'pickMove') {
      tryAct(room, cur.id, { type: 'pickMove', idx: Math.floor(Math.random() * 40) });
    } else if (room.phase === 'rap') {
      const by = room.rap.by;
      for (const o of room.players) if (room.rap && !o.bankrupt && o.id !== by) tryAct(room, o.id, { type: 'rapVote', good: Math.random() < 0.5 });
    } else if (room.phase === 'end') {
      if (Math.random() < 0.1) {
        const mine = props.filter((i) => room.props[i].owner === cur.id && !room.props[i].mortgaged);
        if (mine.length) tryAct(room, cur.id, { type: 'mortgage', idx: rand(mine) });
      }
      if (Math.random() < 0.1) {
        const mine = props.filter((i) => room.props[i].owner === cur.id && room.props[i].mortgaged);
        if (mine.length) tryAct(room, cur.id, { type: 'unmortgage', idx: rand(mine) });
      }
      if (Math.random() < 0.5) tryAct(room, cur.id, { type: 'build', idx: cur.pos, to: 1 + Math.floor(Math.random() * 5) });
      for (let k = 0; k < 6; k++) tryAct(room, cur.id, { type: 'build', idx: rand(props) });
      if (Math.random() < 0.05) {
        const others = room.players.filter((o) => o !== cur && !o.bankrupt);
        const other = rand(others);
        const mine = props.filter((i) => room.props[i].owner === cur.id);
        const theirs = props.filter((i) => room.props[i].owner === other.id);
        if (tryAct(room, cur.id, { type: 'tradePropose', to: other.id, give: { props: mine.slice(0, 1), money: 10 }, get: { props: theirs.slice(0, 1), money: 0 } })) {
          const t = room.trades[room.trades.length - 1];
          tryAct(room, other.id, { type: 'tradeRespond', tradeId: t.id, accept: Math.random() < 0.5 });
        }
      }
      if (Math.random() < 0.05) {
        const mine = props.filter((i) => room.props[i].owner === cur.id && room.props[i].houses > 0);
        if (mine.length) tryAct(room, cur.id, { type: 'sell', idx: rand(mine) });
      }
      if (cur.money < 0) resolveDebt(room, cur);
      if (room.phase === 'end' && room.players[room.turn] === cur) tryAct(room, cur.id, { type: 'endTurn' });
    }
    check(room);
  }
  return { over: room.phase === 'over', auctions: room.log.filter((l) => l.text.startsWith('🔨 ĐẤU GIÁ')).length, timeouts: room.log.filter((l) => l.text.startsWith('⏰')).length };
}

// ---- Kiểm tra riêng từng luật ----
function unitTests() {
  // Đấu giá: người cao nhất thắng, trả đúng giá đã trả
  {
    const room = game.newRoom('U1');
    const a = game.addPlayer(room, { name: 'A' });
    const b = game.addPlayer(room, { name: 'B' });
    game.handleAction(room, a.id, { type: 'settings', settings: { auction: true } }, now);
    game.handleAction(room, a.id, { type: 'start' }, now);
    const cur = room.players[room.turn];
    const other = cur === a ? b : a;
    room.phase = 'buy';
    room.pendingBuy = 39;
    game.handleAction(room, cur.id, { type: 'skipBuy' }, now);
    assert.strictEqual(room.phase, 'auction');
    game.handleAction(room, cur.id, { type: 'bid', amount: 100 }, now);
    game.handleAction(room, other.id, { type: 'bid', amount: 150 }, now);
    const before = other.money;
    game.handleAction(room, cur.id, { type: 'passAuction' }, now);
    assert.strictEqual(room.props[39].owner, other.id, 'Người trả cao nhất phải thắng');
    assert.strictEqual(other.money, before - 150, 'Trả đúng giá đấu');
    assert.notStrictEqual(room.phase, 'auction');
  }
  // Đấu giá hết giờ không ai trả → đất vẫn trống
  {
    const room = game.newRoom('U2');
    const a = game.addPlayer(room, { name: 'A' });
    game.addPlayer(room, { name: 'B' });
    game.handleAction(room, a.id, { type: 'settings', settings: { auction: true } }, now);
    game.handleAction(room, a.id, { type: 'start' }, now);
    room.phase = 'buy';
    room.pendingBuy = 1;
    game.handleAction(room, room.players[room.turn].id, { type: 'skipBuy' }, now);
    assert(!game.tick(room, now + 1000));
    assert(game.tick(room, now + game.AUCTION_START_MS + 1));
    assert.strictEqual(room.props[1].owner, null);
  }
  // Mặc định tắt đấu giá: không mua thì đất vẫn trống, đi tiếp
  {
    const room = game.newRoom('U2b');
    const a = game.addPlayer(room, { name: 'A' });
    game.addPlayer(room, { name: 'B' });
    assert.strictEqual(room.settings.auction, false, 'Mặc định phải tắt đấu giá');
    game.handleAction(room, a.id, { type: 'start' }, now);
    room.phase = 'buy';
    room.pendingBuy = 1;
    game.handleAction(room, room.players[room.turn].id, { type: 'skipBuy' }, now);
    assert.notStrictEqual(room.phase, 'auction');
    assert.strictEqual(room.auction, null);
    assert.strictEqual(room.props[1].owner, null);
  }
  // Nhận đất cắm sổ qua trao đổi phải nộp 10% lãi
  {
    const room = game.newRoom('U4');
    const a = game.addPlayer(room, { name: 'A' });
    const b = game.addPlayer(room, { name: 'B' });
    room.settings.trade = true;
    game.handleAction(room, a.id, { type: 'start' }, now);
    room.props[39].owner = a.id;
    room.props[39].mortgaged = true;
    const bBefore = b.money;
    game.handleAction(room, a.id, { type: 'tradePropose', to: b.id, give: { props: [39], money: 0 }, get: { props: [], money: 100 } }, now);
    game.handleAction(room, b.id, { type: 'tradeRespond', tradeId: room.trades[0].id, accept: true }, now);
    assert.strictEqual(b.money, bBefore - 100 - 36, 'B trả 100 + lãi 10% của 360 (vay 90% giá 400)');
    assert.strictEqual(room.props[39].owner, b.id);
  }
  // Hết giờ ván: người giàu nhất thắng
  {
    const room = game.newRoom('U5');
    const a = game.addPlayer(room, { name: 'A' });
    const b = game.addPlayer(room, { name: 'B' });
    game.handleAction(room, a.id, { type: 'settings', settings: { timeLimitMin: 30 } }, now);
    game.handleAction(room, a.id, { type: 'start' }, now);
    b.money += 500;
    assert(game.tick(room, now + 30 * 60000));
    assert.strictEqual(room.phase, 'over');
    assert.strictEqual(room.winnerId, b.id);
  }
  // Hết giờ lượt: máy tự đổ xúc xắc
  {
    const room = game.newRoom('U6');
    const a = game.addPlayer(room, { name: 'A' });
    game.addPlayer(room, { name: 'B' });
    game.handleAction(room, a.id, { type: 'settings', settings: { turnSeconds: 60 } }, now);
    game.handleAction(room, a.id, { type: 'start' }, now);
    assert(game.tick(room, now + 60000));
    assert(room.dice, 'Máy phải đổ xúc xắc hộ');
  }
  // Phá sản với người chơi: chủ nợ không được nhận thừa phần tiền người kia không có
  {
    const room = game.newRoom('U7');
    const a = game.addPlayer(room, { name: 'A' });
    const b = game.addPlayer(room, { name: 'B' });
    game.handleAction(room, a.id, { type: 'start' }, now);
    a.money = 30;
    b.money = 1000;
    room.props[39].owner = b.id;
    room.props[37].owner = b.id;
    room.props[39].houses = 0;
    a.money -= 200; b.money += 200; a.debtTo = b.id; // a nợ 200 tiền thuê, chỉ có 30
    game.handleAction(room, a.id, { type: 'bankrupt' }, now);
    assert.strictEqual(b.money, 1030, 'B chỉ nhận 30 thực có');
    assert.strictEqual(room.phase, 'over');
  }
  // Gom đủ 4 nhà ga thì thắng (bật mặc định): mua ga thứ 4 là thắng ngay; tắt luật thì không
  for (const railWin of [true, false]) {
    const room = game.newRoom('U8');
    const a = game.addPlayer(room, { name: 'A' });
    game.addPlayer(room, { name: 'B' });
    game.addPlayer(room, { name: 'C' });
    if (!railWin) game.handleAction(room, a.id, { type: 'settings', settings: { railWin: false } }, now);
    assert.strictEqual(room.settings.railWin, railWin);
    game.handleAction(room, a.id, { type: 'start' }, now);
    const cur = room.players[room.turn];
    for (const i of [5, 15, 25]) room.props[i].owner = cur.id;
    room.props[25].mortgaged = true; // ga đang cắm sổ vẫn tính
    room.phase = 'buy';
    room.pendingBuy = 35;
    game.handleAction(room, cur.id, { type: 'buy' }, now);
    if (railWin) {
      assert.strictEqual(room.phase, 'over', 'Mua ga thứ 4 phải thắng ngay');
      assert.strictEqual(room.winnerId, cur.id);
    } else {
      assert.notStrictEqual(room.phase, 'over', 'Tắt luật thì đủ 4 ga chưa thắng');
    }
  }
  // Nhận ga thứ 4 qua trao đổi cũng thắng
  {
    const room = game.newRoom('U9');
    const a = game.addPlayer(room, { name: 'A' });
    const b = game.addPlayer(room, { name: 'B' });
    game.addPlayer(room, { name: 'C' });
    room.settings.trade = true;
    game.handleAction(room, a.id, { type: 'start' }, now);
    for (const i of [5, 15, 25]) room.props[i].owner = a.id;
    room.props[35].owner = b.id;
    game.handleAction(room, b.id, { type: 'tradePropose', to: a.id, give: { props: [35], money: 0 }, get: { props: [], money: 300 } }, now);
    game.handleAction(room, a.id, { type: 'tradeRespond', tradeId: room.trades[0].id, accept: true }, now);
    assert.strictEqual(room.phase, 'over', 'Nhận ga thứ 4 qua trao đổi phải thắng');
    assert.strictEqual(room.winnerId, a.id);
  }
  console.log('✅ Kiểm tra từng luật: đấu giá, thiếu nhà, lãi cắm sổ, hết giờ ván, hết giờ lượt, phá sản, đủ 4 ga thắng: OK');
}

unitTests();
let finished = 0;
let auctions = 0;
let timeouts = 0;
const GAMES = 300;
for (let g = 0; g < GAMES; g++) {
  const r = playOne(2 + (g % 5));
  if (r.over) finished++;
  auctions += r.auctions;
  timeouts += r.timeouts;
}
console.log(`✅ Bot chơi thử ${GAMES} ván với luật ngẫu nhiên không lỗi. ${finished} ván có người thắng, ${auctions} phiên đấu giá, ${timeouts} lần hết giờ tự chơi.`);

// ---- Chế độ chơi với máy (bot.js) ----
const bot = require('../bot');
{
  // Thêm / bớt bot ở phòng chờ, chủ phòng luôn là người thật
  const room = game.newRoom('B1');
  const host = game.addPlayer(room, { name: 'Người' });
  game.handleAction(room, host.id, { type: 'addBot' }, now);
  game.handleAction(room, host.id, { type: 'addBot' }, now);
  assert.strictEqual(room.players.filter((p) => p.isBot).length, 2);
  const b1 = room.players.find((p) => p.isBot);
  assert.throws(() => game.handleAction(room, b1.id, { type: 'addBot' }, now), /chủ phòng/);
  game.handleAction(room, host.id, { type: 'removeBot', id: b1.id }, now);
  assert.strictEqual(room.players.length, 2);
  for (let i = 0; i < 4; i++) game.handleAction(room, host.id, { type: 'addBot' }, now);
  assert.strictEqual(room.players.length, 6);
  assert.throws(() => game.handleAction(room, host.id, { type: 'addBot' }, now), /đủ 6/);
  game.removePlayer(room, host.id);
  assert.strictEqual(room.players.length, 0, 'Người thật rời phòng thì dọn hết bot');
  assert.strictEqual(room.hostId, null);
}
{
  // Bot từ chối kèo lỗ, nhận kèo lời
  const room = game.newRoom('B2');
  const h = game.addPlayer(room, { name: 'Người' });
  const b = game.addBot(room);
  game.handleAction(room, h.id, { type: 'start' }, now);
  room.props[1].owner = h.id;
  room.props[3].owner = b.id;
  const t = (give, get) => ({ from: h.id, to: b.id, give, get });
  assert(!bot.tradeAccept(room, b, t({ props: [], money: 70 }, { props: [3], money: 0 })), 'Không bán ô cuối khu cho người ta gom đủ');
  assert(bot.tradeAccept(room, b, t({ props: [], money: 300 }, { props: [3], money: 0 })), 'Giá hời thì bán');
}

function playBots(nBots) {
  const room = game.newRoom('BOTS');
  const host = game.addPlayer(room, { name: 'Người' });
  for (let i = 0; i < nBots; i++) game.addBot(room);
  const settings = {};
  for (const [k, opt] of Object.entries(RULE_OPTIONS)) settings[k] = rand(opt.values);
  game.handleAction(room, host.id, { type: 'settings', settings }, now);
  game.handleAction(room, host.id, { type: 'start' }, now);
  host.isBot = true; // cho máy chơi hộ cả người thật để chạy hết ván
  let actions = 0;
  for (let steps = 0; steps < 60000 && room.phase !== 'over'; steps++) {
    now += 250;
    game.tick(room, now);
    if (bot.step(room, now)) actions++;
    check(room);
  }
  return { over: room.phase === 'over', actions };
}
let botFinished = 0;
let botActions = 0;
const BOT_GAMES = 60;
for (let g = 0; g < BOT_GAMES; g++) {
  const r = playBots(1 + (g % 5));
  if (r.over) botFinished++;
  botActions += r.actions;
}
assert(botActions > BOT_GAMES * 50, 'Bot phải tự chơi được');
console.log(`✅ Bot tự đấu ${BOT_GAMES} ván không lỗi luật. ${botFinished} ván phân thắng bại, ${botActions} nước đi.`);
