#!/bin/sh
# Rebuild public/data from the downloaded sources. Usage: RAW_DIR=/path/to/raw PY=/path/to/python tools/bake.sh
# Steps on one line are independent; each line needs everything above it.
set -e
cd "$(dirname "$0")"; PY=${PY:-python3}
"$PY" sample_dsm.py
"$PY" bake_albedo.py core 4096 & a=$!; "$PY" bake_albedo.py valley 4096 & b=$!; "$PY" bake_albedo.py far 2048 & c=$!; wait $a; wait $b; wait $c
"$PY" bake_terrain.py
"$PY" bake_ground.py                    # writes canopy_core.npy, which bake_trees reads
"$PY" bake_trees.py & a=$!; "$PY" bake_buildings.py & b=$!; "$PY" bake_network.py & c=$!; wait $a; wait $b; wait $c
"$PY" bake_photo.py photo_core clean_core 4096 66 & a=$!; "$PY" bake_photo.py photo_valley albedo_valley 4096 62 & b=$!; "$PY" bake_photo.py photo_far albedo_far 2048 60 & c=$!; wait $a; wait $b; wait $c
"$PY" bake_materials.py & a=$!; "$PY" bake_foliage.py & b=$!; "$PY" bake_people.py & c=$!; node bake_characters.mjs "$RAW_DIR" & d=$!; wait $a; wait $b; wait $c; wait $d
"$PY" bake_sounds.py                     # needs ffmpeg and only tools/sounds.json, so it can run alone
