"""PerpDuel banner: a saloon street at high noon, drawn pixel by pixel on a 300x100 grid and
scaled 5x to 1500x500. Greyscale only. Run from brand/src:  python banner_saloon.py"""
import random
from PIL import Image

W, H, S = 300, 100, 5
random.seed(7)
img = Image.new('L', (W, H), 0)
px = img.load()
OX = 0   # horizontal shift applied to everything drawn while it is set


def rect(x0, y0, x1, y1, v):
    for y in range(max(0, y0), min(H, y1)):
        for x in range(max(0, x0 + OX), min(W, x1 + OX)):
            px[x, y] = v


def dot(x, y, v):
    x += OX
    if 0 <= x < W and 0 <= y < H:
        px[x, y] = v


def planks(x0, y0, x1, y1, base, gap=4, dark=5):
    """Vertical board siding: a darker seam every `gap` pixels, a few knots."""
    rect(x0, y0, x1, y1, base)
    for x in range(x0 + gap - 1, x1, gap):
        rect(x, y0, x + 1, y1, base - dark)
    for _ in range((x1 - x0) * (y1 - y0) // 90):
        dot(random.randrange(x0, x1), random.randrange(y0, y1), base - dark - 2)


def hplanks(x0, y0, x1, y1, base, gap=3, dark=5):
    rect(x0, y0, x1, y1, base)
    for y in range(y0 + gap - 1, y1, gap):
        rect(x0, y, x1, y + 1, base - dark)


FONT = {
    'P': ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
    'E': ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
    'R': ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
    'D': ['###..', '#..#.', '#...#', '#...#', '#...#', '#..#.', '###..'],
    'U': ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
    'L': ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
    'T': ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
    'A': ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
    'I': ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '#####'],
    'N': ['#...#', '##..#', '##..#', '#.#.#', '#..##', '#..##', '#...#'],
    'G': ['.####', '#....', '#....', '#.###', '#...#', '#...#', '.###.'],
    'H': ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
    'O': ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
    'S': ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
    'V': ['#...#', '#...#', '#...#', '#...#', '.#.#.', '.#.#.', '..#..'],
    'F': ['#####', '#....', '#....', '####.', '#....', '#....', '#....'],
    '.': ['.....', '.....', '.....', '.....', '.....', '.##..', '.##..'],
    ' ': ['.....'] * 7,
}


def text_width(s, scale=1, gap=1):
    return len(s) * 5 * scale + (len(s) - 1) * gap * scale


def text(s, x, y, v, scale=1, gap=1, shadow=None):
    for ch in s:
        g = FONT[ch]
        for r, row in enumerate(g):
            for c, bit in enumerate(row):
                if bit == '#':
                    if shadow is not None:
                        rect(x + c * scale + scale, y + r * scale + scale, x + (c + 1) * scale + scale, y + (r + 1) * scale + scale, shadow)
        for r, row in enumerate(g):
            for c, bit in enumerate(row):
                if bit == '#':
                    rect(x + c * scale, y + r * scale, x + (c + 1) * scale, y + (r + 1) * scale, v)
        x += (5 + gap) * scale


