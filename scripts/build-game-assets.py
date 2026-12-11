"""把桌面素材库里的图挑出来，压成游戏能直接引用的体积。

源目录：C:/Users/Administrator/Desktop/2d文件/_下载素材
输出：  public/game/{equip,monster,building}

只做三件事：复制 / 抠白底 / 缩小。不做任何风格化处理。
重新跑一次即可覆盖，幂等。
"""

from __future__ import annotations

import os
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter

SRC = Path(r"C:/Users/Administrator/Desktop/2d文件/_下载素材")
OUT = Path(__file__).resolve().parent.parent / "public" / "game"

EQ_496 = SRC / "装备_扩充_解压/496_RPG_icons"
EQ_ARMOR = (
    SRC
    / "装备_扩充_解压/armorIcons32x32_transparentPNGs/armorIcons32x32_transparentPNGs"
)
# 16x16 像素包：只有这一套里有法杖
KIRISE = SRC / "图标/kyrises/Kyrise's 16x16 RPG Icon Pack - V1.2/icons/16x16"
FRAMES = SRC / "装备_扩充/品质底框"
MONSTERS = SRC / "怪物/chibi/chibi-monsters-files/Sprites"
BUILDINGS = SRC / "建筑_AI生成/final/clean"

# 槽位 → 源图。战士走板甲、法师走布甲，两侧造型要能一眼看出来。
# 16x16 的武器图单独放大 2 倍（NEAREST），否则和 34px 的护甲摆一起会小一圈。
EQUIP: dict[str, tuple[Path, int]] = {
    "warrior-weapon": (KIRISE / "sword_01b.png", 2),
    "warrior-head": (EQ_ARMOR / "icon_plate_head1.png", 1),
    "warrior-chest": (EQ_ARMOR / "icon_plate_breast.png", 1),
    "warrior-gloves": (EQ_ARMOR / "icon_plate_gloves.png", 1),
    "warrior-boots": (EQ_ARMOR / "icon_plate_boots1.png", 1),
    "warrior-trinket": (EQ_496 / "Ac_Medal01.png", 1),
    "mage-weapon": (KIRISE / "staff_02e.png", 2),
    "mage-head": (EQ_496 / "C_Hat01.png", 1),
    "mage-chest": (EQ_ARMOR / "icon_cloth_chest1.png", 1),
    "mage-gloves": (EQ_ARMOR / "icon_LEATHER_GLOVES1.png", 1),
    "mage-boots": (EQ_ARMOR / "icon_LEATHER_boots1.png", 1),
    "mage-trinket": (EQ_496 / "Ac_Ring01.png", 1),
}

MONSTER_FILES = ["bat", "frog", "ghost", "skeleton"]

# 文件名就是建筑名，键名与 data.ts 的 BuildingKey 对齐
BUILDING_MAP = {
    "smith": "01_铁匠铺.png",
    "soulAltar": "02_魂坛.png",
    "herb": "03_药庐.png",
    "observatory": "04_观星台.png",
    "bank": "05_钱庄.png",
    "arena": "06_演武场.png",
    "loom": "07_裂隙织机.png",
    "shrine": "08_祭坛.png",
}

FRAME_SIZE = (72, 72)
BUILDING_SIZE = 200


def cutout(path: Path) -> Image.Image:
    """AI 生成的建筑图是「白底 + 淡灰棋盘格」，用从四角泛洪的方式抠掉。

    先按「近中性浅色」刷成品红标记色（棋盘格的亮格和暗格三通道差加起来 44 左右，thresh 要开到 80 才吃穿），
    再统一转透明。不用全局阈值，避免抠掉建筑内部的白色高光。
    """
    im = Image.open(path).convert("RGB")
    w, h = im.size
    mark = (255, 0, 255)
    for seed in ((0, 0), (w - 1, 0), (0, h - 1), (w - 1, h - 1)):
        ImageDraw.floodfill(im, seed, mark, thresh=80)

    px = im.load()
    out = Image.new("RGBA", (w, h))
    dst = out.load()
    for y in range(h):
        for x in range(w):
            r, g, b = px[x, y]
            neutral_light = min(r, g, b) >= 218 and max(r, g, b) - min(r, g, b) <= 22
            if (r == 255 and g == 0 and b == 255) or neutral_light:
                dst[x, y] = (r, g, b, 0)
            else:
                dst[x, y] = (r, g, b, 255)

    alpha = out.getchannel("A")
    # 泛洪只能吃掉「纯背景」，建筑外缘那圈抗锯齿像素是白与建筑色的混合，
    # 会留一圈白毛。这里把紧邻透明区 4px 的浅色像素按亮度转成 alpha，
    # 带外一律不动，避免抠穿建筑内部的高光。
    band = alpha.filter(ImageFilter.MinFilter(9)).point(lambda v: 255 if v < 250 else 0)
    lum = out.convert("L")
    fade = lum.point(lambda v: max(0, min(255, int((215 - v) * 255 / 95))))
    alpha = ImageChops.darker(alpha, Image.composite(fade, alpha, band))
    alpha = alpha.filter(ImageFilter.GaussianBlur(0.6))
    out.putalpha(alpha)
    box = out.getbbox()
    if box:
        out = out.crop(box)
    side = max(out.size)
    canvas = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    canvas.paste(out, ((side - out.width) // 2, (side - out.height) // 2))
    return canvas.resize((BUILDING_SIZE, BUILDING_SIZE), Image.LANCZOS)


def main() -> None:
    (OUT / "equip").mkdir(parents=True, exist_ok=True)
    (OUT / "monster").mkdir(parents=True, exist_ok=True)
    (OUT / "building").mkdir(parents=True, exist_ok=True)

    for key, (src, zoom) in EQUIP.items():
        dst = OUT / "equip" / f"{key}.png"
        im = Image.open(src).convert("RGBA")
        if zoom > 1:
            im = im.resize((im.width * zoom, im.height * zoom), Image.NEAREST)
        im.save(dst, optimize=True)
        print(f"equip    {dst.name:24} {dst.stat().st_size / 1024:5.1f} KB")

    for i in range(5):
        src = FRAMES / f"q{i + 1}_{['common', 'uncommon', 'rare', 'epic', 'legend'][i]}.png"
        dst = OUT / "equip" / f"frame-q{i}.png"
        Image.open(src).convert("RGBA").resize(FRAME_SIZE, Image.LANCZOS).save(dst, optimize=True)
        print(f"frame    {dst.name:24} {dst.stat().st_size / 1024:5.1f} KB")

    for name in MONSTER_FILES:
        src = MONSTERS / f"{name}.png"
        dst = OUT / "monster" / f"{name}.png"
        dst.write_bytes(src.read_bytes())
        print(f"monster  {dst.name:24} {dst.stat().st_size / 1024:5.1f} KB")

    for key, name in BUILDING_MAP.items():
        dst = OUT / "building" / f"{key}.png"
        cutout(BUILDINGS / name).save(dst, optimize=True)
        print(f"building {dst.name:24} {dst.stat().st_size / 1024:5.1f} KB")

    total = sum(f.stat().st_size for f in OUT.rglob("*") if f.is_file())
    print(f"\n total {total / 1024:.0f} KB → {OUT}")


if __name__ == "__main__":
    main()
