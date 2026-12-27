#!/bin/bash
# Refaz app/cenario/cidade.jpg a partir de scripts/cenario.html (Edge e Python com Pillow).
E="/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"; A="$(cygpath -m "$(cd "$(dirname "$0")/.." && pwd)")"; P="$(cygpath -m "$(mktemp -d)")"
timeout 60 "$E" --headless --disable-gpu --user-data-dir="$P/perfil" --window-size=1280,800 --force-device-scale-factor=2 --hide-scrollbars --screenshot="$P/c.png" "file:///$A/scripts/cenario.html" 2>/dev/null
python -I -c "import sys; from PIL import Image; Image.open(sys.argv[1]).convert('RGB').save(sys.argv[2], quality=88, optimize=True)" "$P/c.png" "$A/app/cenario/cidade.jpg"
