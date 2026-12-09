# 🎲 Cờ Tỷ Phú Hà Nội

Cờ tỷ phú phố phường Hà Nội, chơi online 2–6 người, không cần đăng nhập. Tạo phòng xong gửi link cho nhau là chơi được.

## Chạy trên máy

Cần Node.js 18 trở lên (tải ở https://nodejs.org).

```bash
npm install
npm start
```

Mở http://localhost:3000 và bấm **Tạo phòng mới**. Để thử một mình, mở link phòng ở vài tab hoặc cửa sổ ẩn danh khác nhau (mỗi tab là một người chơi).

**Chơi với máy:** ở phòng chờ, chủ phòng bấm **🤖 Thêm bot** (bấm ✕ cạnh bot để bỏ). Bot dùng đúng các nút như người thật: đổ xúc xắc, mua đất, đấu giá, xây nhà, cắm sổ khi nợ, trả lời kèo trao đổi (chỉ chốt kèo có lời, không bán ô cuối khu cho người khác gom đủ). Bot chỉ chơi khi còn ít nhất một người thật đang mở phòng. Bộ não của bot nằm trong `bot.js`.

Chơi cùng bạn bè trong cùng mạng Wi-Fi: gửi link dạng `http://<IP-máy-bạn>:3000/room/XXXXXX`.

Thử nhanh từng tính năng (thẻ phá đất, thông báo tiền...): mở http://localhost:3000/demo-test.html, chọn kịch bản.

Kiểm tra luật chơi tự động (bot chơi 300 ván):

```bash
npm test
```

## Chép sang máy khác (không cần cài gì)

**Cách nhanh nhất:** vào mục **Releases** của repo này, tải file `CoTyPhu-Windows.zip` (đã có sẵn `node_modules` và `runtime`),
giải nén ra máy Windows 10/11 64-bit rồi bấm đúp `choi-game.bat`.

Hoặc chép **nguyên cả thư mục game** (kể cả `node_modules` và `runtime`) sang máy khác rồi bấm đúp `choi-game.bat`.
Repo không chứa `runtime\node.exe` và `runtime\cloudflared.exe` (quá nặng cho git); tải bản zip ở Releases để có đủ.

- Máy chưa cài Node.js: tự dùng `runtime\node.exe` (bản chạy liền, không cần cài, không cần quyền admin).
- Máy chưa cài cloudflared: tự dùng `runtime\cloudflared.exe` để mở link cho bạn bè ở xa.
- Máy đã cài sẵn thì dùng bản đã cài. Xem phiên bản và nguồn trong `runtime\README.txt`.
- Lần đầu chạy, Windows có thể hỏi cho Node.js qua tường lửa: bấm Cho phép để bạn bè cùng Wi-Fi vào được.

## Bật nhanh (khuyên dùng)

Chạy `./choi-game.sh` (hoặc bấm đúp `Co-Ty-Phu-Ha-Noi.desktop`). Script tự cài thư viện, bật server, mở đường hầm Cloudflare và in ra **link cho bạn bè ở xa** dạng `https://....trycloudflare.com`.

- Cần cài `cloudflared` một lần. Chưa cài thì game vẫn chạy, chỉ chơi được trong mạng nội bộ.
- Chỉ chơi trong mạng nhà, không mở đường hầm: `./choi-game.sh --lan`
- Link công khai đổi mỗi lần bật lại. Máy phải bật suốt lúc chơi.
- Nhật ký server và đường hầm nằm ở `/tmp/cotyphu-<tên-user>/`.

## Đưa lên mạng cố định (miễn phí)

Game cần một server Node chạy liên tục (không dùng được hosting tĩnh như GitHub Pages). Repo đã có sẵn `render.yaml`
cho **Render.com**:

1. Đăng ký Render bằng tài khoản GitHub.
2. Mở https://dashboard.render.com/blueprint/new?repo=https://github.com/vuphilong4595/co-ty-phu-ha-noi
   rồi bấm **Apply** (hoặc New → Blueprint → chọn repo này).
3. Đợi vài phút là có link dạng `https://co-ty-phu-ha-noi.onrender.com`, gửi cho bạn bè.
4. Mỗi lần đẩy code mới lên GitHub, Render tự cập nhật game.

Railway và Fly.io làm tương tự. Lưu ý gói miễn phí của Render sẽ "ngủ" khi không ai truy cập, lần mở đầu tiên mất khoảng 30–60 giây.

## Luật chơi chính

- Mỗi người bắt đầu với 1.500 củ, đi qua Xuất phát nhận 200 củ.
- Dừng ở đất chưa có chủ thì được mua. Không mua thì đất vẫn để trống (bật tuỳ chọn đấu giá thì đất được **đấu giá** cho cả bàn, kể cả người vừa từ chối).
- Dừng ở đất người khác thì trả tiền thuê.
- **Mua lại đất:** dừng ở ô phố của người khác, trả tiền thuê xong được mua đứt ô đó (cả nhà trên đất), tiền trả thẳng
  cho chủ. Giá = giá đất cộng thêm 20% cho mỗi lần ô đó bị mua lại (lần 1 +20%, lần 2 +40%, lần 3 +60%...) + giá xây
  nhà cộng thêm theo số nhà (1 nhà +40%, 2 nhà +70%, 3 nhà +100%, 4 nhà +150%; phần nhà không tăng theo số lần bị
  mua lại). Ô về ngân hàng thì đếm lại từ đầu.
  Ô đang mất điện không phải trả thuê nhưng vẫn mua lại được. Không mua lại được khách sạn, ga, điện nước.
- **Đất đang cắm sổ:** dừng vào thì không trả thuê, nhưng được mua luôn với giá chuộc sổ (110% giá đất + nhà), tiền trả
  ngân hàng, đất hết cắm sổ và về tay người mua.
- Gom đủ một khu màu thì tiền thuê đất trống gấp đôi và được xây nhà. Chỉ xây ở ô mình vừa dừng chân trong lượt:
  lần đầu đứng vào ô trống chỉ được mua; lần sau đứng vào thì xây thoải mái tới 4 nhà; khách sạn phải đợi lần đứng vào
  sau nữa. Riêng ô cuối cùng của khu màu: mua xong (mua đất trống, mua lại hay chuộc ra mua) là gom đủ khu thì
  xây luôn được (tới 4 nhà) trong lượt đó.
  Không cần xây đều các ô trong khu.
- Không giới hạn số nhà và khách sạn: đủ tiền là xây được.
- Cắm sổ được 90% giá trị, chuộc lại mất 110% giá trị. Ô có nhà thì cắm cả đất lẫn nhà (giá trị = giá đất + giá xây
  số nhà đang có), không phải bán nhà trước. Bán nhà lại cho ngân hàng được 80% giá xây, không cần bán đều.
  Nhận đất đang cắm sổ qua trao đổi phải nộp ngay 10% số tiền đã vay.
- Bộ thẻ Vận may và Cơ hội: 16 lá như bản chuẩn, thêm nhiều lá cho tiền và 1 lá tấn công (🌪️ Thiên tai / 🕴️ Có người chống
  lưng). Người bốc chọn 1 ô đất của người khác để phá 1 bậc nhà; đất trống hoặc 1 nhà thì bị san phẳng và chủ mất
  luôn đất. Không phá được khách sạn, ga, điện nước, ô đang cắm sổ.
- Bộ Cơ hội còn có thẻ **🔌 Cắt điện**: chọn 1 ô bất kỳ của đối thủ (kể cả khách sạn, ga, điện nước). Ô đó tối lại,
  ghi "Mất điện", không thu được tiền thuê cho tới khi chủ đất bấm đổ xúc xắc đủ 5 lần (mọi lần đổ đều tính, kể cả đổ
  đôi và đổ trong tù). Ô đổi chủ thì có điện lại luôn.
- Bộ Cơ hội có thẻ **🎤 Giờ rap**: người bốc rap cho cả bàn nghe, mỗi người còn lại bấm chấm: hay thì cho 30 củ,
  chưa hay cho 20 củ. Sau 30 giây ai chưa chấm tính là chưa hay.
- Bộ Cơ hội có thẻ **💤 Ngủ quên** (bạn mất lượt tiếp theo, đang đổ đôi cũng không được đổ tiếp) và **🍻 Rủ đi nhậu** (chọn 1 người khác, người đó mất lượt
  tiếp theo).
- Dừng ở ô góc **🛵 Xe ôm truyền thống**: trả 150 củ tiền xe thì được chọn 1 ô để tới như thẻ Xích lô du lịch, nhưng qua
  Xuất phát không nhận lương (bật hũ tiền thì tiền xe vào hũ).
  Không đủ tiền hoặc không muốn đi thì thôi.
- Bộ Vận may có thẻ **🛺 Xích lô du lịch**: bấm 1 ô trên bàn để tới, trừ nhà ga và ô Bị đi tù (đi theo chiều bàn cờ, qua Xuất phát vẫn
  nhận lương), rồi làm theo ô đó như thường.
- Ga tàu: càng nhiều ga tiền vé càng cao. Điện lực và Nước sạch: tiền thuê = xúc xắc × 4 (có cả hai thì × 10).
- Đổ đôi được đổ tiếp, đổ đôi 3 lần liền thì phải "Đi tù".
- Đang ở tù: đổ cầu đôi, nộp phạt 50 củ hoặc dùng thẻ "người quen". Đổ 3 lượt không ra đôi thì lượt thứ 4
  được thả tự do, không mất tiền, đổ như lượt thường (luật chuẩn: lượt thứ 3 bắt buộc nộp phạt).
- Nợ tiền thì phải bán nhà hoặc cắm sổ đỏ. Không đủ thì phá sản: nhà đất bị bán hết cho ngân hàng (nhà 80% giá xây,
  đất chưa cắm sổ 90% giá đất), đất trả về ngân hàng; nợ người chơi thì tiền bán được trả cho người đó, tối đa bằng số còn nợ (nợ 500 mà
  bán được 400 thì chỉ trả 400).
- Người cuối cùng còn trụ lại là Tỷ Phú Hà Nội. Luật nhà (mặc định bật): ai gom đủ 4 nhà ga là thắng ngay.
- Đứng vào ô phố của mình mà được xây thì bảng gợi ý hiện ngay các mức 1–4 nhà (hoặc khách sạn), kèm chi phí và tiền thuê
  tăng thêm; bấm một nút là xây một lèo lên mức đó.
- Bấm vào bất kỳ ô đất nào để xem chi tiết, xây nhà, cắm sổ hoặc chuộc sổ.
- Nút 🤝 Trao đổi để gạ kèo đổi đất và tiền với người khác (mặc định ẩn, chủ phòng bật trong phòng chờ).
- Ai mất kết nối quá 30 giây thì bot tự chơi thay (tên có 📴🤖 máy chơi hộ); người đó mở lại link phòng trên cùng trình duyệt
  là lấy lại quyền điều khiển ngay. Chưa tới 30 giây thì người khác có thể bấm "Bỏ qua lượt".
- Nút 📖 Luật chơi trong game hiển thị đầy đủ luật của ván đang chơi.

### Tuỳ chọn cho chủ phòng (chỉnh trong phòng chờ)

| Tuỳ chọn | Mặc định | Ghi chú |
|---|---|---|
| Tiền khởi nghiệp | 1.500 củ | 1.000 / 2.000 / 2.500 |
| Đấu giá khi không ai mua | Tắt | Bật lên là luật chuẩn: đất không ai mua được đem ra đấu giá |
| Cho trao đổi đất | Tắt | Bật lên thì có nút 🤝 Trao đổi để gạ kèo đổi đất và tiền |
| Gom đủ 4 nhà ga thì thắng | Bật | Luật nhà: sở hữu cả 4 ga (kể cả ga đang cắm sổ) là thắng ngay |
| Hũ tiền thuế phạt | Tắt | Luật nhà phổ biến nhất: thuế, phạt dồn vào hũ, dừng ở Xe ôm truyền thống thì ẵm |
| Dừng đúng Xuất phát nhận gấp đôi | Tắt | Luật nhà: 400 củ |
| Giới hạn thời gian ván | Không | 30–90 phút, hết giờ người giàu nhất thắng (tiền + đất + nhà) |
| Thời gian mỗi lượt | Không | 60 giây – 3 phút, hết giờ máy tự chơi hộ |

### Khác với luật chuẩn

- Khi phá sản, đất luôn trả về ngân hàng để người khác mua hoặc đấu giá khi dừng vào; chủ nợ chỉ nhận tiền bán tài sản
  (luật chuẩn: nợ người chơi thì chủ nợ nhận luôn đất, nợ ngân hàng thì đấu giá ngay).
- Không giới hạn số nhà và khách sạn (luật chuẩn: ngân hàng chỉ có 32 nhà và 12 khách sạn).

## Cấu trúc

| File | Nội dung |
|---|---|
| `server.js` | Server Express + Socket.IO, quản lý phòng và kết nối |
| `game.js` | Toàn bộ luật chơi (server quyết định mọi thứ, chống gian lận) |
| `bot.js` | Bot tự chơi (chế độ chơi với máy) |
| `public/game-data.js` | Bàn cờ, thẻ Vận may và Cơ hội. Muốn đổi tên phố hay câu đùa thì sửa ở đây |
| `public/client.js` | Giao diện trong trình duyệt |
| `public/img/` → `public/assets/` | Hình gốc tạo bằng Gemini (`PROMPT_HINH.md`) → hình đã tách nền, nén WebP. Đổi hình thì chép đè vào `public/img/` rồi chạy `python tools/xu_ly_hinh.py` |
| `public/board3d.js` | Bàn cờ 3D (three.js): ô nổi, nhà, nhân vật người chơi (thỏ, corgi, cánh cụt, rùa…, màu riêng, tên trên đầu), mô hình 4 góc, xúc xắc lăn. Nút 🗺️/🧊 trên bảng bên phải để đổi 2D ↔ 3D |
| `public/style.css` | Giao diện |
| `demo.js`, `public/demo-test.html` | Phòng demo dựng sẵn tình huống để thử tính năng |
| `test/smoke.js` | Bot tự chơi để kiểm tra luật |

Phòng chơi lưu trong bộ nhớ server, khởi động lại server thì mất các ván đang chơi.
