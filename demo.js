// Phòng demo để thử nhanh các thay đổi: tạo sẵn ván 2 người (Bạn + Bot Tèo), đặt sẵn đất, nhà, vị trí,
// xúc xắc và thẻ bài trên cùng, để chỉ cần bấm "Đổ xúc xắc" là gặp đúng tình huống.
// Mở trang /demo-test.html để chọn kịch bản.
const game = require('./game');
const GD = require('./public/game-data');

const CHANCE_CYCLO = GD.CHANCE.findIndex((c) => c.a.t === 'cyclo');
const CHEST_RAP = GD.CHEST.findIndex((c) => c.a.t === 'rap');
const CHEST_BLACKOUT = GD.CHEST.findIndex((c) => c.a.t === 'blackout');
const CHEST_SKIP_SELF = GD.CHEST.findIndex((c) => c.a.t === 'skipSelf');
const CHEST_SKIP_OTHER = GD.CHEST.findIndex((c) => c.a.t === 'skipOther');

const SCENARIOS = {
  caunho: {
    title: '🍆 Xem hình Cậu nhỏ',
    note: 'Bạn và Bot Tèo đều dùng hình Cậu nhỏ. Bấm Đổ xúc xắc để xem nhân vật đi trên bàn 3D.',
    shape: 'willy',
    setup: ({ me }) => {
      me.pos = 0;
    },
  },
  rua: {
    title: '🐢 Xem hình Rùa',
    note: 'Bạn và Bot Tèo đều dùng hình Rùa. Bấm Đổ xúc xắc để xem nhân vật đi trên bàn 3D.',
    shape: 'turtle',
    setup: ({ me }) => {
      me.pos = 0;
    },
  },
  xichlo: {
    title: '🛺 Vận may: Xích lô du lịch',
    note: 'Bấm Đổ xúc xắc → tới Vận may, bốc thẻ Xích lô du lịch → bấm 1 ô trên bàn (trừ ga, ô Bị đi tù), quân đi tới đó (qua Xuất phát vẫn +200).',
    setup: ({ room, me, bot }) => {
      me.pos = 0;
      room.rigDice = [[3, 4]];
      topCard(room, 'chance', CHANCE_CYCLO);
      own(room, bot, [[39, 2]]);
    },
  },
  xeom: {
    title: '🛵 Dừng ở Xe ôm truyền thống',
    note: 'Bấm Đổ xúc xắc → dừng ở ô góc Xe ôm truyền thống → trả 150 củ tiền xe → bấm 1 ô trên bàn (trừ ga, ô Bị đi tù), xe ôm chở tới đó, qua Xuất phát không nhận lương.',
    setup: ({ room, me }) => {
      me.pos = 13;
      room.rigDice = [[3, 4]];
    },
  },
  ratu: {
    title: '👮 Ngồi tù: đổ 3 lần không ra đôi',
    note: 'Bạn đang ngồi tù. Mỗi lượt bấm Đổ cầu đôi (xúc xắc đặt sẵn không ra đôi). Lần 1, 2, 3 vẫn ngồi tù; lần thứ 4 được thả tự do, không mất tiền, đổ như lượt thường.',
    setup: ({ room, me }) => {
      me.pos = 10;
      me.inJail = true;
      me.jailTurns = 0;
      // Bạn: 1+2, 2+4, 1+3 (không đôi), lần 4: 2+5; Bot Tèo đổ xen giữa: 3+5, 4+6, 1+5
      room.rigDice = [[1, 2], [3, 5], [2, 4], [4, 6], [1, 3], [1, 5], [2, 5]];
    },
  },
  catdien: {
    title: '🔌 Cơ hội: Cắt điện (5 lần đổ)',
    note: 'Bấm Đổ xúc xắc → tới Cơ hội, bốc thẻ Cắt điện → bấm 1 ô của Bot Tèo. Ô ghi "⚡ MẤT ĐIỆN · 5", mỗi lần Bot đổ xúc xắc bớt 1, hết 5 lần thì có điện.',
    setup: ({ room, me, bot }) => {
      me.pos = 10;
      room.rigDice = [[3, 4]];
      topCard(room, 'chest', CHEST_BLACKOUT);
      own(room, bot, [[16, 0], [18, 2], [19, 5], [21, 3], [25, 0], [28, 0]]);
    },
  },
  matluot: {
    title: '💤 Cơ hội: Ngủ quên (mất lượt)',
    note: 'Bấm Đổ xúc xắc → tới Cơ hội, bốc thẻ Ngủ quên. Kết thúc lượt: Bot Tèo đi, rồi tới lượt bạn thì bị bỏ qua (tên có 💤), Bot đi tiếp.',
    setup: ({ room, me }) => {
      me.pos = 10;
      room.rigDice = [[3, 4]];
      topCard(room, 'chest', CHEST_SKIP_SELF);
    },
  },
  daoduong: {
    title: '🍻 Cơ hội: Rủ đi nhậu (bắt người khác mất lượt)',
    note: 'Bấm Đổ xúc xắc → tới Cơ hội, bốc thẻ Rủ đi nhậu → bấm tên Bot Tèo. Kết thúc lượt thì Bot bị bỏ qua, tới lượt bạn luôn.',
    setup: ({ room, me }) => {
      me.pos = 10;
      room.rigDice = [[3, 4]];
      topCard(room, 'chest', CHEST_SKIP_OTHER);
    },
  },
  rap: {
    title: '🎤 Cơ hội: Giờ rap',
    note: 'Bấm Đổ xúc xắc → tới Cơ hội, bốc thẻ Giờ rap. Bạn rap, Bot Tèo chấm (hay cho 30, chưa hay cho 20). Hết 30 giây ai chưa chấm tính là chưa hay.',
    setup: ({ room, me }) => {
      me.pos = 10;
      room.rigDice = [[3, 4]];
      topCard(room, 'chest', CHEST_RAP);
    },
  },
  botrap: {
    title: '🎤 Bot bốc Giờ rap, bạn chấm',
    note: 'Bot Tèo đi trước, bốc thẻ Giờ rap. Bạn bấm 🔥 Hay (cho 30) hoặc 😐 Chưa hay (cho 20).',
    botFirst: true,
    setup: ({ room, bot }) => {
      bot.pos = 10;
      room.rigDice = [[3, 4]];
      topCard(room, 'chest', CHEST_RAP);
    },
  },
  mualai: {
    title: '🤝 Trả thuê xong mua lại đất',
    note: 'Bấm Đổ xúc xắc → dừng ở Phố Hai Bà Trưng có 2 nhà của Bot Tèo, trả tiền thuê rồi được hỏi mua lại cả ô. Ô này đã bị mua lại 1 lần nên lần này: đất 200 +40% = 280, 2 nhà 200 +70% = 340, tổng 620 củ.',
    setup: ({ room, me, bot }) => {
      me.pos = 12;
      room.rigDice = [[3, 4]];
      own(room, bot, [[19, 2], [18, 0], [21, 5]]);
      room.props[19].buyouts = 1; // đã bị mua lại 1 lần
    },
  },
  chuocso: {
    title: '🏦 Dừng ở đất đang cắm sổ: chuộc ra mua',
    note: 'Bấm Đổ xúc xắc → dừng ở Phố Hai Bà Trưng của Bot Tèo (đang cắm sổ, có 2 nhà). Không trả thuê, được hỏi chuộc ra mua với giá chuộc sổ (110% của đất + nhà = 440 củ), tiền trả ngân hàng.',
    setup: ({ room, me, bot }) => {
      me.pos = 12;
      room.rigDice = [[3, 4]];
      own(room, bot, [[19, 2, true]]);
    },
  },
  gomkhu: {
    title: '🎯 Mua ô cuối khu màu: xây nhà luôn',
    note: 'Bạn có sẵn Phố Huế và Phố Bà Triệu (khu cam). Bấm Đổ xúc xắc → dừng ở Phố Hai Bà Trưng còn trống → Mua → gom đủ khu, bảng gợi ý xây 1–4 nhà hiện luôn.',
    setup: ({ room, me }) => {
      me.pos = 12;
      room.rigDice = [[3, 4]];
      own(room, me, [[16, 0], [18, 0]]);
    },
  },
  xaynha: {
    title: '🏗️ Đứng vào đất mình: gợi ý xây nhà',
    note: 'Bấm Đổ xúc xắc → dừng ở Phố Hai Bà Trưng của bạn (đủ khu cam, đang có 1 nhà). Bảng gợi ý hiện nút 2 / 3 / 4 nhà kèm chi phí và tiền thuê tăng thêm, bấm là xây một lèo.',
    setup: ({ room, me }) => {
      me.pos = 12;
      room.rigDice = [[3, 4]];
      own(room, me, [[16, 0], [18, 0], [19, 1]]);
    },
  },
  xaynha0: {
    title: '🏗️ Đất trống của mình: xây từ nhà 1',
    note: 'Bấm Đổ xúc xắc → dừng ở Phố Hàng Mã của bạn (đủ khu, đất trống). Bảng gợi ý hiện đủ 4 nút 1 / 2 / 3 / 4 nhà kèm chi phí và tiền thuê.',
    setup: ({ room, me }) => {
      me.pos = 4;
      room.rigDice = [[2, 5]];
      own(room, me, [[11, 0], [13, 0], [14, 0]]);
    },
  },
  khachsan: {
    title: '🏨 Đủ 4 nhà: lên khách sạn',
    note: 'Bấm Đổ xúc xắc → dừng ở Phố Tràng Tiền của bạn, đã có sẵn 4 nhà. Bảng gợi ý hiện nút Khách sạn.',
    setup: ({ room, me }) => {
      me.pos = 30;
      room.rigDice = [[3, 4]];
      me.money = 2500;
      own(room, me, [[37, 4], [39, 0]]);
    },
  },
};