def window(x, y, w, h, frame, glass, lit=None):
    rect(x - 1, y - 1, x + w + 1, y + h + 1, frame)
    rect(x, y, x + w, y + h, glass)
    rect(x + w // 2, y, x + w // 2 + 1, y + h, frame)
    rect(x, y + h // 2, x + w, y + h // 2 + 1, frame)
    if lit is not None:
        for yy in range(y, y + h):
            for xx in range(x + OX, x + w + OX):
                if px[xx, yy] == glass:
                    px[xx, yy] = lit if yy >= y + h // 2 else lit - 12


# ---------------------------------------------------------------- sky
HORIZON = 62
GROUND = 88
for y in range(HORIZON):
    band = 9 + (y * 11) // HORIZON  # 9 at the top, about 20 at the horizon
    for x in range(W):
        px[x, y] = band + (1 if (x + y) % 2 == 0 and (y * 11) % HORIZON > HORIZON // 2 else 0)

# The noon sun, straight overhead behind the saloon's false front. Dithered halo, flat disc.
SUN = (274, 15, 8)
for y in range(0, 40):
    for x in range(245, W):
        d2 = (x - SUN[0]) ** 2 + (y - SUN[1]) ** 2
        if d2 <= SUN[2] ** 2:
            px[x, y] = 58
        elif d2 <= (SUN[2] + 3) ** 2 and (x + y) % 2 == 0:
            px[x, y] = 36
        elif d2 <= (SUN[2] + 8) ** 2 and x % 2 == 0 and y % 2 == 0:
            px[x, y] = 27

# A few thin clouds: flat bars with stepped ends.
for cx, cy, cw in ((22, 12, 34), (96, 7, 24), (64, 24, 22)):
    rect(cx, cy, cx + cw, cy + 2, 24)
    rect(cx + 4, cy - 1, cx + cw - 6, cy, 24)
    rect(cx + 3, cy + 2, cx + cw - 9, cy + 3, 21)

# Far mesas on the horizon.
for x0, x1, top in ((0, 44, 50), (30, 70, 55), (226, 262, 53), (252, 300, 48)):
    rect(x0, top, x1, HORIZON, 17)
    rect(x0 + 3, top - 2, x1 - 5, top, 17)
rect(0, HORIZON, W, GROUND, 17)

# ---------------------------------------------------------------- side buildings
def side_building(x0, x1, top, base, sign_y=None):
    planks(x0, top, x1, GROUND - 2, base)
    rect(x0 - 1, top - 2, x1 + 1, top, base + 10)           # cornice
    rect(x0, top, x1, top + 1, base - 6)
    # awning over the boardwalk
    rect(x0 - 2, 66, x1 + 2, 68, base + 8)
    rect(x0 - 2, 68, x1 + 2, 69, base - 6)
    for x in range(x0 + 2, x1, 14):
        rect(x, 69, x + 1, GROUND - 2, base + 4)
    # door and windows, unlit
    mid = (x0 + x1) // 2
    rect(mid - 4, 72, mid + 4, GROUND - 2, base - 9)
    rect(mid - 4, 72, mid + 4, 73, base + 6)
    window(x0 + 6, 73, 8, 9, base + 7, 9)
    window(x1 - 14, 73, 8, 9, base + 7, 9)
    window(x0 + 8, top + 8, 7, 9, base + 7, 9)
    window(x1 - 15, top + 8, 7, 9, base + 7, 9)
    if sign_y is not None:
        rect(mid - 12, sign_y, mid + 12, sign_y + 5, base - 8)
        rect(mid - 12, sign_y, mid + 12, sign_y + 1, base + 8)
        for x in range(mid - 9, mid + 10, 3):
            rect(x, sign_y + 2, x + 2, sign_y + 3, base + 4)  # illegible lettering, on purpose


side_building(4, 56, 40, 29, sign_y=58)
side_building(56, 96, 46, 25)
side_building(96, 132, 42, 27)
side_building(246, 300, 40, 27)

# ---------------------------------------------------------------- the saloon
# The X profile picture covers the bottom-left ~380px of the 1500px banner, so the saloon and the
# duel sit right of centre and only empty street is left under it.
SHIFT = 38
OX = SHIFT
SX0, SX1 = 92, 208
WOOD = 31
# upper false front with a stepped parapet
planks(SX0, 12, SX1, 62, WOOD)
rect(SX0 + 10, 8, SX1 - 10, 12, WOOD)
rect(SX0 + 26, 5, SX1 - 26, 8, WOOD)
for x0, x1, y in ((SX0 - 1, SX1 + 1, 12), (SX0 + 9, SX1 - 9, 8), (SX0 + 25, SX1 - 25, 5)):
    rect(x0, y - 1, x1, y, WOOD + 16)
rect(SX0, 12, SX0 + 10, 13, WOOD + 16)
rect(SX1 - 10, 12, SX1, 13, WOOD + 16)

# the big sign board
BX0, BX1, BY0, BY1 = SX0 + 4, SX1 - 4, 15, 37
rect(BX0, BY0, BX1, BY1, 78)                       # frame
rect(BX0 + 1, BY0 + 1, BX1 - 1, BY1 - 1, 14)       # board
rect(BX0 + 2, BY0 + 2, BX1 - 2, BY0 + 3, 44)       # inner rule
rect(BX0 + 2, BY1 - 3, BX1 - 2, BY1 - 2, 44)
for cx, cy in ((BX0 + 3, BY0 + 4), (BX1 - 5, BY0 + 4), (BX0 + 3, BY1 - 6), (BX1 - 5, BY1 - 6)):
    rect(cx, cy, cx + 2, cy + 2, 60)               # corner studs
name = 'PERPDUEL'
tw = text_width(name, 2)
text(name, (W - tw) // 2, 19, 232, scale=2, shadow=40)

# second floor: three windows and a balcony rail
for wx in (104, 144, 184):
    window(wx, 42, 12, 13, WOOD + 14, 10, lit=70 if wx == 144 else None)
rect(SX0 - 3, 57, SX1 + 3, 58, WOOD + 18)          # rail top
for x in range(SX0 - 2, SX1 + 3, 3):
    rect(x, 58, x + 1, 62, WOOD + 10)               # balusters
# porch roof and fascia with the tagline painted on it
rect(SX0 - 5, 62, SX1 + 5, 64, WOOD + 20)
rect(SX0 - 4, 64, SX1 + 4, 73, 18)
rect(SX0 - 4, 72, SX1 + 4, 73, WOOD + 6)
tag = 'PVP FOR PERPS'
text(tag, (W - text_width(tag)) // 2, 65, 150)
# ground floor wall, posts, windows, swinging doors
planks(SX0, 73, SX1, GROUND - 2, WOOD - 6)
for x in (SX0 - 3, SX0 + 34, SX1 - 36, SX1 + 1):
    rect(x, 73, x + 2, GROUND - 2, WOOD + 14)
    rect(x - 1, 73, x + 3, 74, WOOD + 14)
window(SX0 + 8, 75, 18, 9, WOOD + 12, 12, lit=64)
window(SX1 - 26, 75, 18, 9, WOOD + 12, 12, lit=64)
DX0, DX1 = 141, 159
rect(DX0 - 2, 74, DX1 + 2, GROUND - 2, WOOD + 12)  # door frame
rect(DX0, 75, DX1, GROUND - 2, 6)                   # dark inside
rect(DX0, 75, DX1, 77, 40)                          # lamp glow above the doors
for side_x in (DX0, DX0 + 10):                      # two batwing doors with louvres
    rect(side_x, 78, side_x + 8, 85, WOOD + 4)
    rect(side_x + 1, 77, side_x + 7, 78, WOOD + 4)
    for y in range(79, 85, 2):
        rect(side_x + 1, y, side_x + 7, y + 1, WOOD - 10)
OX = 0
# boardwalk across the whole street front
hplanks(0, GROUND - 2, W, GROUND, 40, gap=1, dark=12)
rect(0, GROUND - 2, W, GROUND - 1, 52)
OX = SHIFT
# hitching rail and a barrel by the saloon
rect(SX0 + 6, 82, SX0 + 30, 83, 50)
rect(SX0 + 6, 82, SX0 + 7, GROUND - 2, 50)
rect(SX0 + 29, 82, SX0 + 30, GROUND - 2, 50)
rect(SX1 - 20, 80, SX1 - 13, GROUND - 2, 36)
rect(SX1 - 20, 81, SX1 - 13, 82, 56)
rect(SX1 - 20, 84, SX1 - 13, 85, 56)
rect(SX1 - 19, 79, SX1 - 14, 80, 44)

OX = 0
# ---------------------------------------------------------------- the street
for y in range(GROUND, H):
    base = 25 + (y - GROUND)
    for x in range(W):
        px[x, y] = base
for _ in range(520):                                 # grit
    x, y = random.randrange(W), random.randrange(GROUND + 1, H)
    px[x, y] = px[x, y] + random.choice((-7, -5, 6, 9))
for x0, x1, y in ((30, 118, 93), (150, 270, 96), (96, 210, 91)):  # wheel ruts
    for x in range(x0, x1):
        if (x // 3) % 4 != 0:
            dot(x, y, 18)
rect(0, GROUND, W, GROUND + 1, 14)                  # shadow under the boardwalk

# ---------------------------------------------------------------- the gunslingers
def sprites():
    """The source art is a 60x60 pixel grid blown up to 1254px. Read one sample from the middle of
    each cell to get the true pixels back, then split it into the two gunslingers."""
    src = Image.open('duel.png').convert('L')
    n = 60
    cell = src.width / n
    grid = Image.new('L', (n, n))
    for cy in range(n):
        for cx in range(n):
            vals = sorted(src.getpixel((int((cx + fx) * cell), int((cy + fy) * cell))) for fx in (0.35, 0.5, 0.65) for fy in (0.35, 0.5, 0.65))
            v = vals[4]
            grid.putpixel((cx, cy), 0 if v < 22 else v)
    box = grid.getbbox()
    top, bottom = box[1], box[3]
    return grid.crop((box[0], top, n // 2, bottom)), grid.crop((n // 2, top, box[2], bottom))


def stamp(sp, x0, foot_y):
    y0 = foot_y - sp.height * 2
    # noon shadow: a short dithered pool right under the boots
    for x in range(x0 + 4, x0 + sp.width * 2 - 4):
        for y in (foot_y, foot_y + 1):
            if (x + y) % 2 == 0:
                dot(x, y, 10)
    for y in range(sp.height):
        for x in range(sp.width):
            v = sp.getpixel((x, y))
            if v:
                rect(x0 + x * 2, y0 + y * 2, x0 + x * 2 + 2, y0 + y * 2 + 2, v)
            elif any(0 <= x + dx < sp.width and 0 <= y + dy < sp.height and sp.getpixel((x + dx, y + dy)) for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))):
                rect(x0 + x * 2, y0 + y * 2, x0 + x * 2 + 2, y0 + y * 2 + 2, 4)   # dark keyline


# Lift the whole backdrop a little so the street still reads at thumbnail size.
img.putdata([v if v >= 200 else min(255, int(v * 1.3) + 2) for v in img.getdata()])

left, right = sprites()
FOOT = 97
INSET = 78   # keeps the left gunslinger clear of the X profile picture (bottom-left ~380px of 1500)
stamp(left, INSET, FOOT)
stamp(right, W - 3 - right.width * 2, FOOT)

# domain, small, in the dirt between them
dom = 'PERPDUEL.TRADE'
text(dom, (W - text_width(dom)) // 2 + SHIFT, 91, 120, shadow=12)

# ---------------------------------------------------------------- output
out = img.resize((W * S, H * S), Image.NEAREST).convert('RGB')
out.save('../banner-saloon.png')
print('banner', out.size, 'sprite', left.size, right.size)
