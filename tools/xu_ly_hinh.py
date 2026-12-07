"""Xử lý hình Gemini cho bàn cờ 3D.

Đọc hình gốc ở public/img/, ghi hình đã xử lý (nhỏ, nhẹ, WebP) ra public/assets/.
- Quân cờ (token_*) và biểu tượng (icon_*): tách nền hồng tím, xoá dấu ✦ của Gemini, cắt sát vật, 512×512.
- Ô góc (corner_*): xoá dấu ✦, 512×512.
- Giữa bàn (center): 1024×1024.
- Nền (bg): làm mờ nhẹ (CSS phủ thêm lớp tối cho bàn cờ nổi lên).
Tạo lại hình thì cứ chép đè vào public/img/ rồi chạy lại:  python tools/xu_ly_hinh.py
"""
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageMath, ImageStat

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'public' / 'img'
OUT = ROOT / 'public' / 'assets'
SPARKLE = (862, 862, 948, 948)  # vùng dấu ✦ của Gemini trên hình 1024×1024
KEY_LOW, KEY_HIGH = 35, 100  # khác màu nền dưới mức này là nền, trên mức này là vật
SIZE = 512


def scale_box(box, im):
    k = im.width / 1024
    return tuple(round(v * k) for v in box)


def border_color(im, inset=6):
    """Màu nền: trung bình các dải sát mép hình."""
    w, h = im.size
    strips = [im.crop((0, 0, w, inset)), im.crop((0, h - inset, w, h)),
              im.crop((0, 0, inset, h)), im.crop((w - inset, 0, w, h))]
    sums = [0, 0, 0]
    n = 0
    for s in strips:
        st = ImageStat.Stat(s.convert('RGB'))
        cnt = s.width * s.height
        for c in range(3):
            sums[c] += st.mean[c] * cnt
        n += cnt
    return tuple(round(v / n) for v in sums)


def erase_sparkle(im, color):
    box = scale_box(SPARKLE, im)
    im.paste(color, box)


def erase_sparkle_soft(im):
    """Ô góc nền kem: lấp vùng ✦ bằng màu xung quanh rồi làm mềm mép."""
    x0, y0, x1, y1 = scale_box(SPARKLE, im)
    ring = [im.crop((x0 - 12, y0 - 12, x1 + 12, y0)), im.crop((x0 - 12, y1, x1 + 12, y1 + 12)),
            im.crop((x0 - 12, y0, x0, y1)), im.crop((x1, y0, x1 + 12, y1))]
    means = [ImageStat.Stat(r).mean for r in ring]
    color = tuple(round(sum(m[c] for m in means) / len(means)) for c in range(3))
    im.paste(color, (x0, y0, x1, y1))
    pad = 16
    region = (x0 - pad, y0 - pad, x1 + pad, y1 + pad)
    im.paste(im.crop(region).filter(ImageFilter.GaussianBlur(6)), region[:2])


def key_out(im, bg):
    """Tách nền một màu: độ trong suốt theo độ khác màu nền, rồi trừ phần màu nền lẫn ở mép."""
    rgb = im.convert('RGB')
    diff = ImageChops.difference(rgb, Image.new('RGB', rgb.size, bg))
    dr, dg, db = diff.split()
    d = ImageChops.lighter(ImageChops.lighter(dr, dg), db)
    span = KEY_HIGH - KEY_LOW
    alpha = d.point(lambda v: 0 if v <= KEY_LOW else 255 if v >= KEY_HIGH else round((v - KEY_LOW) * 255 / span))
    chans = []
    for ch, b in zip(rgb.split(), bg):
        out = ImageMath.lambda_eval(
            lambda a, b=b: (a['c'] - (255 - a['al']) * (b / 255.0)) * 255.0 / a['max'](a['al'], 40),
            c=ch.convert('F'), al=alpha.convert('F'),
        )
        chans.append(out.convert('L'))
    res = Image.merge('RGBA', (*chans, alpha))
    return res


