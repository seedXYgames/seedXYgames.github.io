"""Small pictures of every item, from the game's own portraits. Run after new items: python3 thumbs.py"""
import json, os, re, subprocess, sys
from concurrent.futures import ProcessPoolExecutor
from PIL import Image
here = os.path.dirname(os.path.abspath(__file__)); game = os.environ.get('GAME', os.path.join(here, '../../../detector-contest'))
src, out = os.path.join(game, 'public/relics'), os.path.join(here, '../../assets/detector/items')
js = "import(process.argv[1]).then(m=>console.log(JSON.stringify(m.items.map(i=>[i.key,i.group,m.piece(i.key==='x'?'':(i.group==='finds'?i.key:'copper-coin')).colour]))))"
def mix(a, b, k): return [x * (1 - k) + y * k for x, y in zip(a, b)]
def make(it):
    key, group, colour = it
    if group != 'finds': im = Image.open(f'{src}/{key}.webp').convert('RGBA')
    else:
        # same recipe as the game (art.ts): shadows to black, middle grey = the colour, highlights to white
        c = mix([int(colour[i:i + 2], 16) for i in (1, 3, 5)], (0x43, 0x3e, 0x32), 0.04)
        stops = [mix((10, 8, 16), c, (i / 4) ** 0.85) if i < 4 else mix(c, (255, 250, 240), ((i - 4) / 4) ** 1.5 * 0.78) for i in range(9)]
        metal = Image.open(f'{src}/{key}-2.webp').convert('RGBA'); r, g, b, a = metal.split()
        def table(n): return [round(stops[min(7, v * 8 // 255)][n] + (stops[min(8, v * 8 // 255 + 1)][n] - stops[min(7, v * 8 // 255)][n]) * (v * 8 / 255 - min(7, v * 8 // 255))) for v in range(256)]
        im = Image.merge('RGBA', (*[r.point(table(n)) for n in range(3)], a)); im.alpha_composite(Image.open(f'{src}/{key}-rest.webp').convert('RGBA'))
    im.resize((168, 168), Image.LANCZOS).save(f'{out}/{key}.webp', quality=80)
if __name__ == '__main__':
    os.makedirs(out, exist_ok=True)
    items = json.loads(subprocess.check_output(['node', '--input-type=module', '-e', js.replace('process.argv[1]', json.dumps('file://' + os.path.abspath(os.path.join(here, '../app/catalogue.js'))))]))
    with ProcessPoolExecutor() as p: list(p.map(make, items))
    print(len(items), 'items')
