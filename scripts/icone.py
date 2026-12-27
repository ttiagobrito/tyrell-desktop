"""Gera app/marca/origami.ico a partir do unicórnio de marca.js.
Uso: python -I scripts/icone.py   (precisa do Pillow e do node)"""
import pathlib, re, subprocess
from PIL import Image, ImageDraw

marca = pathlib.Path(__file__).resolve().parent.parent / "app" / "marca"
js = "process.stdout.write(require(process.argv[1]).origami())"
svg = subprocess.run(["node", "-e", js, str(marca / "marca.js")], capture_output=True, check=True, text=True).stdout
facetas = [([tuple(map(float, p.split(","))) for p in q.split()], c) for q, c in re.findall(r'points="([^"]+)" fill="([^"]+)"', svg)]
xs, ys = zip(*(p for q, _ in facetas for p in q))
cx, cy, lado = (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2, max(max(xs) - min(xs), max(ys) - min(ys)) + 6

def desenho(n, ss=8):
    k = n * ss / lado
    img = Image.new("RGBA", (n * ss, n * ss))
    d = ImageDraw.Draw(img)
    polis = [([((x - cx) * k + n * ss / 2, (y - cy) * k + n * ss / 2) for x, y in q], c) for q, c in facetas]
    # Contorno escuro por trás, para o papel claro aparecer em qualquer fundo.
    for q, _ in polis:
        d.line(q + q[:2], fill="#2a2220", width=max(ss, round(3 * k)), joint="curve")
    for q, c in polis:
        d.polygon(q, fill=c)
    return img.resize((n, n), Image.LANCZOS)

tamanhos = [16, 20, 24, 32, 40, 48, 64, 128, 256]
imgs = [desenho(n) for n in tamanhos]
imgs[-1].save(marca / "origami.ico", sizes=[(n, n) for n in tamanhos], append_images=imgs[:-1])
print(f"{len(facetas)} facetas, {len(tamanhos)} tamanhos: {marca / 'origami.ico'}")
