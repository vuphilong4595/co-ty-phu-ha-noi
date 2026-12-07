// Phòng demo để thử nhanh các thay đổi: tạo sẵn ván 2 người (Bạn + Bot Tèo), đặt sẵn đất, nhà, vị trí,
// xúc xắc và thẻ bài trên cùng, để chỉ cần bấm "Đổ xúc xắc" là gặp đúng tình huống.
// Mở trang /demo-test.html để chọn kịch bản.
const game = require('./game');
const GD = require('./public/game-data');

const CHANCE_DISASTER = GD.CHANCE.findIndex((c) => c.a.t === 'disaster');
const CHEST_DISASTER = GD.CHEST.findIndex((c) => c.a.t === 'disaster');
const CHANCE_BACK = GD.CHANCE.findIndex((c) => c.a.t === 'back');
const CHEST_BLACKOUT = GD.CHEST.findIndex((c) => c.a.t === 'blackout');

const SCENARIOS = {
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
    note: 'Bấm Đổ xúc xắc → tới Cơ hội, bốc thẻ Cắt điện → bấm 1 ô sáng của Bot Tèo (kể cả khách sạn, ga). Ô đó tối lại, ghi MẤT ĐIỆN. Chỉ khi cả bạn và Bot đều qua Xuất phát (Bot đứng gần sẵn) mới có điện lại.',
    setup: ({ room, me, bot }) => {
      me.pos = 10;
      bot.pos = 34; // Bot sắp qua Xuất phát, bạn còn xa: thấy ô vẫn mất điện cho tới khi bạn cũng cán đích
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
  const me = game.addPlayer(room, { name: 'Bạn', color: GD.PLAYER_COLORS[0], shape: 'rabbit' });
  const bot = game.addBot(room);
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
