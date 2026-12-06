"""Tạo phim hoạt hình 45 giây. Cần Pillow, NumPy và FFmpeg."""

import math
import subprocess
import tempfile
import wave
from functools import lru_cache
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

WIDTH, HEIGHT, FPS, DURATION = 1280, 720, 30, 45
ROOT = Path(__file__).resolve().parent
WHITE, RED, BLUE, GREEN = '#eadfce', '#aa534b', '#4c7e96', '#4e826b'
INK = '#161923'
FONT_DIRS = [Path('C:/Windows/Fonts'), Path('/usr/share/fonts/truetype/dejavu')]


@lru_cache
def font(size, bold=False):
    names = ('segoeuib.ttf', 'DejaVuSans-Bold.ttf') if bold else ('segoeui.ttf', 'DejaVuSans.ttf')
    for directory, name in zip(FONT_DIRS, names):
        if (directory / name).is_file():
            return ImageFont.truetype(str(directory / name), size)
    return ImageFont.load_default()


def corridor(warm):
    image = Image.new('RGB', (WIDTH, HEIGHT), '#2e4051' if not warm else '#67796f')
    d = ImageDraw.Draw(image)
    d.polygon([(0, 0), (1280, 0), (781, 231), (503, 231)], fill='#333b4d' if not warm else '#827e6a')
    d.polygon([(0, 720), (1280, 720), (781, 352), (503, 352)], fill='#3e5663' if not warm else '#809288')
    d.polygon([(0, 0), (503, 231), (503, 352), (0, 720)], fill='#536777' if not warm else '#a5b4a2')
    d.polygon([(1280, 0), (781, 231), (781, 352), (1280, 720)], fill='#384b5c' if not warm else '#848c77')
    d.rectangle((503, 231, 781, 352), fill='#647480' if not warm else '#b5b49b')
    d.rectangle((599, 245, 680, 350), fill='#374656' if not warm else '#657c74')
    d.line((639, 247, 639, 350), fill='#acabad', width=2)
    for x in (38, 252, 428, 858, 1039, 1242):
        d.line((x, 720, 641, 308), fill='#657985' if not warm else '#a1aea2', width=2)
    for y in (371, 392, 426, 480, 554, 661):
        edge = int((y - 352) * 1.35)
        d.line((max(0, 503 - edge), y, min(1279, 781 + edge), y), fill='#617581' if not warm else '#9faf9d', width=2)
    for a, b in ((38, 205), (246, 350), (382, 440)):
        top = lambda x: 48 + x * .39
        bottom = lambda x: 458 - x * .32
        pane = [(a, top(a)), (b, top(b)), (b, bottom(b)), (a, bottom(a))]
        d.polygon(pane, fill='#8fbfc8' if not warm else '#e6d6a2', outline='#263949', width=6)
        m = (a + b) / 2
        d.line((m, top(m), m, bottom(m)), fill='#536d79' if not warm else '#a6a58e', width=4)
    for a, b in ((1090, 1240), (948, 1040), (845, 903)):
        d.polygon([(a, 190 - (a - 845) * .20), (b, 190 - (b - 845) * .20),
                   (b, 380 + (b - 781) * .67), (a, 380 + (a - 781) * .67)],
                  fill='#253949' if not warm else '#566f64', outline='#718695', width=6)
        d.ellipse((a + 10, 325, a + 17, 332), fill='#dbbd7d')
    light = Image.new('RGBA', image.size)
    glow = ImageDraw.Draw(light)
    for shift in (0, 100, 205):
        glow.polygon([(41 + shift, 443 - shift * .29), (205 + shift * .72, 396 - shift * .12),
                      (790 + shift, 694 - shift * .29), (486 + shift, 679 - shift * .21)],
                     fill=(246, 215, 145, 46 if warm else 19))
    return Image.alpha_composite(image.convert('RGBA'), light).convert('RGB')


def limb(draw, points, color, width):
    draw.line(points, fill=INK, width=width + 5, joint='curve')
    draw.line(points, fill=color, width=width, joint='curve')
    for x, y in points[1:]:
        radius = width / 2
        draw.ellipse((x - radius, y - radius, x + radius, y + radius), fill=color)


