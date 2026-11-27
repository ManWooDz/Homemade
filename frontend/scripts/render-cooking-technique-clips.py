"""Render the four overhead technique illustrations with Pillow and FFmpeg."""

import argparse
import math
from pathlib import Path
import random
import subprocess

from PIL import Image, ImageDraw


SIZE = (960, 540)
FPS = 24
DURATION = 11
CENTER = (480, 250)
ASSETS = Path(__file__).resolve().parents[1] / "public" / "cooking-clip"


def lerp(a, b, progress):
    return a + (b - a) * progress


def ease(progress):
    progress = min(1, max(0, progress))
    return progress * progress * (3 - 2 * progress)


def ellipse(draw, x, y, rx, ry, color, **kwargs):
    draw.ellipse((x - rx, y - ry, x + rx, y + ry), fill=color, **kwargs)


def orbit(x, y, rx, ry, angle):
    return x + rx * math.cos(angle), y + ry * math.sin(angle)


def tabletop():
    image = Image.new("RGB", SIZE, "#f1eadb")
    draw = ImageDraw.Draw(image)
    rng = random.Random(42)
    for _ in range(2000):
        point = rng.randrange(SIZE[0]), rng.randrange(SIZE[1])
        draw.point(point, fill=rng.choice(("#ebe2d1", "#faf3e5", "#eae0d0")))
    return image


TABLETOP = tabletop()


def bowl():
    image = TABLETOP.copy()
    draw = ImageDraw.Draw(image)
    x, y = CENTER
    ellipse(draw, x + 7, y + 12, 178, 170, "#cdbda4")
    ellipse(draw, x, y + 5, 178, 167, "#b97950")
    ellipse(draw, x, y, 177, 163, "#fff2d8")
    ellipse(draw, x, y, 158, 145, "#dfc6a1")
    ellipse(draw, x, y + 4, 151, 138, "#f4dec0")
    draw.arc((x - 166, y - 153, x + 166, y + 153), 199, 303, fill="#fffaea", width=4)
    return image


BOWL = bowl()


