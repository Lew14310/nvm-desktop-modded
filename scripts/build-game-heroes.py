"""把素材库里的「人形角色帧动画」「刀光/法术特效」烘成游戏可直接 drawImage 的横向精灵表。

源：C:/Users/Administrator/Desktop/2d文件/全网最全游戏角色帧动画素材/7367 …
    C:/Users/Administrator/Desktop/2d文件/_下载素材/特效_扩充
输出：public/game/hero/*.png、public/game/fx/*.png

角色 14 帧：前 7 帧待机、后 7 帧攻击（素材本身就是这么排的）。
所有帧按「并集包围盒」对齐到底边中点，避免播放时人物上下抖。
"""

from __future__ import annotations

from pathlib import Path

from PIL import Image

ROOT = Path(r"C:/Users/Administrator/Desktop/2d文件")
ROLES = (
    ROOT
    / "全网最全游戏角色帧动画素材"
    / "7367  动画序列帧图集 520套日韩风游戏角色 动作特效设计参考素材"
)
FX = ROOT / "_下载素材/特效_扩充"
OUT = Path(__file__).resolve().parent.parent / "public" / "game"

CELL = 224
PAD = 8

# 44 = 黑铁剑盾骑士，49 = 金发紫裙术士
HEROES = {"warrior": "1 (44)", "mage": "1 (49)"}


def bake_hero(name: str, folder: str) -> None:
    """前 7 帧待机、后 7 帧攻击。

    缩放和锚点只按「待机帧」的并集包围盒算——攻击帧里那把横挥的长剑会把包围盒
    拉宽一倍，如果一起算，待机时人物会缩成一小坨。攻击帧按同一锚点贴，超出格子
    的部分由 cell 裁掉（剑光另有 slash 特效补）。
    """
    files = sorted((ROLES / folder).glob("*.png"))
    frames = [Image.open(f).convert("RGBA") for f in files]
    idle = frames[:7]
    boxes = [f.getbbox() for f in idle]
    x0 = min(b[0] for b in boxes)
    y0 = min(b[1] for b in boxes)
    x1 = max(b[2] for b in boxes)
    y1 = max(b[3] for b in boxes)
    width, height = x1 - x0, y1 - y0
    scale = (CELL - 2 * PAD) / height
    if width * scale > CELL - 2 * PAD:
        scale = (CELL - 2 * PAD) / width
    ax, ay = (x0 + x1) / 2, y1  # 锚点：待机包围盒的底边中点

    sheet = Image.new("RGBA", (CELL * len(frames), CELL), (0, 0, 0, 0))
    for i, f in enumerate(frames):
        scaled = f.resize((round(f.width * scale), round(f.height * scale)), Image.LANCZOS)
        cell = Image.new("RGBA", (CELL, CELL), (0, 0, 0, 0))
        cell.paste(scaled, (round(CELL / 2 - ax * scale), round(CELL - PAD - ay * scale)), scaled)
        sheet.alpha_composite(cell, (i * CELL, 0))

    dest = OUT / "hero" / f"{name}.png"
    dest.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(dest, optimize=True)
    print(
        f"hero {name}: {len(frames)} 帧 · cell {CELL} · 身高 {round(height * scale)} · "
        f"{dest.stat().st_size // 1024}KB"
    )


def bake_fx(name: str, src: Path, frames: int | None = None, cell: int | None = None) -> None:
    """整张精灵表原样搬，只补透明画布到方形 cell（不缩放，避免糊）。"""
    im = Image.open(src).convert("RGBA")
    n = frames or im.width // im.height
    fw = im.width // n
    fh = im.height
    c = cell or max(fw, fh)
    sheet = Image.new("RGBA", (c * n, c), (0, 0, 0, 0))
    for i in range(n):
        piece = im.crop((i * fw, 0, (i + 1) * fw, fh))
        sheet.alpha_composite(piece, (i * c + (c - fw) // 2, (c - fh) // 2))
    dest = OUT / "fx" / f"{name}.png"
    dest.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(dest, optimize=True)
    print(f"fx {name}: {n} 帧 · cell {c} · {dest.stat().st_size // 1024}KB")


def bake_fx_frames(name: str, folder: Path, cell: int = 160) -> None:
    """逐帧 PNG 的刀光（Y_Classic/1..5），拼成横向表并居中到方形 cell。"""
    files = sorted(folder.glob("*.png"))
    ims = [Image.open(f).convert("RGBA") for f in files]
    boxes = [i.getbbox() for i in ims]
    x0 = min(b[0] for b in boxes)
    y0 = min(b[1] for b in boxes)
    x1 = max(b[2] for b in boxes)
    y1 = max(b[3] for b in boxes)
    w, h = x1 - x0, y1 - y0
    scale = min((cell - 4) / w, (cell - 4) / h)
    tw, th = round(w * scale), round(h * scale)
    sheet = Image.new("RGBA", (cell * len(ims), cell), (0, 0, 0, 0))
    for i, im in enumerate(ims):
        piece = im.crop((x0, y0, x1, y1)).resize((tw, th), Image.LANCZOS)
        sheet.alpha_composite(piece, (i * cell + (cell - tw) // 2, (cell - th) // 2))
    dest = OUT / "fx" / f"{name}.png"
    dest.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(dest, optimize=True)
    print(f"fx {name}: {len(ims)} 帧 · cell {cell} · {dest.stat().st_size // 1024}KB")


if __name__ == "__main__":
    for key, folder in HEROES.items():
        bake_hero(key, folder)

    bake_fx_frames(
        "slash", FX / "Y_Classic/Classic/1", 160
    )
    bake_fx_frames("slash_fire", FX / "Y_Alternative_3_Fire/Alternative 3/1", 160)

    MP = FX / "X_magic_pack_9_files/Magic Pack 9 files/spritesheets"
    bake_fx("bolt", MP / "Dark-Bolt.png", 8, 128)
    bake_fx("fire", MP / "Fire-bomb.png", 14, 96)
    bake_fx("lightning", MP / "Lightning.png", 5, 160)
    bake_fx("spark", MP / "spark.png", 7, 64)