def cut_flood(im, thresh=70):
    """Tách nền kem của hình ô góc (không có nền hồng tím): loang từ mép hình vào, chỗ nào loang tới là nền.
    Phần vật có màu gần giống nền nhưng nằm bên trong (vd cờ trắng) không bị loang tới nên vẫn giữ.
    Bóng đổ nhạt trên nền (cùng màu nền nhưng tối hơn) đổi thành bóng mờ trong suốt."""
    rgb = im.convert('RGB')
    bg = border_color(rgb)
    mark = (255, 0, 255)
    marked = rgb.copy()
    w, h = rgb.size
    seeds = [(x, y) for x in range(0, w, 32) for y in (0, h - 1)] + [(x, y) for y in range(0, h, 32) for x in (0, w - 1)]
    for s in seeds:
        if marked.getpixel(s) != mark:
            ImageDraw.floodfill(marked, s, mark, thresh=thresh)
    # Mảng nền bị vật bao kín (trong khung cổng, trong vòng dây): rất sát màu nền và đủ rộng thì cũng là nền
    near = ImageChops.difference(rgb, Image.new('RGB', rgb.size, bg)).convert('L').point(lambda v: 255 if v < 12 else 0)
    near = ImageChops.multiply(near, ImageChops.difference(marked, Image.new('RGB', rgb.size, mark)).convert('L').point(lambda v: 255 if v else 0))
    for y in range(0, h, 16):
        for x in range(0, w, 16):
            if near.getpixel((x, y)) == 255:
                ImageDraw.floodfill(near, (x, y), 128)
                big = near.histogram()[128] > 20000  # chỉ mảng thật rộng (trong khung cổng); mảng nhỏ có thể là phần trắng của vật
                ImageDraw.floodfill(near, (x, y), 100 if big else 50)
    enclosed = near.point(lambda v: 255 if v == 100 else 0)
    out_px = []
    for (r, g, b), m, e in zip(rgb.getdata(), marked.getdata(), enclosed.getdata()):
        if m == mark or e:
            out_px.append((0, 0, 0, 0))
            continue
        k = (r / max(bg[0], 1), g / max(bg[1], 1), b / max(bg[2], 1))
        km = sum(k) / 3
        if max(k) - min(k) < 0.04 and 0.7 < km < 0.995:
            out_px.append((40, 28, 16, min(255, round((1 - km) * 255 * 2.2))))  # bóng đổ
        else:
            out_px.append((r, g, b, 255))
    res = Image.new('RGBA', rgb.size)
    res.putdata(out_px)
    a = res.getchannel('A').filter(ImageFilter.GaussianBlur(0.7))  # mềm mép cho khỏi răng cưa
    res.putalpha(a)
    return res


def despill(im, strength=0.6):
    """Giảm ánh hồng tím phản chiếu trên vật (kim loại bóng)."""
    r, g, b, a = im.split()
    m = ImageChops.subtract(ImageChops.darker(r, b), g)  # min(r,b) - g, >= 0
    m = m.point(lambda v: round(v * strength))
    return Image.merge('RGBA', (ImageChops.subtract(r, m), g, ImageChops.subtract(b, m), a))


def fit_square(im, bottom):
    """Cắt sát vật, đặt vào khung vuông. bottom=True: vật đứng sát đáy (quân cờ)."""
    bbox = im.getchannel('A').point(lambda v: 255 if v > 24 else 0).getbbox()
    obj = im.crop(bbox)
    side = round(max(obj.size) * 1.06)
    sq = Image.new('RGBA', (side, side), (0, 0, 0, 0))
    x = (side - obj.width) // 2
    y = side - obj.height - round(side * 0.01) if bottom else (side - obj.height) // 2
    sq.paste(obj, (x, y))
    return sq.resize((SIZE, SIZE), Image.LANCZOS)


def save(im, name, **kw):
    path = OUT / name
    im.save(path, 'WEBP', method=6, **kw)
    return path


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    done = []
    for src in sorted(SRC.glob('*.png')) + sorted(SRC.glob('*.jpg')):
        stem = src.stem
        im = Image.open(src).convert('RGB')
        if stem.startswith(('token_', 'icon_', 'standee_')):
            # standee_*.png (nếu có): hình dựng đứng ô góc tạo riêng trên nền hồng tím, tách sạch hơn tách từ corner_*
            bg = border_color(im)
            erase_sparkle(im, bg)
            cut = despill(key_out(im, bg), 1.0 if stem == 'icon_water' else 0.85)
            out = save(fit_square(cut, bottom=not stem.startswith('icon_')), f'{stem}.webp', quality=88, alpha_quality=90)
        elif stem.startswith('corner_'):
            erase_sparkle_soft(im)
            out = save(im.resize((SIZE, SIZE), Image.LANCZOS), f'{stem}.webp', quality=86)
            # Hình dựng đứng trên ô góc (bàn 3D): tách nền kem, đặt chân hình sát đáy.
            # Có sẵn public/img/standee_<tên>.png (nền hồng tím) thì dùng hình đó thay.
            name = stem[len('corner_'):]
            if not (SRC / f'standee_{name}.png').exists():
                standee = fit_square(cut_flood(im), bottom=True)
                extra = save(standee, f'standee_{name}.webp', quality=88, alpha_quality=90)
                done.append((src.name, extra.name, 0, extra.stat().st_size))
        elif stem == 'center':
            # Hình giữa bàn không có dấu ✦ (góc dưới là nhà cửa), xoá vào sẽ thành vệt mờ
            out = save(im.resize((1024, 1024), Image.LANCZOS), 'center.webp', quality=85)
        elif stem == 'bg':
            im = im.filter(ImageFilter.GaussianBlur(1.5))  # mờ nhẹ thôi, kẻo cả khung trông như sương
            out = save(im, 'bg.webp', quality=82)
        else:
            continue
        done.append((src.name, out.name, src.stat().st_size, out.stat().st_size))
    total_in = sum(d[2] for d in done)
    total_out = sum(d[3] for d in done)
    for a, b, s1, s2 in done:
        print(f'{a:22} -> {b:22} {s1 // 1024:5} KB -> {s2 // 1024:4} KB')
    print(f'Tổng: {total_in // 1024} KB -> {total_out // 1024} KB ({len(done)} hình)')


if __name__ == '__main__':
    main()
