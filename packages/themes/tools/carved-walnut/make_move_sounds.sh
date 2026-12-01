#!/bin/sh
# The 3D board try-out's move sounds, made from Carved Walnut's own
# checker-place takes (docs/design/board-3d-engine.md):
#   checker-tap    a soft tap for each point a checker passes on a long move
#   checker-firm   the landing of a two-step move: louder, a little deeper
#   checker-heavy  the landing of a three- or four-step move (a double with
#                  one checker): two knocks a moment apart, deeper and louder
# Run from the repo root: sh packages/themes/tools/carved-walnut/make_move_sounds.sh
set -e
IN=packages/themes/carved-walnut/sounds
OUT=apps/mobile/assets/board3d/sounds
mkdir -p "$OUT"
ff() { ffmpeg -loglevel error -y "$@"; }
ff -i "$IN/checker-place-1.m4a" -af "volume=-10dB,afade=t=out:st=0.08:d=0.06" -c:a aac -b:a 96k "$OUT/checker-tap.m4a"
ff -i "$IN/checker-place-2.m4a" -af "asetrate=44100*0.94,aresample=44100,bass=g=4,volume=3dB" -c:a aac -b:a 96k "$OUT/checker-firm.m4a"
ff -i "$IN/checker-place-1.m4a" -i "$IN/checker-place-3.m4a" -filter_complex \
  "[0:a]asetrate=44100*0.86,aresample=44100[a];[1:a]asetrate=44100*0.9,aresample=44100,adelay=28|28[b];[a][b]amix=inputs=2:normalize=0,bass=g=7,volume=4dB,alimiter=limit=0.95" \
  -c:a aac -b:a 96k "$OUT/checker-heavy.m4a"