def utensil(image, stamp, x, y, angle, pivot=None):
    side = 588
    center = side // 2
    layer = Image.new("RGBA", (side, side))
    pivot_x, pivot_y = pivot if pivot is not None else (54, stamp.height // 2)
    layer.paste(stamp, (center - pivot_x, center - pivot_y))
    if angle:
        layer = layer.rotate(angle, Image.Resampling.BICUBIC)
    image.paste(layer, (round(x) - center, round(y) - center), layer)


def whisk_stamp():
    stamp = Image.new("RGBA", (273, 117))
    draw = ImageDraw.Draw(stamp)
    for spread in (18, 32, 46):
        wire = [(127, 58), (85, 58 - spread * 0.8), (59, 58 - spread),
                (34, 58 - spread * 0.84), (20, 58 - spread * 0.45), (15, 58),
                (20, 58 + spread * 0.45), (34, 58 + spread * 0.84),
                (59, 58 + spread), (85, 58 + spread * 0.8), (127, 58)]
        draw.line(wire, fill="#53605a", width=5, joint="curve")
        draw.line([(x, y - 1) for x, y in wire], fill="#e7eee6", width=2, joint="curve")
    draw.rounded_rectangle((108, 46, 155, 70), 8, fill="#6c7d75", outline="#d5dfd4", width=2)
    draw.rounded_rectangle((142, 42, 268, 74), 14, fill="#234b40")
    draw.rounded_rectangle((151, 46, 262, 55), 5, fill="#436c5e")
    return stamp


WHISK = whisk_stamp()


def beat_egg(t):
    image = BOWL.copy()
    draw = ImageDraw.Draw(image)
    progress = ease((t - 2.2) / 5.4)
    phase = max(0, t - 1.55) * math.tau * 0.94
    wobble = math.sin(math.pi * ease((t - 1.5) / 7))
    liquid = tuple(round(lerp(a, b, progress)) for a, b in zip((255, 238, 196), (249, 196, 74)))
    surface = []
    for i in range(100):
        angle = i * math.tau / 100
        ripple = 1 + wobble * 0.06 * math.cos(3 * angle - phase)
        surface.append(orbit(480, 255, 132 * ripple, 108 * ripple, angle))
    draw.polygon([(x, y + 4) for x, y in surface], fill="#dab67a")
    draw.polygon(surface, fill=liquid)
    if progress < 1:
        for direction in (0, math.pi):
            x, y = orbit(480, 254, 48, 28, direction + progress * 4)
            radius = 36 * (1 - progress)
            ellipse(draw, x + 1, y + 4, radius, radius * 0.86, "#db9540")
            ellipse(draw, x, y, radius, radius * 0.86, "#f6b535")
            ellipse(draw, x - radius * 0.31, y - radius * 0.25, radius * 0.43, radius * 0.23, "#ffd56b")
    for idx in range(4):
        if wobble > 0.02:
            arc = [orbit(480, 255, 67 + k * 0.95, 43 + k * 0.69, phase / 2 + idx * math.pi / 2 + k * 0.036)
                   for k in range(38)]
            draw.line(arc, fill="#f9d477", width=max(1, round(8 * wobble)))
    for x, y, r in ((402, 249, 6), (424, 204, 4), (512, 207, 6), (541, 222, 3), (549, 277, 5),
                    (484, 312, 4), (447, 294, 5), (497, 264, 3), (464, 224, 4), (518, 292, 3)):
        radius = r * max(0, (progress - 0.6) / 0.4)
        if radius > 1:
            ellipse(draw, x, y, radius, radius, "#ffd780", outline="#edb44c", width=1)
    if 1.35 < t < 8.5:
        approach = ease((t - 1.35) / 0.55) * (1 - ease((t - 7.9) / 0.6))
        x = 480 + math.cos(phase) * 58 * approach + 365 * (1 - approach)
        y = 250 + math.sin(phase) * 47 * approach - 104 * (1 - approach)
        utensil(image, WHISK, x, y, 22 + 12 * math.sin(phase) * approach)
    return image


FOOD_COLORS = {
    "leaf": ("#397e45", "#75a855", "#a1bf70"),
    "tomato": ("#b94831", "#eb7254", "#ffd48d"),
    "cucumber": ("#488257", "#b6ca79", "#ecedbe"),
    "carrot": ("#c3602f", "#ef9d4d", "#ffd194"),
    "broccoli": ("#36825a", "#619f60", "#99be7a"),
}

FOOD_SHAPES = {
    "leaf": [(-1, 0.15), (-0.88, -0.31), (-0.4, -0.29), (-0.37, -0.82),
             (0.18, -0.67), (0.57, -0.94), (0.93, -0.43), (0.77, 0.2), (0.23, 0.77), (-0.5, 0.59)],
    "tomato": [(-0.88, 0.6), (-0.99, 0.06), (-0.78, -0.62), (-0.22, -0.9),
               (0.37, -0.89), (0.83, -0.51), (1, 0.05), (0.71, 0.64), (0.24, 0.8), (-0.46, 0.84)],
    "cucumber": [(-0.9, 0.26), (-0.8, -0.44), (-0.3, -0.74), (0.38, -0.66),
                 (0.9, -0.28), (0.96, 0.25), (0.56, 0.58), (0.03, 0.79), (-0.58, 0.61)],
    "carrot": [(-0.97, 0.54), (-0.8, -0.53), (-0.28, -0.83), (0.62, -0.62),
               (1, 0.18), (0.67, 0.66), (-0.49, 0.82)],
    "broccoli": [(-0.9, 0.48), (-0.66, 0.03), (-0.88, -0.48), (-0.52, -0.82),
                 (-0.12, -0.66), (0.3, -0.9), (0.74, -0.73), (0.93, -0.31),
                 (0.76, 0.15), (0.34, 0.22), (0.17, 0.89), (-0.28, 0.8)],
}


def vegetable(draw, x, y, radius, kind, turn, lift=0, tilt=1, reverse=False):
    rim, flesh, accent = FOOD_COLORS[kind]
    rotation = complex(math.cos(turn), math.sin(turn))
    radius *= 1 + 0.18 * lift

    def point(dx, dy):
        offset = complex(dx, dy * tilt) * rotation * radius
        return x + offset.real, y + offset.imag

    shape = FOOD_SHAPES[kind]
    draw.polygon([(px + 1, py + 3 + lift * 10) for px, py in (point(*p) for p in shape)], fill=rim)
    draw.polygon([point(*p) for p in shape], fill=rim if reverse else flesh, outline=rim, width=2)
    draw.line([point(-0.52, -0.19), point(0.02, 0.05), point(0.55, 0.16)],
              fill=flesh if reverse else accent, width=3)
    if kind == "leaf":
        draw.line([point(0.02, 0.05), point(0.27, -0.38)], fill=accent, width=2)
    if kind in ("tomato", "cucumber", "broccoli"):
        for dx, dy in ((-0.36, 0.26), (-0.07, -0.31), (0.29, -0.24)):
            px, py = point(dx, dy)
            ellipse(draw, px, py, max(1, radius / 11), max(1, radius * abs(tilt) / 12), accent)


def server_stamp():
    stamp = Image.new("RGBA", (262, 111))
    draw = ImageDraw.Draw(stamp)
    draw.rounded_rectangle((82, 44, 258, 67), 11, fill="#885533")
    draw.rounded_rectangle((86, 46, 254, 61), 7, fill="#b77a44")
    ellipse(draw, 58, 55, 53, 38, "#875635")
    ellipse(draw, 56, 51, 50, 35, "#c79055")
    ellipse(draw, 52, 50, 41, 27, "#d6a26a")
    draw.arc((17, 27, 88, 73), 94, 248, fill="#ebbc86", width=3)
    return stamp


SERVER = server_stamp()
SALAD_START = [(-100, -46), (-67, -71), (-78, -27), (-112, 4), (-42, -46), (-53, -9),
               (18, -76), (64, -67), (30, -37), (71, -37), (103, -56), (99, -14),
               (-22, 35), (12, 47), (37, 26), (-4, 75), (-42, 74), (42, 72)]
SALAD_END = [(-69, 59), (73, -54), (11, -6), (92, 37), (-10, -42), (44, 19),
             (-97, -41), (16, 61), (-62, -30), (-16, 54), (84, -12), (-104, 15),
             (36, -69), (-19, 19), (51, 67), (58, -32), (-66, -68), (-30, -8)]


def toss_vegetables(t):
    image = BOWL.copy()
    draw = ImageDraw.Draw(image)
    phase = max(0, min(3, (t - 1.6) / 2.15))
    position = phase % 1
    lift = math.sin(math.pi * position) ** 2
    if 1.35 < t < 8.5:
        enter = ease((t - 1.35) / 0.45) * (1 - ease((t - 8.05) / 0.45))
        reach = 112 - lift * 66 + 265 * (1 - enter)
        utensil(image, SERVER, 480 - reach, 270 - 45 * lift, 153 - 14 * lift)
        utensil(image, SERVER, 480 + reach, 270 - 45 * lift, 27 + 14 * lift)
    progress = ease(phase / 3)
    pieces = []
    for i, ((sx, sy), (ex, ey)) in enumerate(zip(SALAD_START, SALAD_END)):
        raised = lift * (0.95 if (i + int(phase)) % 3 else 0.18)
        x = 480 + lerp(sx, ex, progress) * (1 - 0.36 * raised)
        y = 255 + lerp(sy, ey, progress) - raised * 45
        kind = ("leaf", "tomato", "cucumber")[i // 6]
        pieces.append((raised, y, x, 28 if kind == "leaf" else 20, kind, i * 0.96 + progress * 2 + raised))
    for raised, y, x, radius, kind, turn in sorted(pieces):
        vegetable(draw, x, y, radius, kind, turn, lift=raised)
    return image


def board():
    image = TABLETOP.copy()
    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle((192, 98, 787, 418), 31, fill="#c3ab89")
    draw.rounded_rectangle((183, 85, 778, 409), 31, fill="#b88152")
    draw.rounded_rectangle((183, 81, 778, 397), 31, fill="#e1b683")
    draw.rounded_rectangle((203, 101, 757, 377), 17, outline="#d4a777", width=4)
    for y, x in ((120, 232), (145, 315), (173, 254), (314, 309), (342, 237), (355, 368)):
        draw.arc((x, y, x + 294, y + 12), 4, 172, fill="#d7aa78", width=2)
    return image


BOARD = board()
ZUCCHINI_TOP = [(275, 244), (290, 224), (320, 211), (390, 205), (465, 203),
                (530, 199), (599, 197), (648, 203), (677, 221), (686, 249)]
ZUCCHINI_BOTTOM = [(275, 244), (294, 264), (355, 277), (410, 275), (464, 273),
                   (525, 280), (583, 285), (635, 282), (670, 272), (686, 249)]
CUTS = (352, 444, 533, 604)
CUT_CENTER_X = 432


def cut_board_y(x):
    return 240 + (x - 480) * 0.59


def contour_segment(contour, start, end):
    def height(x):
        for (ax, ay), (bx, by) in zip(contour, contour[1:]):
            if ax <= x <= bx:
                return lerp(ay, by, (x - ax) / (bx - ax))
        raise ValueError(x)

    return [(start, height(start)), *[(x, y) for x, y in contour if start < x < end], (end, height(end))]


def zucchini(draw, start, end, dx, dy):
    # Lay the vegetable front to back so the knife's edge meets it across the board.
    def position(x, y):
        return CUT_CENTER_X + (244 - y) * 1.24 + dx, cut_board_y(x) + dy

    top = contour_segment(ZUCCHINI_TOP, start, end)
    bottom = contour_segment(ZUCCHINI_BOTTOM, start, end)
    contour = top + list(reversed(bottom))
    outline = [position(x, y) for x, y in contour]
    draw.polygon([(x + 2, y + 5) for x, y in outline], fill="#b37b4f")
    draw.polygon(outline, fill="#438454", outline="#316243", width=3)
    inner = [position(x, lerp(y, 244, 0.19)) for x, y in contour]
    draw.polygon(inner, fill="#d6dc94", outline="#8bae70", width=3)
    for x, y in ((320, 239), (348, 253), (383, 233), (406, 254), (436, 241), (466, 250),
                 (494, 231), (525, 253), (557, 234), (587, 253), (615, 242), (647, 252)):
        if start + 8 < x < end - 8:
            board_x, board_y = position(x, y)
            ellipse(draw, board_x, board_y, 4.3, 4.1, "#f5ecc2", outline="#bcc984", width=1)


def knife_stamp():
    stamp = Image.new("RGBA", (346, 88))
    draw = ImageDraw.Draw(stamp)
    edge = [(8, 29), (22, 38), (42, 49), (65, 59), (89, 67), (115, 73),
            (140, 76), (165, 77), (196, 77)]
    spine = [(8, 29), (37, 21), (65, 17), (95, 15), (134, 14), (185, 14), (196, 18)]
    draw.polygon(spine + list(reversed(edge)), fill="#adb9b6", outline="#51645d", width=2)
    draw.polygon(edge + [(x, y - 8) for x, y in reversed(edge[1:])], fill="#edf2e9")
    draw.line(((47, 25), (84, 22), (127, 21), (182, 21)), fill="#dbe2d9", width=3, joint="curve")
    draw.rounded_rectangle((185, 27, 217, 60), 5, fill="#758985", outline="#51645d", width=2)
    draw.rounded_rectangle((207, 27, 341, 60), 13, fill="#234b40", outline="#193b33", width=2)
    draw.line(((222, 33), (322, 33), (331, 36)), fill="#527465", width=3, joint="curve")
    for x in (235, 272, 308):
        ellipse(draw, x, 43, 3.4, 3.4, "#bbc8bb", outline="#81998c", width=1)
    return stamp


KNIFE = knife_stamp()


def cut_vegetables(t):
    image = BOARD.copy()
    draw = ImageDraw.Draw(image)
    cut_times = (2.45, 3.85, 5.25, 6.65)
    completed = sum(t >= cut for cut in cut_times)
    boundaries = (275, *CUTS[:completed], 686)
    for i, (start, end) in enumerate(zip(boundaries, boundaries[1:])):
        split = 0
        if i < completed or completed == len(CUTS):
            split = ease((t - cut_times[min(i, len(CUTS) - 1)]) / 0.34)
        dx = (1 if i % 2 else -1) * (3 + i * 2) * split
        dy = (-26 + i * 13) * split
        zucchini(draw, start, end, dx, dy)
    if 1.35 < t < 8.5:
        if completed == len(CUTS):
            cut_position = CUTS[-1]
        elif completed:
            move = ease((t - cut_times[completed - 1] - 0.22) / 0.82)
            cut_position = lerp(CUTS[completed - 1], CUTS[completed], move)
        else:
            cut_position = CUTS[0]
        press = max(ease(1 - abs(t - cut) / 0.37) for cut in cut_times)
        off_board = 1 - ease((t - 1.35) / 0.60) + ease((t - 7.15) / 1.07)
        # Lower the same blade to the cut line, then lift it before the next cut.
        lift = 1 - press
        utensil(image, KNIFE, CUT_CENTER_X + 720 * off_board, cut_board_y(cut_position) - 43 * lift,
                11 * lift, pivot=(150, 76))
    return image


def pan():
    image = TABLETOP.copy()
    draw = ImageDraw.Draw(image)
    draw.rounded_rectangle((610, 234, 830, 284), 22, fill="#cabba3")
    draw.rounded_rectangle((609, 221, 825, 272), 22, fill="#25483d")
    draw.rounded_rectangle((630, 226, 816, 242), 8, fill="#3d6858")
    draw.rounded_rectangle((788, 238, 810, 254), 8, fill="#e4d8bf")
    ellipse(draw, 466, 264, 183, 169, "#cbbca5")
    ellipse(draw, 458, 250, 184, 166, "#264c41")
    ellipse(draw, 458, 247, 177, 159, "#719186")
    ellipse(draw, 458, 248, 168, 151, "#31483c")
    ellipse(draw, 458, 253, 153, 136, "#40584b")
    draw.arc((299, 109, 617, 386), 185, 318, fill="#516b5a", width=3)
    for x, y, r in ((385, 308, 3), (428, 165, 2), (469, 223, 3), (511, 172, 3),
                    (559, 316, 2), (390, 227, 3), (488, 338, 2), (585, 226, 3)):
        ellipse(draw, x, y, r, r, "#63755b")
    return image


PAN = pan()


def spatula_stamp():
    stamp = Image.new("RGBA", (273, 111))
    draw = ImageDraw.Draw(stamp)
    draw.rounded_rectangle((77, 45, 269, 68), 10, fill="#263b33")
    draw.rounded_rectangle((110, 46, 264, 58), 6, fill="#508273")
    draw.rounded_rectangle((8, 17, 109, 96), 13, fill="#788f85")
    draw.rounded_rectangle((8, 12, 109, 89), 13, fill="#b7c6be", outline="#e4e8da", width=3)
    for y in (32, 49, 66):
        draw.rounded_rectangle((26, y, 81, y + 6), 3, fill="#566e63")
    return stamp


SPATULA = spatula_stamp()
PAN_PIECES = [(-84, -48), (-53, -70), (-14, -64), (29, -71), (64, -55), (89, -30),
              (-96, 6), (-61, 30), (-12, 31), (32, 36), (66, 19), (102, 27),
              (-66, 68), (-19, 72), (30, 72), (76, 57)]


def stir_turn_vegetables(t):
    image = PAN.copy()
    draw = ImageDraw.Draw(image)
    phase = max(0, min(3, (t - 1.62) / 2.15))
    position = phase % 1
    stroke = ease((position - 0.16) / 0.49)
    lift = math.sin(math.pi * stroke)
    active_group = int(phase)
    x = lerp(551, 393, stroke)
    y = 303 - 30 * active_group - lift * 44
    if 1.3 < t < 8.5:
        if phase == 3:
            x, y = 551, 213
        recover = ease((position - 0.65) / 0.35)
        x = lerp(x, 551, recover)
        y -= recover * 30
        enter = ease((t - 1.3) / 0.52) * (1 - ease((t - 8) / 0.5))
        utensil(image, SPATULA, x + (1 - enter) * 300, y + (1 - enter) * 113, -35 + lift * 30)
    pieces = []
    for i, (dx, dy) in enumerate(PAN_PIECES):
        group = 2 if dy < -42 else 1 if dy < 18 else 0
        moved = 1 if group < active_group else stroke if group == active_group else 0
        raised = lift if group == active_group else 0
        x = 458 + lerp(dx, -dx * 0.86 + 8, moved)
        y = 250 + dy - raised * 48
        tilt = max(0.22, abs(math.cos(math.pi * moved)))
        kind = ("carrot", "broccoli", "cucumber")[i % 3]
        pieces.append((raised, y, x, 21 + i % 3 * 2, kind, i * 0.93 + moved * 1.6, tilt, moved > 0.5))
    for raised, y, x, radius, kind, turn, tilt, reverse in sorted(pieces):
        vegetable(draw, x, y, radius, kind, turn, lift=raised, tilt=tilt, reverse=reverse)
    return image


CLIPS = {
    "beat-egg": (beat_egg, {
        "th": ("เตรียมไข่ที่ตอกไว้ในชาม", "ตีไข่ให้ไข่แดงและไข่ขาวเข้ากัน", "ไข่ที่ตีแล้วมีสีสม่ำเสมอ"),
        "en": ("Start with eggs in a bowl.", "Whisk to combine the yolks and whites.", "The beaten eggs are evenly mixed."),
    }),
    "toss-vegetables": (toss_vegetables, {
        "th": ("เตรียมผักสลัดในชาม", "ตักผักจากข้างชามขึ้นมาคลุกตรงกลาง", "ผักคลุกเข้ากันทั่วชาม"),
        "en": ("Start with salad vegetables in a bowl.", "Lift the vegetables from the sides and toss them toward the center.",
               "The vegetables are mixed throughout the bowl."),
    }),
    "cut-vegetables": (cut_vegetables, {
        "th": ("วางผักบนเขียง", "หั่นผักเป็นชิ้นพอดีคำ", "ผักหั่นเป็นชิ้นพร้อมใช้"),
        "en": ("Place the vegetables on a cutting board.", "Cut the vegetables into bite-size pieces.",
               "The pieces are ready for the next step."),
    }),
    "stir-turn-vegetables": (stir_turn_vegetables, {
        "th": ("เริ่มจากผักที่หั่นไว้ในกระทะ", "สอดตะหลิวใต้ชิ้นผัก แล้วยกกลับด้าน", "ทำซ้ำจนกลับชิ้นผักทั่วกระทะ"),
        "en": ("Start with pieces of vegetables in the pan.", "Slide the spatula under the vegetables and turn them over.",
               "Turn the pieces throughout the pan."),
    }),
}


def encode(stem, frame):
    command = ["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pixel_format", "rgb24", "-video_size",
               f"{SIZE[0]}x{SIZE[1]}", "-framerate", str(FPS), "-i", "pipe:0", "-an", "-c:v", "libx264",
               "-preset", "fast", "-crf", "23", "-pix_fmt", "yuv420p", "-movflags", "+faststart",
               str(ASSETS / f"{stem}.mp4")]
    with subprocess.Popen(command, stdin=subprocess.PIPE) as process:
        for index in range(FPS * DURATION):
            process.stdin.write(frame(index / FPS).tobytes())
        process.stdin.close()
        if process.wait():
            raise subprocess.CalledProcessError(process.returncode, command)


def write_captions(stem, tracks):
    times = ("00:00.000", "00:01.500", "00:08.500", "00:11.000")
    for language, captions in tracks.items():
        cues = [f"{start} --> {end}\n{line}" for start, end, line in zip(times[:-1], times[1:], captions, strict=True)]
        assert len(cues) == len(times) - 1 == len(captions)
        (ASSETS / f"{stem}.{language}.vtt").write_text("WEBVTT\n\n" + "\n\n".join(cues) + "\n", encoding="utf-8", newline="\n")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("stems", nargs="*", metavar="STEM", help="Render selected clip stems; defaults to all four.")
    args = parser.parse_args()
    for stem in args.stems or CLIPS:
        if stem not in CLIPS:
            parser.error(f"unknown clip stem: {stem}")
        frame, captions = CLIPS[stem]
        encode(stem, frame)
        write_captions(stem, captions)
        print(f"Rendered {stem} ({DURATION}s) with Thai and English captions", flush=True)


if __name__ == "__main__":
    main()
