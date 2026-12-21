#!/usr/bin/env bash
# Cut the downloaded sounds (assets/sounds/) into small, loudness-matched clips (assets/audio/).
# Needs only ffmpeg: run it on the host (bash scripts/prepare-audio.sh) or in the Docker image:
#   docker compose run --rm render bash scripts/prepare-audio.sh
# The originals stay untouched; re-run after changing a cut point below.
set -euo pipefail
cd "$(dirname "$0")/.."

SRC=assets/sounds
OUT=assets/audio
mkdir -p "$OUT"

# measured integrated loudness (LUFS) of a file
lufs() {
  ffmpeg -nostats -hide_banner -i "$1" -af ebur128 -f null - 2>&1 |
    awk '/Integrated loudness:/{f=1} f && /I:/{print $2; exit}'
}

# cut SRC START DURATION OUT TARGET_LUFS [extra filters]
# Cuts a stretch, converts to 48 kHz stereo WAV, sets its loudness to TARGET_LUFS and keeps
# peaks under -1 dBFS. A 10 ms fade-in avoids clicks; extra filters (fades) go last.
cut() {
  local src=$1 start=$2 dur=$3 out=$4 target=$5 extra=${6:-}
  local tmp
  tmp=$(mktemp --suffix=.wav)
  ffmpeg -nostats -hide_banner -loglevel error -y -ss "$start" -t "$dur" -i "$src" \
    -ac 2 -ar 48000 -af "afade=t=in:d=0.01${extra:+,$extra}" "$tmp"
  local measured gain
  measured=$(lufs "$tmp")
  gain=$(awk -v t="$target" -v m="$measured" 'BEGIN{printf "%.2f", t - m}')
  ffmpeg -nostats -hide_banner -loglevel error -y -i "$tmp" \
    -af "volume=${gain}dB,alimiter=limit=0.891:level=false" -c:a pcm_s16le "$OUT/$out"
  rm -f "$tmp"
  printf '%-22s %6.2fs  from %-50s @ %6ss  %6s -> %s LUFS\n' "$out" "$dur" "$(basename "$src")" "$start" "$measured" "$target"
}

BIRDS=$SRC/427978__miastodzwiekow__180510-meadow_sokolec.wav
FROGS=$SRC/546480__invertedturtle__frogs-meadow.m4a
WALK=$SRC/102804__robinhood76__02032-meadow-walk.wav
DIG=$SRC/541904__alexbuk__digging-1.wav

# Ambience for the whole film (used in the edit, index.html): a steady 32 s of birdsong
# (62-94 s has no gaps) and frogs past their silent start.
cut "$BIRDS" 62 32 birds.wav -23
cut "$FROGS" 5 32 frogs.wav -23
# ...and a second stretch for scene 3 (from 29 s in the edit, 40 s long): steady birdsong at
# 94-135 s, and as much of the frogs as there is (the recording is only 41 s long).
cut "$BIRDS" 94 41 birds-2.wav -23
cut "$FROGS" 5.5 36 frogs-2.wav -23

# Footsteps: four single steps, each starting 50 ms before the foot hits.
# Placed on every foot contact of the walk in index.html.
cut "$WALK" 0.50 0.45 step-1.wav -20 "afade=t=out:st=0.30:d=0.15"
cut "$WALK" 2.55 0.45 step-2.wav -20 "afade=t=out:st=0.30:d=0.15"
cut "$WALK" 5.23 0.45 step-3.wav -20 "afade=t=out:st=0.30:d=0.15"
cut "$WALK" 8.10 0.45 step-4.wav -20 "afade=t=out:st=0.30:d=0.15"

# Digging: three different digs (hit + scrape), each starting 20 ms before the hit.
cut "$DIG" 5.55 1.10 dig-1.wav -18 "afade=t=out:st=0.85:d=0.25"
cut "$DIG" 7.56 1.10 dig-2.wav -18 "afade=t=out:st=0.85:d=0.25"
cut "$DIG" 9.77 1.10 dig-3.wav -18 "afade=t=out:st=0.85:d=0.25"

# Voices: "Bonjour", leading silence trimmed so speech starts ~20 ms into the clip.
cut "$SRC/farmer-voice-speech.ogx" 0.03 0.88 voice-farmer.wav -16
cut "$SRC/explorer-voice-speech.ogx" 0.17 0.95 voice-explorer.wav -16 "afade=t=out:st=0.75:d=0.2"

# Scene 3: "Comment ça va ?" (farmer) and "Ça va !" (explorer). These recordings sit in
# assets/audio as they were delivered; speech runs 0.18-0.92 s and 0-0.54 s.
cut "$OUT/ca_va_framer1.wav" 0.16 0.82 voice-farmer-cava.wav -16 "afade=t=out:st=0.72:d=0.1"
cut "$OUT/ca_va_explorer1" 0.0 0.62 voice-explorer-cava.wav -16 "afade=t=out:st=0.5:d=0.12"
