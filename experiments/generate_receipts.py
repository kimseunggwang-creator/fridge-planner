"""비교 실험용 합성 영수증 생성기

- 가상의 매장·상품으로 영수증 이미지를 그리고, 휴대폰으로 찍은 사진처럼 기울기·흐림·잡음을 넣는다.
- 정답(가격, 역할, 매장명, 노출되면 안 되는 개인정보 문자열)을 truth/*.json으로 함께 저장한다.
- 실제 영수증과 달리 정답이 정확하고, 개인정보가 없어 저장소에 공개해도 안전하다.

실행: python3 experiments/generate_receipts.py   (Pillow, Noto Sans CJK 폰트 필요)
"""

import json
import math
import random
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parent
OUT_IMG = ROOT / "receipts"
OUT_TRUTH = ROOT / "truth"
PUBLIC = ROOT.parent / "public"

FONT_MONO = "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc"
FONT_BOLD = "/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc"


def font(size, bold=False, mono=True):
    # TTC 안의 6번 = Noto Sans Mono CJK KR, 1번 = Noto Sans CJK KR
    return ImageFont.truetype(FONT_BOLD if bold else FONT_MONO, size, index=6 if mono else 1)


def won(n):
    return f"{n:,}"


def render(receipt):
    W = 620
    pad = 28
    lh = 30
    f = font(21)
    fb = font(26, bold=True)
    fs = font(17)

    lines = []  # (kind, payload)
    lines.append(("center_bold", receipt["store_line"]))
    lines.append(("center", receipt["sub_line"]))
    lines.append(("center_small", "※ 샘플 영수증 · 실제 매장이 아닙니다"))
    lines.append(("sp", None))
    lines.append(("lr", (f"[구매] {receipt['date']} {receipt['time']}", f"POS:{receipt['pos']}")))
    lines.append(("rule", None))
    if receipt["layout"] == "table":
        lines.append(("header", None))
        lines.append(("rule", None))
    for i, it in enumerate(receipt["items"], 1):
        lines.append(("item", (i, it)))
        if it.get("discount"):
            lines.append(("discount", it))
    lines.append(("rule", None))

    taxfree = sum(it["price"] for it in receipt["items"] if it.get("taxfree"))
    taxable = sum(it["price"] for it in receipt["items"] if not it.get("taxfree"))
    supply = round(taxable / 1.1)
    vat = taxable - supply
    total = taxfree + taxable
    if receipt["layout"] == "table":
        lines.append(("sum", ("(*)면 세 물 품", won(taxfree))))
        lines.append(("sum", ("과 세 물 품", won(supply))))
        lines.append(("sum", ("부   가   세", won(vat))))
    lines.append(("sum", ("합       계", won(total))))
    lines.append(("lr_bold", ("결제대상금액", won(total))))
    lines.append(("rule", None))
    for extra in receipt["footer"]:
        lines.append(("left", extra))

    H = pad * 2 + lh * (len(lines) + 2)
    img = Image.new("RGB", (W, H), (251, 250, 246))
    d = ImageDraw.Draw(img)
    y = pad
    ink = (35, 35, 38)

    def right(text, x, yy, ft=f):
        d.text((x - d.textlength(text, font=ft), yy), text, font=ft, fill=ink)

    for kind, p in lines:
        if kind == "center_bold":
            d.text(((W - d.textlength(p, font=fb)) / 2, y - 4), p, font=fb, fill=ink)
            y += lh + 6
            continue
        if kind == "center":
            d.text(((W - d.textlength(p, font=f)) / 2, y), p, font=f, fill=ink)
        elif kind == "center_small":
            d.text(((W - d.textlength(p, font=fs)) / 2, y + 3), p, font=fs, fill=(90, 90, 90))
        elif kind == "lr":
            d.text((pad, y), p[0], font=f, fill=ink)
            right(p[1], W - pad, y)
        elif kind == "lr_bold":
            d.text((pad, y), p[0], font=font(22, bold=True), fill=ink)
            right(p[1], W - pad, y, font(22, bold=True))
        elif kind == "rule":
            for x in range(pad, W - pad, 12):
                d.line([(x, y + lh / 2), (x + 6, y + lh / 2)], fill=(120, 120, 120), width=2)
        elif kind == "header":
            d.text((pad + 40, y), "상 품 명", font=f, fill=ink)
            right("단가", W - pad - 190, y)
            right("수량", W - pad - 110, y)
            right("금액", W - pad, y)
        elif kind == "item":
            i, it = p
            mark = "*" if it.get("taxfree") else " "
            name = it["raw"]
            if receipt["layout"] == "table":
                d.text((pad, y), f"{i:02d}{mark}", font=f, fill=ink)
                d.text((pad + 48, y), name, font=f, fill=ink)
                right(won(it["unit_price"]), W - pad - 190, y)
                right(str(it["qty"]), W - pad - 110, y)
                right(won(it["unit_price"] * it["qty"]), W - pad, y)
            else:
                d.text((pad, y), name, font=f, fill=ink)
                right(won(it["unit_price"] * it["qty"]), W - pad, y)
        elif kind == "discount":
            d.text((pad + 70, y), it["discount_label"], font=f, fill=ink)
            right(f"-{won(it['discount'])}", W - pad, y)
        elif kind == "sum":
            d.text((pad + 170, y), p[0], font=f, fill=ink)
            right(p[1], W - pad, y)
        elif kind == "left":
            d.text((pad, y), p, font=f, fill=ink)
        y += lh
    return img, total