def person(d, x, y, scale, shirt, t, pose='idle', facing=1):
    s = scale
    down = 53 if pose == 'crouch' else 0
    stride = math.sin(t * 11) * 23 if pose == 'walk' else 0
    bob = abs(stride) * .12
    lean = 16 if pose == 'fear' else (-12 if pose == 'reach' else 0)
    p = lambda a, b: (x + a * s * facing, y + (b + down - bob) * s)
    d.ellipse((x - 48*s, y - 10*s, x + 65*s, y + 10*s), fill='#293b46')
    hip = p(0, -79)
    feet = [(-18 + stride, -down), (19 - stride, -down)]
    for side, (foot, end) in zip((-1, 1), feet):
        knee = (side * (34 if down else 15) + stride * .25, -43)
        limb(d, [hip, p(*knee), p(foot, end)], '#344054', max(5, int(12*s)))
        limb(d, [p(foot, end), p(foot + 8, end)], '#252531', max(4, int(9*s)))
    shoulder = p(lean, -135)
    limb(d, [hip, shoulder], shirt, max(13, int(27*s)))
    elbows = [(-28 - stride * .45, -108), (25 + stride * .35, -108)]
    hands = [(-19 - stride * .65, -83), (19 + stride * .65, -83)]
    if pose in ('reach', 'stop', 'point'):
        elbows[1] = (41, -138)
        hands[1] = (67, -159 if pose == 'stop' else -126)
    if pose in ('fear', 'crouch'):
        elbows, hands = [(-28, -105), (27, -108)], [(-7, -132), (11, -129)]
    for (ex, ey), hand in zip(elbows, hands):
        limb(d, [shoulder, p(ex, ey), p(*hand)], shirt, max(5, int(9*s)))
        hx, hy = p(*hand)
        d.ellipse((hx - 5*s, hy - 5*s, hx + 5*s, hy + 5*s), fill='#d8c1a6')
    cx, cy = p(lean + 4, -172)
    r = 28*s
    d.ellipse((cx - r, cy - r, cx + r, cy + r), fill='#d7c0a5', outline=INK, width=max(2, int(4*s)))
    d.arc((cx-r, cy-r, cx+r, cy+r), 175, 350, fill='#292934', width=max(4, int(8*s)))
    anxious = pose in ('fear', 'crouch', 'hesitate')
    blink = t % 4.7 > 4.53 and not anxious
    for eye in (-8, 9):
        ex = cx + (eye + 4*facing) * s
        ey = cy - 2*s
        d.ellipse((ex - 4*s, ey - (5 if anxious else 3)*s, ex + 4*s, ey + (5 if anxious else 3)*s), fill='#fff8e7')
        d.line((ex-5*s, ey-8*s, ex+4*s, ey-(10 if anxious else 7)*s), fill=INK, width=max(1, int(2*s)))
        if blink:
            d.line((ex-4*s, ey, ex+4*s, ey), fill=INK, width=max(1, int(2*s)))
        else:
            d.ellipse((ex-1.7*s+facing*s, ey-2.5*s, ex+1.7*s+facing*s, ey+2.5*s), fill=INK)
    d.arc((cx-6*s, cy+9*s, cx+12*s, cy+19*s), 200 if anxious else 12,
          342 if anxious else 151, fill=INK, width=max(1, int(2*s)))


def bag(d, x, y, scale=1):
    d.arc((x-11*scale, y-12*scale, x+11*scale, y+8*scale), 180, 360, fill='#d6a76e', width=4)
    d.rounded_rectangle((x-24*scale, y, x+24*scale, y+36*scale), radius=7, fill='#b6834e', outline=INK, width=3)
    d.line((x-16*scale, y+13*scale, x+16*scale, y+13*scale), fill='#dfad76', width=3)


def bubble(d, x, y, text, anchor):
    face = font(23, True)
    w = int(d.textlength(text, font=face)) + 34
    x = max(40, min(WIDTH-w-40, x))
    d.polygon([(x+26, y+41), (x+49, y+41), anchor], fill='#faf0dc')
    d.rounded_rectangle((x, y, x+w, y+48), 13, fill='#faf0dc')
    d.text((x+17, y+7), text, font=face, fill=INK)


