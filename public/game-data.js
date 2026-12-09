// Dữ liệu bàn cờ dùng chung cho server (Node) và trình duyệt.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GameData = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const CURRENCY = 'củ';
  const START_MONEY = 1500;
  const GO_SALARY = 200;
  const JAIL_FINE = 50;
  const JAIL_POS = 10;

  const GROUPS = {
    brown:     { name: 'Ngõ nhỏ',        color: '#8d5a2b', houseCost: 50 },
    lightblue: { name: 'Phố Cổ ăn chơi', color: '#5fc1e6', houseCost: 50 },
    pink:      { name: 'Phố Hàng',       color: '#d9479b', houseCost: 100 },
    orange:    { name: 'Phố Pháp',       color: '#f08a24', houseCost: 100 },
    red:       { name: 'Trục đường lớn', color: '#e03c31', houseCost: 150 },
    yellow:    { name: 'Tây Hồ',         color: '#f2c81b', houseCost: 150 },
    green:     { name: 'Ba Đình',        color: '#2e9e5b', houseCost: 200 },
    darkblue:  { name: 'Hồ Gươm',        color: '#2b4c9a', houseCost: 200 },
  };

  const P = (name, group, price, rent, desc) => ({ type: 'prop', name, group, price, rent, desc });
  const R = (name, desc) => ({ type: 'rail', name, price: 200, desc, icon: '🚆' });
  const U = (name, icon, desc) => ({ type: 'util', name, price: 150, desc, icon });

  const BOARD = [
    { type: 'go', name: 'Xuất phát', icon: '🏁', desc: 'Đi qua là lĩnh lương 200 củ. Sếp bảo: "Tháng này công ty khó khăn lắm em ạ".' },
    P('Ngõ Văn Chương', 'brown', 60, [2, 10, 30, 90, 160, 250], 'Ngõ bé tí, hai xe máy đi ngược chiều là phải nín thở.'),
    { type: 'chest', name: 'Cơ hội', icon: '🏮', desc: 'Bốc một thẻ Cơ hội.' },
    P('Ngõ Chợ Khâm Thiên', 'brown', 60, [4, 20, 60, 180, 320, 450], 'Ngõ sâu, shipper đi lạc ba vòng mới tìm ra nhà.'),
    { type: 'tax', name: 'Phạt nguội', icon: '📸', amount: 200, desc: 'Camera chụp được bạn vượt đèn vàng từ tháng trước. Nộp 200 củ.' },
    R('Ga Hà Nội', 'Ga tàu lâu đời nhất thành phố, bánh mì ở cổng ga ngon mà đắt.'),
    P('Phố Tạ Hiện', 'lightblue', 100, [6, 30, 90, 270, 400, 550], 'Phố bia. Tối đến ghế nhựa chiếm hết vỉa hè, đi bộ phải lách.'),
    { type: 'chance', name: 'Vận may', icon: '🍀', desc: 'Bốc một thẻ Vận may.' },
    P('Phố Mã Mây', 'lightblue', 100, [6, 30, 90, 270, 400, 550], 'Khách Tây đông hơn người Việt. Ra đường nói "hello" cho chắc.'),
    P('Phố Hàng Buồm', 'lightblue', 120, [8, 40, 100, 300, 450, 600], 'Chè, ô mai, bánh khúc. Vào ăn một món là thèm thêm ba món.'),
    { type: 'jail', name: 'Đi tù', icon: '👮', iconHtml: '<img src="/badge.svg" class="badge-ic" alt="Huy hiệu công an">', desc: 'Đi ngang qua thì chỉ là ghé chơi. Bị bắt vào thì phải ngồi tù, chưa được ra.' },
    P('Phố Hàng Mã', 'pink', 140, [10, 50, 150, 450, 625, 750], 'Trung thu đông đến mức đứng yên cũng bị đẩy đi.'),
    U('Điện lực', '⚡', 'Hè 40 độ là cúp. Nhưng hoá đơn thì vẫn tới đều đặn.'),
    P('Phố Hàng Bạc', 'pink', 140, [10, 50, 150, 450, 625, 750], 'Tiệm vàng bạc san sát. Đi qua tự nhiên thấy mình nghèo.'),
    P('Phố Hàng Gai', 'pink', 160, [12, 60, 180, 500, 700, 900], 'Lụa tơ tằm đẹp, giá cũng đẹp, chỉ có ví là không đẹp.'),
    R('Ga Long Biên', 'Tàu chạy sát nhà dân, cà phê đường tàu chụp ảnh sống ảo.'),
    P('Phố Huế', 'orange', 180, [14, 70, 200, 550, 750, 950], 'Phố giày dép. Mua một đôi, về nhà phát hiện chật.'),
    { type: 'chest', name: 'Cơ hội', icon: '🏮', desc: 'Bốc một thẻ Cơ hội.' },
    P('Phố Bà Triệu', 'orange', 180, [14, 70, 200, 550, 750, 950], 'Bún bò, phở, kem... đi một đoạn là tăng hai cân.'),
    P('Phố Hai Bà Trưng', 'orange', 200, [16, 80, 220, 600, 800, 1000], 'Hàng cây cổ thụ đẹp, giờ cao điểm tắc đẹp không kém.'),
    { type: 'free', name: 'Xe ôm truyền thống', icon: '🛵', fare: 150, desc: 'Bác xe ôm đầu ngõ chở đi đâu cũng được: trả 150 củ tiền xe thì chọn 1 ô trên bàn để tới (trừ nhà ga và ô Bị đi tù; đi xe ôm qua Xuất phát không nhận lương). Không đủ tiền hoặc không đi thì thôi.' },
    P('Phố Kim Mã', 'red', 220, [18, 90, 250, 700, 875, 1050], 'Đường lớn, nhiều ngân hàng. Rút tiền dễ, giữ tiền khó.'),
    { type: 'chance', name: 'Vận may', icon: '🍀', desc: 'Bốc một thẻ Vận may.' },
    P('Đường Láng Hạ', 'red', 220, [18, 90, 250, 700, 875, 1050], 'Toà nhà văn phòng mọc như nấm, chỗ gửi xe thì không.'),
    P('Phố Giảng Võ', 'red', 240, [20, 100, 300, 750, 925, 1100], 'Hồ Giảng Võ buổi chiều đẹp, nếu không kẹt xe.'),
    R('Ga Cát Linh', 'Tàu trên cao chạy êm ru, đứng trên đó ngắm phố như khách du lịch.'),
    P('Phố Xuân Diệu', 'yellow', 260, [22, 110, 330, 800, 975, 1150], 'Tây Hồ chill, cà phê một ly bằng ba bát phở.'),
    P('Phố Quảng An', 'yellow', 260, [22, 110, 330, 800, 975, 1150], 'Biệt thự view hồ. Hàng xóm toàn người nước ngoài.'),
    U('Nước sạch', '💧', 'Nước có lúc hơi đục, hoá đơn thì lúc nào cũng trong veo.'),
    P('Phố Đặng Thai Mai', 'yellow', 280, [24, 120, 360, 850, 1025, 1200], 'Phố nhà giàu Tây Hồ. Xe đỗ trước cửa toàn xe tiền tỷ.'),
    { type: 'gotojail', name: 'Bị đi tù', icon: '👮', desc: 'Bị tuýt còi! Phải đi tù ngay, không qua Xuất phát, không nhận lương.' },
    P('Phố Phan Đình Phùng', 'green', 300, [26, 130, 390, 900, 1100, 1275], 'Con đường đẹp nhất Hà Nội. Mùa thu ai cũng ra chụp ảnh.'),
    P('Phố Hoàng Diệu', 'green', 300, [26, 130, 390, 900, 1100, 1275], 'Yên tĩnh, rợp bóng cây, cảm giác đi ngang là phải đi chậm lại.'),
    { type: 'chest', name: 'Cơ hội', icon: '🏮', desc: 'Bốc một thẻ Cơ hội.' },
    P('Phố Điện Biên Phủ', 'green', 320, [28, 150, 450, 1000, 1200, 1400], 'Đại lộ cây xanh, bánh mì ở đây ngon nổi tiếng.'),
    R('Ga Nhổn', 'Chờ mãi mới có, giờ đi thì sướng.'),
    { type: 'chance', name: 'Vận may', icon: '🍀', desc: 'Bốc một thẻ Vận may.' },
    P('Phố Tràng Tiền', 'darkblue', 350, [35, 175, 500, 1100, 1300, 1500], 'Kem Tràng Tiền, xếp hàng mỏi chân vẫn phải ăn.'),
    { type: 'tax', name: 'Phí gửi xe Phố Cổ', icon: '🅿️', amount: 100, desc: 'Gửi xe 30 phút, phí bằng một bát phở đặc biệt. Nộp 100 củ.' },
    P('Phố Đinh Tiên Hoàng', 'darkblue', 400, [50, 200, 600, 1400, 1700, 2000], 'View Hồ Gươm triệu đô. Rùa vẫn đang nhìn bạn.'),
  ];

  // Thẻ bài: 16 lá mỗi bộ như bản chuẩn, thêm lá tấn công và các lá cho tiền.
  // Kiểu hành động (t): money, move, back, jail, jailCard, nearestRail, nearestUtil, repairs, payEach, collectEach,
  // disaster (Vận may: Thiên tai / Cơ hội: Có người chống lưng): người bốc chọn 1 ô đất của người khác để phá
  // 1 bậc; đất trống / 1 nhà thì mất luôn đất; khách sạn không phá được,
  // blackout (Cơ hội: Cắt điện): người bốc chọn 1 ô đất bất kỳ của đối thủ (kể cả khách sạn, ga, điện nước);
  // ô đó mất điện, không thu tiền thuê cho tới khi chủ ô đổ xúc xắc đủ 5 lần
  const CHANCE = [
    { text: 'THIÊN TAI! Bão quét qua phố. Chọn 1 ô đất của người khác để phá 1 bậc nhà.', a: { t: 'disaster' } },
    { text: 'Trúng Vietlott giải khuyến khích. Nhận 150 củ!', a: { t: 'money', n: 150 } },
    { text: 'Ra phố Đinh Tiên Hoàng ngắm Hồ Gươm. Rùa nhìn bạn đầy ẩn ý.', a: { t: 'move', to: 39 } },
    { text: 'Sếp duyệt lương sớm! Về Xuất phát lĩnh 200 củ.', a: { t: 'move', to: 0 } },
    { text: 'Đi Phố Huế mua giày Tết. Qua Xuất phát thì nhận lương.', a: { t: 'move', to: 16 } },
    { text: 'Hẹn crush ở Tạ Hiện. Đi tới Phố Tạ Hiện.', a: { t: 'move', to: 6 } },
    { text: 'Mưa 30 phút, phố ngập ngang đùi. Xe chết máy, dắt lùi 3 ô.', a: { t: 'back', n: 3 } },
    { text: 'Vượt đèn đỏ ở Ngã Tư Sở, bị CSGT tuýt còi. Đi tù!', a: { t: 'jail' } },
    { text: 'Thẻ "Có người quen": được ra tù sớm một lần. Giữ cẩn thận!', a: { t: 'jailCard' } },
    { text: 'Bắt tàu đi ga gần nhất. Nếu ga có chủ, trả gấp đôi tiền vé.', a: { t: 'nearestRail' } },
    { text: 'Nhà dột mùa mưa phải sửa: 25 củ mỗi nhà, 100 củ mỗi khách sạn.', a: { t: 'repairs', house: 25, hotel: 100 } },
    { text: 'Bị bầu làm tổ trưởng dân phố. Mời mỗi người một chầu trà đá: trả mỗi người 50 củ.', a: { t: 'payEach', n: 50 } },
    { text: 'Bán đồng nát được giá. Nhận 50 củ.', a: { t: 'money', n: 50 } },
    { text: 'Đỗ xe trên vỉa hè, bị phạt. Nộp 15 củ.', a: { t: 'money', n: -15 } },
    { text: 'Livestream bán hàng chốt đơn liên tục. Nhận 100 củ.', a: { t: 'money', n: 100 } },
    { text: 'Đặt xe ôm công nghệ, bị chở tới Điện lực hoặc Nước sạch gần nhất. Nếu có chủ, đổ lại xúc xắc và trả gấp 10 lần.', a: { t: 'nearestUtil' } },
    { text: 'Đặt Grab nhầm điểm đón, bị chở tới ga gần nhất. Nếu ga có chủ, trả gấp đôi tiền vé.', a: { t: 'nearestRail' } },
    { text: 'XÍCH LÔ DU LỊCH! Bác tài mời lên xe dạo phố. Chọn 1 ô trên bàn để tới, trừ nhà ga và ô Bị đi tù (qua Xuất phát vẫn nhận lương).', a: { t: 'cyclo' } },
    // Thêm lá cho tiền
    { text: 'Cổ phiếu "ăn theo" tin đồn bỗng tăng trần 3 phiên. Chốt lời 200 củ!', a: { t: 'money', n: 200 } },
    { text: 'Quán phở gia truyền nhờ bạn làm mẫu chụp quảng cáo. Nhận 120 củ.', a: { t: 'money', n: 120 } },
    { text: 'Video bạn ăn bánh cuốn Thanh Trì lên xu hướng. Tiền quảng cáo về 80 củ.', a: { t: 'money', n: 80 } },
    { text: 'Trúng thưởng bốc thăm siêu thị dịp khai trương. Nhận 60 củ.', a: { t: 'money', n: 60 } },
    { text: 'Làm MC đám cưới cho bạn thân, nói hay cả họ khen. Mỗi người mừng bạn 20 củ.', a: { t: 'collectEach', n: 20 } },
  ];

  const CHEST = [
    { text: 'CÓ NGƯỜI CHỐNG LƯNG! Ô dù to gọi điện "xử lý" giúp. Chọn 1 ô đất của người khác để phá 1 bậc nhà.', a: { t: 'disaster' } },
    { text: 'CẮT ĐIỆN! Điện lực "bảo trì đột xuất". Chọn 1 ô đất của đối thủ để cắt điện: ô đó không thu được tiền thuê cho tới khi chủ đất đổ xúc xắc đủ 5 lần.', a: { t: 'blackout' } },
    { text: 'Bà ngoại lì xì Tết. Nhận 100 củ.', a: { t: 'money', n: 100 } },
    { text: 'Ăn bún chả phố cổ bị chặt chém. Trả 50 củ.', a: { t: 'money', n: -50 } },
    { text: 'Tiền điện tháng 7 về, điều hoà chạy cả đêm. Trả 100 củ.', a: { t: 'money', n: -100 } },
    { text: 'Sinh nhật bạn! Mỗi người mừng 10 củ.', a: { t: 'collectEach', n: 10 } },
    { text: 'Được hoàn thuế thu nhập cá nhân. Nhận 20 củ.', a: { t: 'money', n: 20 } },
    { text: 'Đạt giải nhì karaoke tổ dân phố. Nhận 10 củ.', a: { t: 'money', n: 10 } },
    { text: 'Đóng bảo hiểm xe máy. Trả 50 củ.', a: { t: 'money', n: -50 } },
    { text: 'Bán căn hộ tập thể Kim Liên được giá. Nhận 200 củ.', a: { t: 'money', n: 200 } },
    { text: 'Thẻ "Bác là chỗ quen": được ra tù sớm một lần.', a: { t: 'jailCard' } },
    { text: 'Không đội mũ bảo hiểm. Đi tù!', a: { t: 'jail' } },
    { text: 'Về Xuất phát nhận lương 200 củ.', a: { t: 'move', to: 0 } },
    { text: 'Đóng học phí lớp tiếng Anh cho con. Trả 50 củ.', a: { t: 'money', n: -50 } },
    { text: 'Nhặt được ví, đem trả, được cảm ơn 25 củ.', a: { t: 'money', n: 25 } },
    { text: 'Sửa đường ống nước cả khu: 40 củ mỗi nhà, 115 củ mỗi khách sạn.', a: { t: 'repairs', house: 40, hotel: 115 } },
    { text: 'Đi họp tổ dân phố, có bồi dưỡng. Nhận 50 củ.', a: { t: 'money', n: 50 } },
    { text: 'Cho sinh viên thuê phòng trọ, thu tiền cọc. Nhận 100 củ.', a: { t: 'money', n: 100 } },
    { text: 'NGỦ QUÊN! Tối qua bia hơi Tạ Hiện tới 2 giờ sáng. Bạn mất lượt tiếp theo (đổ đôi cũng không được đổ tiếp).', a: { t: 'skipSelf' } },
    { text: 'RỦ ĐI NHẬU! Mời 1 người đi bia hơi tăng ba. Bạn tỉnh như sáo, người kia say bí tỉ, mất lượt tiếp theo.', a: { t: 'skipOther' } },
    { text: 'GIỜ RAP! Rap cho cả bàn nghe một đoạn. Ai thấy hay cho bạn 30 củ, không hay cũng phải cho 20 củ.', a: { t: 'rap', good: 30, bad: 20 } },
    // Thêm lá cho tiền
    { text: 'Mảnh đất quê được giải toả đền bù. Nhận 150 củ.', a: { t: 'money', n: 150 } },
    { text: 'Bán quất Tết hết sạch từ 28 Tết. Lãi 100 củ.', a: { t: 'money', n: 100 } },
    { text: 'Chơi hụi tới lượt mình hốt. Nhận 80 củ.', a: { t: 'money', n: 80 } },
    { text: 'Dọn nhà tìm thấy phong bì lì xì năm ngoái quên bóc. Nhận 40 củ.', a: { t: 'money', n: 40 } },
    { text: 'Tân gia nhà mới, cả xóm kéo tới. Mỗi người mừng 25 củ.', a: { t: 'collectEach', n: 25 } },
  ];

  // Người chơi không chọn quân, chỉ chọn màu: trong game là hình nộm màu đó, tên treo trên đầu.
  const NAME_MAX = 11; // tên dài nhất cỡ "Minh Phương"
  // Màu người chơi: bộ riêng, tránh 8 màu khu phố ở trên (nâu, xanh nhạt, hồng, cam, đỏ, vàng, xanh lá, xanh đậm)
  // để viền chủ đất trên ô không lẫn với dải màu khu.
  // Tím, vàng chói, xanh ngọc, xanh chanh, xám bạc, cam chói
  const PLAYER_COLORS = ['#8e44ad', '#ffe500', '#00b8a9', '#a6d916', '#9aa5b1', '#ff5e00'];
  const PLAYER_COLOR_NAMES = ['Tím', 'Vàng chói', 'Xanh ngọc', 'Xanh chanh', 'Xám bạc', 'Cam chói'];
  // Hình dáng nhân vật trên bàn 3D (người chơi chọn, được trùng nhau; màu thì không trùng)
  const PLAYER_SHAPES = [
    { id: 'rabbit', name: 'Thỏ', icon: '🐰' },
    { id: 'poo', name: 'Cục ị', icon: '💩' },
    { id: 'corgi', name: 'Corgi', icon: '🐕' },
    { id: 'penguin', name: 'Cánh cụt', icon: '🐧' },
    { id: 'willy', name: 'Cậu nhỏ', icon: '🍆' },
    { id: 'turtle', name: 'Rùa', icon: '🐢' },
  ];

  // Tiền thuê hiện tại của ô có chủ (để hiện trên ô thay cho giá mua). Cùng cách tính với calcRent ở game.js:
  // đất trống ×2 khi chủ đủ khu, có nhà thì theo số nhà; ga 25 → 200 theo số ga của chủ;
  // điện / nước = xúc xắc ×4 (có cả 2 thì ×10); đang cắm sổ = 0. Trả về null nếu ô chưa có chủ.
  // Kết quả: { value } hoặc { dice } (hệ số nhân xúc xắc), kèm label ngắn để vẽ lên ô.
  function rentInfo(props, idx) {
    const sq = BOARD[idx];
    const st = props && props[idx];
    if (!st || !st.owner) return null;
    if (st.mortgaged) return { value: 0, label: 'Thuê 0' };
    const owned = (type) => BOARD.filter((s, i) => s.type === type && props[i] && props[i].owner === st.owner).length;
    if (sq.type === 'prop') {
      let value = sq.rent[st.houses] || sq.rent[0];
      if (!st.houses && BOARD.every((s, i) => s.group !== sq.group || (props[i] && props[i].owner === st.owner))) value *= 2;
      return { value, label: `Thuê ${value}` };
    }
    if (sq.type === 'rail') {
      const value = 25 * 2 ** (owned('rail') - 1);
      return { value, label: `Thuê ${value}` };
    }
    if (sq.type === 'util') {
      const dice = owned('util') === 2 ? 10 : 4;
      return { dice, label: `Thuê 🎲×${dice}` };
    }
    return null;
  }

  // Đổi chặng đi của server (moveTrail.stops) thành từng bước để vẽ quân đi:
  // walk = đi tới từng ô, back = lùi từng ô, jail = bay thẳng tới ô Đi tù.
  // Ô dừng giữa chừng (vd Vận may rồi thẻ bắt đi tiếp) có pause để người xem kịp thấy.
  // Ô Vận may / Cơ hội: dừng lâu hơn để lật thẻ cho cả bàn đọc (CARD_PAUSE), rồi quân mới làm theo thẻ.
  const TRAIL_PAUSE = 0.8; // giây
  // Thẻ ngắn (≤ 70 chữ) treo 3 giây cho đọc, thẻ dài treo 5 giây. Tổng thời gian quân đứng chờ ở ô thẻ =
  // thời gian đọc + 1,5 giây (hiện mặt sau, lật thẻ, tắt).
  const CARD_SHORT_CHARS = 70;
  const cardReadSec = (card) => (card && card.text && card.text.length <= CARD_SHORT_CHARS ? 3 : 5);
  const cardPause = (card) => cardReadSec(card) + 1.5;
  const CARD_PAUSE = cardPause(null); // lâu nhất (thẻ dài)
  function trailSteps(start, stops) {
    const steps = [];
    let cur = start;
    stops.forEach((s, k) => {
      if (s.mode === 'jail') steps.push({ to: s.to, fly: true });
      else {
        const back = s.mode === 'back';
        const n = back ? (cur - s.to + 40) % 40 : (s.to - cur + 40) % 40;
        for (let i = 1; i <= n; i++) steps.push({ to: (cur + (back ? -i : i) + 40) % 40 });
      }
      if (s.card && steps.length) {
        const last = steps[steps.length - 1];
        last.pause = cardPause(s.card);
        last.card = s.card;
      } else if (k < stops.length - 1 && steps.length) steps[steps.length - 1].pause = TRAIL_PAUSE;
      cur = s.to;
    });
    return steps;
  }

  // Luật chính thức: ngân hàng chỉ có 32 nhà và 12 khách sạn
  // Cắm sổ đỏ được 90% giá trị, chuộc lại mất 110% giá trị. Bán nhà lại cho ngân hàng được 80% giá xây.
  // Ô có nhà thì cắm cả đất lẫn nhà: giá trị = giá đất + giá xây số nhà đang có (khách sạn tính 5 nhà).
  const MORTGAGE_RATE = 0.9;
  const UNMORTGAGE_RATE = 1.1;
  const HOUSE_SELL_RATE = 0.8;
  const landAndHouses = (sq, houses = 0) => sq.price + (sq.group && houses ? houses * GROUPS[sq.group].houseCost : 0);
  const mortgageValue = (sq, houses = 0) => Math.floor(landAndHouses(sq, houses) * MORTGAGE_RATE);
  const unmortgageCost = (sq, houses = 0) => Math.ceil(landAndHouses(sq, houses) * UNMORTGAGE_RATE);
  const houseSellValue = (group) => Math.floor(GROUPS[group].houseCost * HOUSE_SELL_RATE);

  // Không còn giới hạn số nhà / khách sạn: 2 số này chỉ là mốc đếm ban đầu
  const BANK_HOUSES = 32;
  const BANK_HOTELS = 12;

  // Mua lại đất: trả tiền thuê xong được mua đứt ô phố của chủ (cả nhà trên đó). Không mua được khách sạn, ga, điện nước.
  // Giá = phần đất + phần nhà:
  // - Đất: giá đất × (1 + 20% × số lần ô này bị mua lại, tính cả lần này). Lần 1 +20%, lần 2 +40%, lần 3 +60%...
  // - Nhà: giá xây số nhà đang có × (1 + phần cộng theo số nhà): 1 nhà +40%, 2 nhà +70%, 3 nhà +100%, 4 nhà +150%.
  //   Phần nhà không tăng theo số lần bị mua lại.
  const BUYOUT_STEP = 0.2;
  const BUYOUT_HOUSE_MARKUP = [0, 0.4, 0.7, 1.0, 1.5];
  const buyoutLandRate = (times = 0) => 1 + BUYOUT_STEP * (times + 1);
  function buyoutPrice(idx, houses, times = 0) {
    const sq = BOARD[idx];
    if (!sq || sq.type !== 'prop' || houses >= 5) return null;
    const land = Math.round(sq.price * buyoutLandRate(times));
    const house = Math.round(houses * GROUPS[sq.group].houseCost * (1 + BUYOUT_HOUSE_MARKUP[houses]));
    return land + house;
  }

  // Tuỳ chọn phòng. Giá trị đầu tiên là mặc định (theo luật chính thức, riêng đấu giá mặc định tắt).
  const RULE_OPTIONS = {
    startMoney: {
      label: 'Tiền khởi nghiệp',
      values: [1500, 1000, 2000, 2500],
      names: ['1.500 củ (chuẩn)', '1.000 củ (khó)', '2.000 củ', '2.500 củ (dễ)'],
    },
    auction: {
      label: 'Đấu giá khi không ai mua',
      values: [false, true],
      names: ['Tắt', 'Bật (luật chuẩn)'],
      help: 'Người dừng ở đất trống mà không mua thì đất được đem ra đấu giá cho cả bàn.',
    },
    railWin: {
      label: 'Gom đủ 4 nhà ga thì thắng',
      values: [true, false],
      names: ['Bật (luật nhà)', 'Tắt (luật chuẩn)'],
      help: 'Ai sở hữu cả 4 nhà ga (kể cả ga đang cắm sổ) là thắng ngay, ván kết thúc.',
    },
    jackpot: {
      label: 'Hũ tiền thuế phạt',
      values: [false, true],
      names: ['Tắt (luật chuẩn)', 'Bật (luật nhà)'],
      help: 'Tiền thuế, tiền phạt dồn vào hũ. Ai dừng ở Xe ôm truyền thống thì ẵm cả hũ.',
    },
    doubleGo: {
      label: 'Dừng đúng Xuất phát nhận gấp đôi',
      values: [false, true],
      names: ['Tắt (luật chuẩn)', 'Bật (luật nhà): 400 củ'],
    },
    trade: {
      label: 'Cho trao đổi đất',
      values: [false, true],
      names: ['Tắt (ẩn nút Trao đổi)', 'Bật'],
      help: 'Bật thì có nút 🤝 Trao đổi để gạ kèo đổi đất và tiền với người khác.',
    },
    timeLimitMin: {
      label: 'Giới hạn thời gian ván',
      values: [0, 30, 45, 60, 90],
      names: ['Không giới hạn', '30 phút', '45 phút', '60 phút', '90 phút'],
      help: 'Hết giờ thì người có tổng tài sản lớn nhất thắng (tiền + đất + nhà).',
    },
    turnSeconds: {
      label: 'Thời gian mỗi lượt',
      values: [0, 60, 90, 120, 180],
      names: ['Không giới hạn', '60 giây', '90 giây', '2 phút', '3 phút'],
      help: 'Hết giờ thì máy tự đổ xúc xắc, tự bỏ qua mua đất hoặc tự kết thúc lượt.',
    },
  };

  return {
    BUYOUT_STEP, BUYOUT_HOUSE_MARKUP, buyoutLandRate, buyoutPrice, MORTGAGE_RATE, UNMORTGAGE_RATE, HOUSE_SELL_RATE, mortgageValue, unmortgageCost, houseSellValue,
    CURRENCY, START_MONEY, GO_SALARY, JAIL_FINE, JAIL_POS, GROUPS, BOARD, CHANCE, CHEST, NAME_MAX, PLAYER_COLORS, PLAYER_COLOR_NAMES, PLAYER_SHAPES,
    BANK_HOUSES, BANK_HOTELS, RULE_OPTIONS, trailSteps, rentInfo, CARD_PAUSE, cardReadSec, cardPause,
  };
});