def photo(img, angle, seed):
    """휴대폰으로 찍은 사진처럼: 배경 위에 기울이고, 약간 흐리게, 잡음과 조명 차이"""
    rnd = random.Random(seed)
    w, h = img.size
    bg = Image.new("RGB", (w + 220, h + 260), (78, 70, 62))
    px = bg.load()
    for yy in range(0, bg.size[1], 2):
        for xx in range(0, bg.size[0], 2):
            n = rnd.randint(-10, 10)
            c = (78 + n, 70 + n, 62 + n)
            px[xx, yy] = c
    rot = img.convert("RGBA").rotate(angle, resample=Image.BICUBIC, expand=True)
    bg.paste(rot, ((bg.size[0] - rot.size[0]) // 2, (bg.size[1] - rot.size[1]) // 2), rot)
    # 위쪽이 살짝 밝고 아래가 어두운 조명
    shade = Image.new("L", bg.size)
    sd = ImageDraw.Draw(shade)
    for yy in range(bg.size[1]):
        sd.line([(0, yy), (bg.size[0], yy)], fill=int(255 - 45 * yy / bg.size[1]))
    bg = Image.composite(bg, Image.new("RGB", bg.size, (0, 0, 0)), shade)
    bg = bg.filter(ImageFilter.GaussianBlur(0.8))
    noise = Image.effect_noise(bg.size, 18).convert("RGB")
    bg = Image.blend(bg, noise, 0.06)
    return bg


RECEIPTS = [
    {
        "file": "sample-mart",
        "store": "예시마트",
        "store_line": "예시마트 샘플점",
        "sub_line": "사업자 000-00-00000  대표 홍길동",
        "date": "2026-11-08",
        "time": "18:42",
        "pos": "0102-0042",
        "layout": "table",
        "angle": -1.6,
        "items": [
            {"raw": "국산양파1.5kg", "unit_price": 3980, "qty": 1, "taxfree": True, "role": ["main"]},
            {"raw": "닭가슴살500G", "unit_price": 7900, "qty": 1, "taxfree": True, "role": ["main"],
             "discount": 1000, "discount_label": "행사할인"},
            {"raw": "흰우유900ml", "unit_price": 2480, "qty": 1, "taxfree": True, "role": ["side"]},
            {"raw": "국산두부300g", "unit_price": 1980, "qty": 1, "taxfree": True, "role": ["side", "main"]},
            {"raw": "특란10구", "unit_price": 4290, "qty": 1, "taxfree": True, "role": ["main", "side"]},
            {"raw": "새송이버섯(봉", "unit_price": 2490, "qty": 1, "taxfree": True, "role": ["main"]},
            {"raw": "대파1단", "unit_price": 2980, "qty": 1, "taxfree": True, "role": ["main"]},
            {"raw": "냉동왕교자1kg", "unit_price": 8980, "qty": 1, "role": ["main"]},
            {"raw": "우리밀식빵400g", "unit_price": 3500, "qty": 1, "role": ["side", "main"]},
            {"raw": "고추장500g", "unit_price": 6480, "qty": 1, "role": ["seasoning"]},
            {"raw": "감자칩오리지널60", "unit_price": 1780, "qty": 1, "role": ["snack"]},
            {"raw": "콜라500ml", "unit_price": 1600, "qty": 2, "role": ["snack"]},
            {"raw": "주방세제1L", "unit_price": 4980, "qty": 1, "role": ["none"]},
            {"raw": "키친타월4롤", "unit_price": 3980, "qty": 1, "role": ["none"]},
            {"raw": "종량제봉투20L", "unit_price": 490, "qty": 1, "role": ["none"]},
        ],
        "footer": ["[카드] 신용승인", "카드번호: 9410-12**-****-5678", "승인번호: 30817264"],
        "private": ["5678", "30817264", "9410"],
    },
    {
        "file": "sample-convenience",
        "store": "예시편의점",
        "store_line": "예시편의점 샘플역점",
        "sub_line": "사업자 000-00-00000",
        "date": "2026-11-10",
        "time": "22:07",
        "pos": "01-3307",
        "layout": "table",
        "angle": 1.2,
        "items": [
            {"raw": "왕컵라면(소)", "unit_price": 1300, "qty": 2, "role": ["main", "snack"]},
            {"raw": "바나나맛우유240", "unit_price": 1700, "qty": 1, "role": ["snack", "side"]},
            {"raw": "계란6구", "unit_price": 3200, "qty": 1, "taxfree": True, "role": ["main", "side"]},
            {"raw": "연두부250g", "unit_price": 1200, "qty": 1, "taxfree": True, "role": ["side", "main"]},
            {"raw": "초코바50g", "unit_price": 1500, "qty": 2, "role": ["snack"]},
            {"raw": "이온음료500ml", "unit_price": 2000, "qty": 1, "role": ["snack"]},
            {"raw": "AA건전지2입", "unit_price": 3500, "qty": 1, "role": ["none"]},
        ],
        "footer": ["[카드] 체크승인", "카드번호: 5310-77**-****-1234", "승인번호: 55102938"],
        "private": ["1234", "55102938", "5310"],
    },
    {
        "file": "sample-market",
        "store": "예시청과정육",
        "store_line": "예시청과정육",
        "sub_line": "문의 010-0000-0000",
        "date": "2026-11-12",
        "time": "11:25",
        "pos": "1",
        "layout": "simple",
        "angle": -1.3,
        "items": [
            {"raw": "돼지앞다리 600g", "unit_price": 8400, "qty": 1, "taxfree": True, "role": ["main"]},
            {"raw": "애호박", "unit_price": 1500, "qty": 1, "taxfree": True, "role": ["main"]},
            {"raw": "양배추 1통", "unit_price": 3000, "qty": 1, "taxfree": True, "role": ["main"]},
            {"raw": "사과 3개", "unit_price": 6000, "qty": 1, "taxfree": True, "role": ["side"]},
            {"raw": "부추 1단", "unit_price": 2000, "qty": 1, "taxfree": True, "role": ["main"]},
            {"raw": "고등어 2마리", "unit_price": 7000, "qty": 1, "taxfree": True, "role": ["main"]},
            {"raw": "참기름 350ml", "unit_price": 9000, "qty": 1, "role": ["seasoning"]},
        ],
        "footer": ["[현금] 영수", "감사합니다"],
        "private": ["010-0000-0000", "0100000000"],
    },
]


def main():
    OUT_IMG.mkdir(exist_ok=True)
    OUT_TRUTH.mkdir(exist_ok=True)
    for idx, r in enumerate(RECEIPTS):
        for it in r["items"]:
            it["price"] = it["unit_price"] * it["qty"] - it.get("discount", 0)
        img, total = render(r)
        pic = photo(img, r["angle"], seed=idx + 7)
        pic.save(OUT_IMG / f"{r['file']}.jpg", quality=74)

        truth = {
            "store": r["store"],
            "total": total,
            "items": [{"name": it["raw"], "price": it["price"], "role": it["role"]} for it in r["items"]],
            "private_strings": r["private"],
        }
        # 개인정보 문자열이 가격 숫자와 우연히 겹치지 않는지 확인
        numbers = " ".join(str(it["price"]) for it in r["items"]) + f" {total}"
        for s in r["private"]:
            assert s not in numbers, (r["file"], s)
        (OUT_TRUTH / f"{r['file']}.json").write_text(json.dumps(truth, ensure_ascii=False, indent=2), encoding="utf-8")
        print(r["file"], "합계", total, "품목", len(r["items"]))

        if r["file"] == "sample-mart" and PUBLIC.exists():
            small = pic.copy()
            small.thumbnail((1100, 1100 * 10))
            small.save(PUBLIC / "sample-receipt.jpg", quality=80)


if __name__ == "__main__":
    main()