def scene(t, cool, warm, vignette):
    positive = t >= 30
    image = (warm if positive else cool).copy()
    d = ImageDraw.Draw(image)
    cue = None
    if t < 15:
        victim = min(510, 174 + t * 63)
        person(d, 319, 480, .69, BLUE, t, 'hesitate')
        for x, y, s in ((734, 482, .84), (830, 510, .92), (664, 538, 1.08)):
            person(d, x, y, s, RED, t, 'reach' if t > 7.5 and x == 664 else 'idle', -1)
        shove = 22*math.sin(min(1, max(0, (t-7.5)*2)) * math.pi)
        person(d, victim-shove, 563, 1.18, WHITE, t, 'walk' if t < 5 else ('fear' if t > 7.5 else 'idle'))
        bag(d, victim-37 if t < 8.5 else 608, 456 if t < 8.5 else 420)
        if 5.2 < t < 7.4:
            cue = (674, 221, 'Đứng lại!', (669, 320))
        elif 8.9 < t < 11.4:
            cue = (425, 225, 'Trả cặp cho mình…', (525, 343))
        if t >= 12:
            ease = min(1, (t-12)/2.6)
            focal = (432, 369)
            ratio = 1 + 1.75*ease
            w, h = WIDTH / ratio, HEIGHT / ratio
            left = max(0, min(WIDTH-w, focal[0]-w/2))
            top = max(0, min(HEIGHT-h, focal[1]-h/2))
            image = image.crop((left, top, left+w, top+h)).resize((WIDTH, HEIGHT), Image.Resampling.BICUBIC)
        subtitle = ('Giờ ra chơi. An đi dọc hành lang.' if t < 5 else
                    'Ba bạn chặn đường, xô An và giật lấy chiếc cặp.' if t < 12 else
                    'Minh nhìn thấy mọi chuyện. Cậu sẽ làm gì?')
    elif t < 23:
        if t < 19:
            for x, y, s in ((767, 475, .83), (839, 521, 1.02), (680, 569, 1.1)):
                person(d, x, y, s, RED, t, 'reach' if x == 680 else 'idle', -1)
            person(d, 528-10*math.sin(t*5), 594, 1.12, WHITE, t, 'fear')
            bag(d, 654, 588)
            subtitle = 'Ngày hôm sau, nhóm bạn lại chặn An ở hành lang.'
        else:
            person(d, 907, 601, 1.45, WHITE, t, 'crouch', -1)
            bag(d, 1002, 579, 1.15)
            subtitle = 'An ngồi một mình, lo sợ chuyện này sẽ tiếp diễn.'
        image = Image.blend(image, Image.new('RGB', image.size, '#111623'), min(.57, .24+(t-15)*.047))
    elif t < 25:
        for x in range(0, WIDTH, 2):
            if (x+int(t*270)) % 73 < 25:
                d.line((x, 160, x-160, 510), fill='#587c86', width=2)
        image = Image.blend(image, Image.new('RGB', image.size, '#111623'), .52)
        subtitle = ''
    elif t < 30:
        person(d, 925, 553, 1.22, GREEN, t, 'idle', -1)
        person(d, min(768, 378+(t-25)*112), 563, 1.11, BLUE, t, 'walk' if t < 28.45 else 'point')
        if t >= 28.4:
            cue = (603, 211, 'Thầy ơi, bạn An đang gặp nguy hiểm!', (784, 338))
        subtitle = 'Minh quay lại và đi tìm thầy giáo để nhờ giúp đỡ.'
    else:
        for x, y, s in ((753, 473, .82), (858, 491, .88), (977, 520, .98)):
            person(d, x + min(55, max(0, (t-33)*18)), y, s, RED, t, 'walk' if 33 < t < 37 else 'idle', -1)
        person(d, 674 if t < 37 else 704, 583, 1.48, GREEN, t, 'stop' if t < 35 else 'idle')
        person(d, 413, 552, 1.00, BLUE, t, 'idle')
        person(d, 530, 618, 1.19, WHITE, t, 'fear' if t < 34 else 'idle')
        bag(d, 571, 564 if t > 37 else 605)
        if t > 36:
            person(d, 271+min(67, (t-36)*21), 556, .92, '#a28366', t, 'walk' if t < 39 else 'idle')
            person(d, 385, 625, 1.08, '#7977a1', t, 'idle')
        if 31.5 < t < 34.5:
            cue = (597, 186, 'Dừng lại. An, em qua đây với thầy.', (688, 329))
        elif 38 < t < 41.5:
            cue = (300, 234, 'Bọn mình ở đây cùng bạn.', (433, 355))
        subtitle = ('Thầy giáo đến kịp thời và đưa An ra khỏi tình huống.' if t < 36 else
                    'Các bạn cùng lớp ở lại bên An.' if t < 42 else
                    'Nếu thấy ai bị bắt nạt, hãy tìm một người lớn đáng tin cậy.')

    image.paste(Image.new('RGB', image.size, '#11131f'), (0, 0), vignette)
    d = ImageDraw.Draw(image)
    d.rectangle((0, 0, WIDTH, 30), fill='#0a0e18')
    d.rectangle((0, 690, WIDTH, HEIGHT), fill='#0a0e18')
    if cue:
        bubble(d, *cue)
    badge = ('NẾU CHỌN IM LẶNG…' if 15 <= t < 23 else
             'NẾU BẠN DÁM LÊN TIẾNG…' if 25 <= t < 30 else
             'KẾT QUẢ KHI BÁO GIÁO VIÊN' if positive else '')
    if badge:
        w = d.textlength(badge, font=font(23, True)) + 35
        d.rounded_rectangle((54, 51, 54+w, 94), 10, fill='#254c47' if positive else '#593c47')
        d.text((71, 57), badge, font=font(23, True), fill='#fff4e2')
    if 23 <= t < 25:
        for x in (581, 650):
            d.polygon([(x, 295), (x+52, 260), (x+52, 330)], fill='#f7d79c')
        d.text((640, 409), 'NHƯNG NẾU BẠN DÁM LÊN TIẾNG…', anchor='mm', font=font(42, True), fill='#fff1db')
    if subtitle:
        w = d.textlength(subtitle, font=font(27, True)) + 52
        d.rounded_rectangle((640-w/2, 628, 640+w/2, 677), 10, fill='#101722')
        d.text((640, 652), subtitle, anchor='mm', font=font(27, True), fill='#fcf3df')
    return image


