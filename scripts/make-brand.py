# 產生 favicon 全套與 OG 社群分享圖（需要 Python + Playwright + Pillow）
# 用法：python scripts/make-brand.py
# 來源：public/favicon.svg；輸出到 public/
import pathlib
from io import BytesIO

from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parent.parent
PUB = ROOT / 'public'
SVG = (PUB / 'favicon.svg').read_text(encoding='utf-8')

OG_HTML = """<!doctype html><html><head><meta charset="utf-8">
<link href="https://fonts.googleapis.com/css2?family=Noto+Serif+TC:wght@700;900&family=Noto+Sans+TC:wght@500;700&display=swap" rel="stylesheet">
<style>
body{margin:0;width:1200px;height:630px;overflow:hidden;position:relative;font-family:'Noto Sans TC';
 background:radial-gradient(700px 420px at 92% -5%,rgba(165,130,47,.28),transparent 62%),radial-gradient(600px 400px at -5% 110%,rgba(107,29,42,.12),transparent 60%),#f6f1e6}
.top{position:absolute;left:72px;right:72px;top:46px;border-bottom:5px double #6b1d2a;padding-bottom:18px;display:flex;align-items:center;gap:18px}
.top svg{width:78px;height:78px}.top b{font:900 42px 'Noto Serif TC';color:#6b1d2a}
.top span{margin-left:auto;font:700 22px 'Noto Sans TC';color:#7d5f1c;letter-spacing:.14em}
h1{position:absolute;left:72px;top:182px;margin:0;font:900 60px/1.28 'Noto Serif TC';color:#2b261d}
h1 em{font-style:normal;color:#6b1d2a}
p{position:absolute;left:72px;top:372px;margin:0;font:500 27px/1.6 'Noto Sans TC';color:#5a5244}
.chips{position:absolute;left:72px;bottom:58px;display:flex;gap:14px}
.chips div{background:#6b1d2a;color:#fff8ec;font:700 25px 'Noto Sans TC';padding:12px 22px;border-radius:14px}
.chips div.g{background:#a5822f}
.big{position:absolute;right:70px;top:300px;width:220px;height:220px;opacity:.96;filter:drop-shadow(0 18px 30px rgba(58,50,40,.25))}
</style></head><body>
<div class="top">__SVG__<b>領域共備GO</b><span>GEMINI 技能</span></div>
<h1>會議紀錄改用<em>自己的 Gemini</em><br>照片描述＋總結一次完成</h1>
<p>教師社群備課・觀課・議課紀錄，免費匯出 Word／PDF</p>
<div class="big">__SVG__</div>
<div class="chips"><div>不受每日次數限制</div><div class="g">版面和原網站一模一樣</div><div>免費下載</div></div>
</body></html>"""


def main():
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        pg = b.new_page(viewport={'width': 512, 'height': 512})
        pg.set_content(f'<html><body style="margin:0;background:transparent">{SVG}</body></html>')
        pg.locator('svg').evaluate("e=>{e.setAttribute('width',512);e.setAttribute('height',512)}")
        png = pg.locator('svg').screenshot(omit_background=True)
        base = Image.open(BytesIO(png)).convert('RGBA')

        for size, name in [(32, 'favicon-32.png'), (180, 'apple-touch-icon.png'), (192, 'icon-192.png'), (512, 'icon-512.png')]:
            img = base.resize((size, size), Image.LANCZOS)
            if name == 'apple-touch-icon.png':  # iOS 不吃透明，墊底色
                bg = Image.new('RGBA', img.size, '#6b1d2a'); bg.alpha_composite(img); img = bg
            img.save(PUB / name)
        # 舊檔名 icon.png 保留（網站內 <img> 用）
        base.resize((192, 192), Image.LANCZOS).save(PUB / 'icon.png')
        # maskable：圖示縮到 80% 放在滿版底色上（安全區）
        m = Image.new('RGBA', (512, 512), '#6b1d2a')
        inner = base.resize((410, 410), Image.LANCZOS)
        m.alpha_composite(inner, (51, 51)); m.save(PUB / 'icon-maskable-512.png')
        base.save(PUB / 'favicon.ico', sizes=[(16, 16), (32, 32), (48, 48)])

        pg = b.new_page(viewport={'width': 1200, 'height': 630})
        pg.set_content(OG_HTML.replace('__SVG__', SVG))
        pg.wait_for_timeout(2500)
        pg.evaluate('document.fonts.ready')
        pg.screenshot(path=str(PUB / 'og.png'))
        b.close()
    print('完成：favicon.ico、favicon-32.png、apple-touch-icon.png、icon-192/512、icon-maskable-512、og.png')


if __name__ == '__main__':
    main()
