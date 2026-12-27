#!/bin/bash
# Refaz as telas desenhadas: ./foto.sh   (todas)   ou   ./foto.sh mesa marca
# abertura.png, foco.png, git.png e uso.png são fotos do programa (--foto).
E="/c/Program Files (x86)/Microsoft/Edge/Application/msedge.exe"; A="$(cygpath -m "$(cd "$(dirname "$0")" && pwd)")"; P="$(cygpath -m "$(mktemp -d)")"
for t in ${@:-baseline origami bloqueio mesa lancador trabalho marca}; do
  h=800; [ $t = marca ] && h=620; [ $t = origami ] && h=440
  timeout 40 "$E" --headless --disable-gpu --user-data-dir="$P/$t" --window-size=1280,$h --force-device-scale-factor=1.5 --hide-scrollbars --screenshot="$A/$t.png" "file:///$A/tela.html?foto#$t" 2>/dev/null
done
