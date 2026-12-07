# Prompt tạo hình cho Cờ Tỷ Phú Hà Nội 3D (dùng với Gemini)

Cách dùng:
1. Dán từng prompt (tiếng Anh, Gemini hiểu tốt hơn) vào Gemini. Mỗi hình một lần tạo.
2. Lưu hình vào thư mục `D:\CoTyPhu\public\img\` **đúng tên file** ghi ở mỗi mục.
3. Báo Claude để gắn hình vào bàn cờ 3D (thay cho emoji / hình vẽ tạm hiện tại).

Lưu ý chung:
- Hình **không có chữ**: chữ (tên phố, giá tiền) do game tự vẽ cho rõ và đúng dấu tiếng Việt.
- Quân cờ và biểu tượng: nền **một màu hồng tím phẳng #FF00FF** để Claude tách nền. Gemini không ra đúng màu đó cũng được, miễn là nền một màu phẳng, không có bóng đổ trên nền.
- Ra hình nào không ưng thì bấm tạo lại. Giữ cùng một kiểu dáng cho cả bộ (dán phần STYLE ở dưới vào mọi prompt).

## Tình trạng (kiểm 06/12/2026)

Đã có 16/21 hình: 8 quân, `center.png`, 4 ô góc, `icon_chance.png`, `icon_chest.png`, `icon_rail.png`.

**Còn thiếu 5 hình** — prompt đầy đủ, dán thẳng vào Gemini:

`icon_electric.png`
```
A cute chubby wooden electric pole with a small crossbar, a few tangled power cables looping around it and a glowing yellow lightning bolt beside it, game icon. Single object, isolated and centered, three-quarter view from slightly above, the object fills about 70% of the frame, on a solid flat magenta background (#FF00FF), no shadow on the background, square 1:1. Cute stylized 3D render, soft clay / vinyl toy look, rounded shapes, warm soft studio lighting, vibrant but slightly pastel colors, no text, no letters, no numbers, no watermark.
```

`icon_water.png`
```
A cute shiny chrome water tap with a big glossy blue water drop falling from it, game icon. Single object, isolated and centered, three-quarter view from slightly above, the object fills about 70% of the frame, on a solid flat magenta background (#FF00FF), no shadow on the background, square 1:1. Cute stylized 3D render, soft clay / vinyl toy look, rounded shapes, warm soft studio lighting, vibrant but slightly pastel colors, no text, no letters, no numbers, no watermark.
```

`icon_camera.png`
```
A cute chubby white traffic surveillance camera mounted on a short grey pole, with a small bright flash light, slightly grumpy cartoon look, game icon. Single object, isolated and centered, three-quarter view from slightly above, the object fills about 70% of the frame, on a solid flat magenta background (#FF00FF), no shadow on the background, square 1:1. Cute stylized 3D render, soft clay / vinyl toy look, rounded shapes, warm soft studio lighting, vibrant but slightly pastel colors, no text, no letters, no numbers, no watermark.
```

`icon_parking.png`
```
Three tiny cute scooters in different colors parked tightly side by side, with a small paper parking ticket stub resting in front of them, game icon. Single group of objects, isolated and centered, three-quarter view from slightly above, filling about 70% of the frame, on a solid flat magenta background (#FF00FF), no shadow on the background, square 1:1. Cute stylized 3D render, soft clay / vinyl toy look, rounded shapes, warm soft studio lighting, vibrant but slightly pastel colors, no text, no letters, no numbers, no watermark.
```

`bg.jpg` (ảnh ngang)
```
A cute miniature diorama of a Hanoi old quarter street at golden hour, seen from a low angle: narrow tube houses with yellow walls and green wooden shutters, red-brown tiled roofs, hanging red lanterns, parked scooters, small trees and flower pots. Strong depth of field with heavy background blur (bokeh), low contrast, warm cream, peach and orange tones, the center of the image is soft and empty, calm and cozy mood. Cute stylized 3D render, soft clay / vinyl toy look, rounded shapes, warm soft lighting, no people, no text, no letters, no signs with writing, no watermark. Wide landscape 16:9.
```

---

**STYLE dùng chung** (đã chèn sẵn trong từng prompt):
`cute stylized 3D render, soft clay / vinyl toy look, rounded shapes, warm soft studio lighting, vibrant but slightly pastel colors, clean and simple, no text, no letters, no numbers, no watermark`

---

## 1. Quân cờ (ưu tiên làm trước) — 8 hình vuông 1:1, ~1024×1024

Phần đuôi chung cho cả 8 quân:
`Single object, isolated and centered, three-quarter view from slightly above, the object fills about 70% of the frame, on a solid flat magenta background (#FF00FF), no shadow on the background, square 1:1. Cute stylized 3D render, soft clay / vinyl toy look, rounded shapes, warm soft studio lighting, vibrant but slightly pastel colors, no text, no letters, no watermark.`

| File | Quân | Prompt (dán + phần đuôi chung) |
|---|---|---|
| `token_scooter.png` | 🛵 | A cute chubby red Vietnamese step-through motorbike scooter with a small basket, game board piece. |
| `token_pho.png` | 🍜 | A cute bowl of Vietnamese pho noodle soup with sliced beef, herbs and a pair of chopsticks resting on the bowl, game board piece. |
| `token_turtle.png` | 🐢 | A cute friendly old turtle with a wise smile and a tiny golden sword on its shell, inspired by the Hoan Kiem Lake legend, game board piece. |
| `token_milktea.png` | 🧋 | A cute cup of bubble milk tea with tapioca pearls and a thick straw, game board piece. |
| `token_banhmi.png` | 🥖 | A cute Vietnamese banh mi baguette sandwich filled with pork, cucumber, cilantro and chili, game board piece. |
| `token_rooster.png` | 🐓 | A cute proud Vietnamese rooster with colorful red, orange and dark green feathers, game board piece. |
| `token_bicycle.png` | 🚲 | A cute vintage bicycle with a front basket full of pink and white flowers, like Hanoi street flower sellers, game board piece. |
| `token_dragon.png` | 🐉 | A cute small golden-green Vietnamese dragon in traditional Ly dynasty style, long serpentine body curled up, friendly face, game board piece. |

## 2. Giữa bàn cờ — `center.png`, vuông 1:1, ~2048×2048

```
Top-down bird's-eye view (camera straight overhead) of a cute miniature diorama of Hoan Kiem Lake in Hanoi: calm blue-green water, the red The Huc wooden bridge leading to a small island temple, the small Turtle Tower on its own islet, green trees around the shore, and tiny old-quarter tube houses with red-brown tiled roofs along the edges. The middle area of the image is calm open water with very little detail. Soft, airy colors, gentle lighting, no people. Cute stylized 3D render, soft clay / vinyl toy look, rounded shapes, warm soft studio lighting, vibrant but slightly pastel colors, no text, no letters, no watermark. Square 1:1.
```

## 3. Bốn ô góc — vuông 1:1, ~1024×1024, nhìn từ trên xuống hơi nghiêng

Phần đuôi chung: `Seen from above at a slight angle, centered, on a soft cream background (#FFF6E4). Cute stylized 3D render, soft clay / vinyl toy look, rounded shapes, warm soft studio lighting, vibrant but slightly pastel colors, no text, no letters, no numbers, no watermark. Square 1:1.`

| File | Ô | Prompt (dán + phần đuôi chung) |
|---|---|---|
| `corner_go.png` | Xuất phát | A start line with a small checkered flag, a stack of gold coins and a red envelope of lucky money. |
| `corner_jail.png` | Uống nước chè | A small low sidewalk table with a teapot, glasses of hot green tea, two tiny plastic stools, and a traffic police cap and whistle resting on the table, humorous and friendly mood. |
| `corner_free.png` | Trà đá vỉa hè | A Hanoi sidewalk iced tea stall: tiny red and blue plastic stools, glasses of iced tea, a big kettle and a small plate of sunflower seeds. |
| `corner_gotojail.png` | Đi ngược chiều | A traffic police whistle on a lanyard next to a red round "no entry" road sign with a white horizontal bar, playful mood. |

## 4. Biểu tượng ô đặc biệt — vuông 1:1, ~1024×1024 (làm sau cũng được)

Dùng phần đuôi chung của **mục 1** (nền #FF00FF).

| File | Ô | Prompt |
|---|---|---|
| `icon_chance.png` | Vận may | A shiny four-leaf clover with a small gold coin, game icon. |
| `icon_chest.png` | Cơ hội | A glowing red Vietnamese silk lantern with golden tassels, game icon. |
| `icon_rail.png` | Các ga tàu | A cute small old-style Vietnamese passenger train locomotive, game icon. |
| `icon_electric.png` | Điện lực | A cute electric pole with tangled power cables and a lightning bolt, game icon. |
| `icon_water.png` | Nước sạch | A cute water tap with a big water drop, game icon. |
| `icon_camera.png` | Phạt nguội | A cute traffic surveillance camera on a pole with a small flash, game icon. |
| `icon_parking.png` | Phí gửi xe | A cute row of three tiny scooters parked with a paper parking ticket, game icon. |

## 5. Nền phía sau bàn cờ — `bg.jpg`, ngang 16:9, ~1920×1080

```
Soft-focus Hanoi old quarter street at golden hour: tube houses with yellow walls and green shutters, hanging red lanterns, parked scooters, trees. Strong background blur (bokeh), low contrast, warm cream and orange tones, nothing important in the center of the image, calm and cozy. Cute stylized 3D render look, no text, no letters, no watermark. Wide 16:9.
```
