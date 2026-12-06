"""Kiểm thử trang thật bằng Chrome headless và dữ liệu trình duyệt mới."""

import asyncio
import csv
import io
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

from playwright.async_api import async_playwright, expect

ROOT = Path(__file__).resolve().parent
BASE = 'http://127.0.0.1:8765'
ARTIFACTS = ROOT / 'test_screenshots_tap2'
TITLE = 'Tập kiểm thử · Bóng tối sau màn hình'


def server_ready():
    try:
        with urllib.request.urlopen(BASE, timeout=1) as response:
            return response.status == 200
    except (OSError, urllib.error.URLError):
        return False


async def run_tests():
    ARTIFACTS.mkdir(exist_ok=True)
    errors = []
    async with async_playwright() as playwright:
        browser = await playwright.chromium.launch(channel='chrome', headless=True, args=[
            '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
            '--disable-backgrounding-occluded-windows',
        ])
        context = await browser.new_context(viewport={'width': 1360, 'height': 900})

        async def open_page(path, **options):
            page = await context.new_page()
            page.on('pageerror', lambda error: errors.append(str(error)))
            page.on('console', lambda msg: errors.append(msg.text) if msg.type == 'error' else None)
            if options:
                await page.set_viewport_size(options)
            await page.goto(BASE + path)
            return page

        static = await open_page('/')
        await static.locator('#episode').select_option('tap-2')
        await static.locator('#grade').select_option('10')
        await static.locator('#start').click()
        await expect(static.locator('video')).to_have_js_property('videoWidth', 1080)
        await expect(static.locator('video')).to_have_js_property('videoHeight', 1920)
        await expect(static.locator('.screen')).to_have_class('screen portrait')
        await expect(static.locator('[data-mid=B]')).to_have_text('B · Tìm người lớn giúp đỡ')
        await static.close()
        admin = await open_page('/admin.html')
        view_ab = await open_page('/')
        view_aa = await open_page('/', width=393, height=852)
        view_bb = await open_page('/')
        viewers = [view_ab, view_aa, view_bb]

        await expect(admin.get_by_role('button', name='Đăng video')).to_be_hidden()
        await admin.get_by_label('Mã PIN bản thử').fill('1111')
        await admin.get_by_role('button', name='Đăng nhập').click()
        await expect(admin.locator('#admin-status')).to_contain_text('chưa đúng')
        await admin.get_by_label('Mã PIN bản thử').fill('2026')
        await admin.get_by_role('button', name='Đăng nhập').click()
        await expect(admin.locator('#total')).to_have_text('0')

        await admin.get_by_label('Tên tập phim').fill(TITLE)
        await admin.locator('input[name=video]').set_input_files(ROOT / 'videos' / 'tap2.mp4')
        await admin.get_by_label('Bắt đầu cảnh B (giây)').fill('46')
        await admin.get_by_role('button', name='Đăng video').click()
        await expect(admin.locator('#publish-status')).to_contain_text('nằm trong thời lượng video')
        await admin.get_by_label('Bắt đầu cảnh B (giây)').fill('30')
        await admin.get_by_role('button', name='Đăng video').click()
        await expect(admin.locator('#publish-status')).to_contain_text('Đã đăng')
        await expect(admin.locator('#published-videos')).to_contain_text(TITLE)
        await admin.screenshot(path=ARTIFACTS / '01-dang-video.png')
        for viewer in viewers:
            await expect(viewer.locator('option', has_text=TITLE)).to_have_count(1)
        print('Đã tải đúng MP4 từ admin và thấy tập mới ở cả ba trang xem đang mở.', flush=True)

        async def play_case(view, grade, middle, final, reason=None):
            await view.locator('#episode').select_option(label=TITLE)
            await view.locator('#grade').select_option(str(grade))
            await view.get_by_role('button', name='Bắt đầu xem').click()
            video = view.locator('video')
            await expect(video).to_have_js_property('duration', 45, timeout=10000)
            await expect(video).to_have_js_property('controls', False)
            # Thử tua qua điểm quyết định: trình xem phải đưa về phần đã xem.
            await video.evaluate('(v) => { v.currentTime = 29; }')
            await view.wait_for_function("document.querySelector('video').currentTime < 15")
            if await video.evaluate('(v) => v.paused'):
                await view.locator('#toggle').click()
            await expect(view.locator('#mid')).to_be_visible(timeout=25000)
            await expect(video).to_have_js_property('paused', True)
            await view.wait_for_function("Math.abs(document.querySelector('video').currentTime - 15) < .05")
            await expect(view.locator('[data-mid]')).to_have_count(2)
            await expect(view.locator('#timer')).to_have_text('1', timeout=3500)
            if grade == 8:
                await view.screenshot(path=ARTIFACTS / '02-dung-giua-phim.png')
            await view.locator(f'[data-mid="{middle}"]').click()
            if middle == 'B':
                await view.wait_for_function("document.querySelector('video').currentTime >= 30")
                assert await video.evaluate('(v) => v.currentTime < 32')
                await view.screenshot(path=ARTIFACTS / '03-nhay-canh-b.png')
            else:
                assert await video.evaluate('(v) => v.currentTime >= 15 && v.currentTime < 20')
            await expect(view.locator('#final-form')).to_be_visible(timeout=40000)
            await expect(video).to_have_js_property('ended', True)
            await view.locator(f'input[name=final][value="{final}"]').check()
            if final == 'A':
                await expect(view.locator('#reasons input')).to_have_count(4)
                await view.get_by_role('button', name='Gửi kết quả').click()
                await expect(view.locator('#reasons input:invalid')).to_have_count(4)
                await expect(view.locator('#done')).to_be_hidden()
                await view.locator(f'input[name=reason][value="{reason}"]').check()
                await view.screenshot(path=ARTIFACTS / '04-ly-do-tren-dien-thoai.png', full_page=True)
            else:
                await expect(view.locator('#reasons')).to_be_hidden()
            await view.get_by_role('button', name='Gửi kết quả').click()
            await expect(view.locator('#done')).to_be_visible()

        await asyncio.gather(
            play_case(view_ab, 8, 'A', 'B'),
            play_case(view_aa, 9, 'A', 'A', 'retaliation'),
            play_case(view_bb, 12, 'B', 'B'),
        )
        await expect(admin.locator('#total')).to_have_text('3')
        await expect(admin.locator('#rows tr')).to_have_count(3)
        await expect(admin.locator('#rows')).to_contain_text(TITLE)
        await admin.locator('#filter').select_option(label=TITLE)
        await expect(admin.locator('#total')).to_have_text('3')
        await expect(admin.locator('#switch-rate')).to_have_text('50%')
        await expect(admin.locator('#mid-rate')).to_have_text('A 66,7% / B 33,3%')
        await expect(admin.locator('#final-rate')).to_have_text('A 33,3% / B 66,7%')
        for selector, expected in (
            ('#choice-chart', [[2, 1], [1, 2]]),
            ('#reason-chart', [[1, 0, 0, 0]]),
        ):
            canvas = admin.locator(selector)
            await expect(canvas).to_be_visible()
            actual = await canvas.evaluate('(canvas) => Chart.getChart(canvas).data.datasets.map(set => set.data)')
            assert actual == expected, (selector, actual, expected)
        await admin.screenshot(path=ARTIFACTS / '05-thong-ke-va-phan-hoi.png', full_page=True)

        await admin.locator('#filter').select_option('tap-1')
        await expect(admin.locator('#total')).to_have_text('0')
        async with admin.expect_download() as download_info:
            await admin.get_by_role('button', name='Xuất tất cả CSV').click()
        result = await download_info.value
        payload = (await result.path()).read_bytes()
        assert payload.startswith(b'\xef\xbb\xbf')
        rows = list(csv.DictReader(io.StringIO(payload.decode('utf-8-sig'))))
        assert {(r['mid_choice'], r['final_choice']) for r in rows} == {('A', 'A'), ('A', 'B'), ('B', 'B')}
        assert len(rows) == 3 and len({r['session_id'] for r in rows}) == 3
        assert len({r['video_id'] for r in rows}) == 1
        assert next(r for r in rows if r['final_choice'] == 'A')['silent_reason_label'] == 'Sợ bị trả thù, cô lập'
        await result.save_as(ARTIFACTS / 'phan-hoi-kiem-thu.csv')

        await admin.get_by_label('Tên tập phim').fill('Tập đăng bằng đường dẫn')
        await admin.get_by_label('Nguồn video').select_option('link')
        await admin.get_by_role('textbox', name='Link MP4', exact=True).fill('./videos/tap1.mp4')
        await admin.get_by_role('button', name='Đăng video').click()
        await expect(admin.locator('#publish-status')).to_contain_text('Đã đăng')
        await expect(view_ab.locator('option', has_text='Tập đăng bằng đường dẫn')).to_have_count(1)
        await admin.get_by_role('button', name='Thoát').click()
        await expect(admin.get_by_role('button', name='Đăng video')).to_be_hidden()
        assert not errors, errors
        print('Đạt: PIN, upload, link MP4, dừng 15s, nhảy 30s, kết thúc 45s, 3 phản hồi, 2 biểu đồ, CSV BOM, đăng xuất. Console: 0 lỗi.', flush=True)
        await browser.close()


if __name__ == '__main__':
    server = None
    try:
        if not server_ready():
            server = subprocess.Popen([sys.executable, str(ROOT / 'preview.py')], cwd=ROOT,
                                      stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            for _ in range(20):
                if server_ready():
                    break
                time.sleep(.25)
            else:
                raise RuntimeError('Không mở được máy chủ cục bộ.')
        asyncio.run(run_tests())
    finally:
        if server is not None:
            server.terminate()
            server.wait(timeout=10)