function topCard(room, deck, cardIdx) {
  room.decks[deck] = [cardIdx, ...room.decks[deck].filter((i) => i !== cardIdx)];
}

// [ô, số nhà (5 = khách sạn), cắm sổ?]
function own(room, p, list) {
  for (const [i, houses, mortgaged = false] of list) {
    Object.assign(room.props[i], { owner: p.id, houses, mortgaged });
    if (houses === 5) room.bank.hotels -= 1;
    else room.bank.houses -= houses;
  }
}

// Tạo phòng demo, trả về token của người chơi "Bạn" để trình duyệt vào thẳng ván
function createDemo(id, key) {
  const sc = SCENARIOS[key];
  if (!sc) throw new game.GameError('Không có kịch bản demo này.');
  const room = game.newRoom(id);
  const me = game.addPlayer(room, { name: 'Bạn', color: GD.PLAYER_COLORS[0], shape: sc.shape || 'rabbit' });
  const bot = game.addBot(room);
  if (sc.shape) bot.shape = sc.shape;
  game.handleAction(room, me.id, { type: 'start' });
  room.turn = room.players.indexOf(sc.botFirst ? bot : me);
  sc.setup({ room, me, bot });
  room.moneySnap = null; // mốc tiền mới, không tính tiền đặt sẵn là "thay đổi"
  room.log.push({ t: Date.now(), text: `🧪 Demo: ${sc.title}. ${sc.note}`, turn: null });
  room.moneySnap = Object.fromEntries(room.players.map((p) => [p.id, p.money]));
  return { room, token: me.token };
}

const list = () => Object.entries(SCENARIOS).map(([key, s]) => ({ key, title: s.title, note: s.note }));

module.exports = { createDemo, list };
