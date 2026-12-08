// Phòng demo để thử nhanh các thay đổi: tạo sẵn ván 2 người (Bạn + Bot Tèo), đặt sẵn đất, nhà, vị trí,
// xúc xắc và thẻ bài trên cùng, để chỉ cần bấm "Đổ xúc xắc" là gặp đúng tình huống.
// Mở trang /demo-test.html để chọn kịch bản.
const game = require('./game');
const GD = require('./public/game-data');

const CHANCE_DISASTER = GD.CHANCE.findIndex((c) => c.a.t === 'disaster');
const CHEST_DISASTER = GD.CHEST.findIndex((c) => c.a.t === 'disaster');
const CHANCE_BACK = GD.CHANCE.findIndex((c) => c.a.t === 'back');
const CHANCE_CYCLO = GD.CHANCE.findIndex((c) => c.a.t === 'cyclo');
const CHEST_BLACKOUT = GD.CHEST.findIndex((c) => c.a.t === 'blackout');
const CHEST_RAP = GD.CHEST.findIndex((c) => c.a.t === 'rap');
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
    note: 'Bấm Đổ xúc xắc → tới Vận may, bốc thẻ Xích lô du lịch → bấm 1 ô bất kỳ trên bàn, quân đi tới đó (qua Xuất phát vẫn +200).',
    setup: ({ room, me, bot }) => {
      me.pos = 0;
      room.rigDice = [[3, 4]];
      topCard(room, 'chance', CHANCE_CYCLO);
      own(room, bot, [[39, 2]]);
    },
  },
  xeom: {
    title: '🛵 Dừng ở Xe ôm truyền thống',
    note: 'Bấm Đổ xúc xắc → dừng ở ô góc Xe ôm truyền thống → bấm 1 ô bất kỳ trên bàn, xe ôm chở tới đó.',
    setup: ({ room, me }) => {
      me.pos = 13;
      room.rigDice = [[3, 4]];
    },
  },
  thientai: {
    title: '🌪️ Vận may: Thiên tai',
    note: 'Bấm Đổ xúc xắc → tới Vận may, bốc thẻ Thiên tai → chọn 1 ô của Bot Tèo để phá.',
    setup: ({ room, me, bot }) => {
      me.pos = 0;
      room.rigDice = [[3, 4]];
      topCard(room, 'chance', CHANCE_DISASTER);
      own(room, bot, [[1, 0], [3, 1], [6, 3], [8, 5], [9, 2], [5, 0]]);
      // Đất cắm sổ: ô mờ, cờ / nhà máy / đầu tàu vẫn màu chủ
      own(room, bot, [[11, 0, true], [12, 0, true], [15, 0, true]]);
    },
  },
  chonglung: {
    title: '🕴️ Cơ hội: Có người chống lưng',
    note: 'Bấm Đổ xúc xắc → tới Cơ hội, bốc thẻ Có người chống lưng → chọn 1 ô của Bot Tèo để phá.',
    setup: ({ room, me, bot }) => {
      me.pos = 10;
      room.rigDice = [[3, 4]];
      topCard(room, 'chest', CHEST_DISASTER);
      own(room, bot, [[16, 0], [18, 1], [19, 3], [21, 5], [23, 2], [24, 0, true], [25, 0, true]]);
    },
  },
  catdien: {
    title: '🔌 Cơ hội: Cắt điện',
    note: 'Bấm Đổ xúc xắc → tới Cơ hội, bốc thẻ Cắt điện → bấm 1 ô sáng của Bot Tèo (kể cả khách sạn, ga). Ô đó tối lại, ghi MẤT ĐIỆN. Ô chỉ có điện lại khi Bot (chủ đất) đi đủ 1 vòng 40 ô; bấm vào ô để xem còn bao nhiêu ô.',
    setup: ({ room, me, bot }) => {
      me.pos = 10;
      room.rigDice = [[3, 4]];
      topCard(room, 'chest', CHEST_BLACKOUT);
      own(room, bot, [[16, 0], [18, 2], [19, 5], [21, 3], [25, 0], [28, 0]]);
    },
  },
  botthientai: {
    title: '🤖 Bot bốc Thiên tai, phá đất của bạn',
    note: 'Bot Tèo đi trước: tới Vận may, bốc Thiên tai và tự chọn 1 ô của bạn để phá (khách sạn được an toàn).',
    botFirst: true,
    setup: ({ room, me, bot }) => {
      bot.pos = 0;
      room.rigDice = [[3, 4]];
      topCard(room, 'chance', CHANCE_DISASTER);
      own(room, me, [[1, 0], [3, 1], [6, 3], [8, 5], [9, 2]]);
    },
  },
  lui3: {
    title: '↩️ Bị lùi 3 ô rồi trả tiền thuê',
    note: 'Bấm Đổ xúc xắc → tới Vận may, bị lùi 3 ô vào Phố Hai Bà Trưng của Bot Tèo. Thông báo tiền chỉ hiện khi quân đã lùi xong.',
    setup: ({ room, me, bot }) => {
      me.pos = 15;
      room.rigDice = [[3, 4]];
      topCard(room, 'chance', CHANCE_BACK);
      own(room, bot, [[16, 0], [18, 0], [19, 2]]);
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
    note: 'Bấm Đổ xúc xắc → dừng ở Phố Hai Bà Trưng có 2 nhà của Bot Tèo, trả tiền thuê rồi được hỏi mua lại cả ô (giá đất + 2 nhà, cộng 70%).',
    setup: ({ room, me, bot }) => {
      me.pos = 12;
      room.rigDice = [[3, 4]];
      own(room, bot, [[19, 2], [18, 0], [21, 5]]);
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
  xuatphat: {
    title: '💸 Qua Xuất phát rồi trả tiền thuê',
    note: 'Bấm Đổ xúc xắc → qua Xuất phát (+200), dừng ở đất của Bot Tèo (trả thuê). Phải ra 2 thông báo riêng, không gộp.',
    setup: ({ room, me, bot }) => {
      me.pos = 36;
      room.rigDice = [[3, 4]];
      own(room, bot, [[1, 0], [3, 2]]);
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