def soundtrack(path):
    rate = 48000
    t = np.arange(rate * DURATION) / rate
    minor = sum(np.sin(2*np.pi*f*t) for f in (110, 130.81, 164.81)) * .019
    major = sum(np.sin(2*np.pi*f*t) for f in (130.81, 164.81, 196, 261.63)) * .021
    blend = np.clip((t-29.9)*3, 0, 1)
    samples = ((1-blend)*minor + blend*major) * (.72+.28*np.sin(t*1.7)**2)
    for beat, freq, volume in [(5.4, 100, .09), (7.55, 76, .16), (8.6, 140, .10),
                               (15, 190, .13), (23, 730, .11), (23.24, 510, .13),
                               (25, 440, .08), (30, 392, .13), (30.3, 523.25, .11),
                               (36, 659.25, .09), (42, 523.25, .08)]:
        offset = int(beat*rate)
        n = min(int(rate*.65), len(samples)-offset)
        delta = np.arange(n)/rate
        attack = np.minimum(1, delta*200)
        samples[offset:offset+n] += np.sin(2*np.pi*freq*delta) * np.exp(-delta*7) * attack * volume
    samples *= np.minimum(1, t*2) * np.clip((DURATION-t)*1.5, 0, 1)
    with wave.open(str(path), 'wb') as output:
        output.setparams((1, 2, rate, 0, 'NONE', 'not compressed'))
        output.writeframes((np.clip(samples, -1, 1)*32767).astype('<i2').tobytes())


def main():
    folder = ROOT / 'videos'
    folder.mkdir(exist_ok=True)
    output = folder / 'tap1.mp4'
    estimate = folder / 'tap1.rendering.mp4'
    x = np.linspace(-1, 1, WIDTH)[None, :]
    y = np.linspace(-1, 1, HEIGHT)[:, None]
    vmax = Image.fromarray((np.clip(x*x+y*y-.53, 0, 1)*105).astype('uint8'))
    cool, warm = corridor(False), corridor(True)
    with tempfile.TemporaryDirectory() as scratch:
        music = Path(scratch) / 'music.wav'
        soundtrack(music)
        command = ['ffmpeg', '-y', '-v', 'error', '-f', 'rawvideo', '-pixel_format', 'rgb24',
                   '-video_size', f'{WIDTH}x{HEIGHT}', '-framerate', str(FPS), '-i', 'pipe:0',
                   '-i', str(music), '-c:v', 'libx264', '-preset', 'fast', '-crf', '20',
                   '-pix_fmt', 'yuv420p', '-g', str(FPS), '-c:a', 'aac', '-b:a', '128k',
                   '-movflags', '+faststart', '-t', str(DURATION), str(estimate)]
        with subprocess.Popen(command, stdin=subprocess.PIPE) as encoder:
            for frame in range(FPS*DURATION):
                encoder.stdin.write(scene(frame/FPS, cool, warm, vmax).tobytes())
            encoder.stdin.close()
            if encoder.wait() != 0:
                raise RuntimeError('FFmpeg không tạo được video.')
    estimate.replace(output)
    print(output)


if __name__ == '__main__':
    main()
