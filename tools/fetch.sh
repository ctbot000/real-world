#!/bin/sh
# Download the sources into $RAW_DIR, an absolute path (about 2 GB with what the bake adds). Usage: RAW_DIR=/path/to/raw PY=/path/to/python tools/fetch.sh
set -e
cd "$(dirname "$0")"; PY=${PY:-python3}
for r in core valley far; do "$PY" fetch_terrain.py DTM $r; "$PY" fetch_terrain.py DSM $r; done
"$PY" fetch_ortho.py core 19 8192; "$PY" fetch_ortho.py valley 16 8192; "$PY" fetch_ortho.py far 13 2048
"$PY" fetch_osm.py
"$PY" fetch_assets.py rocketbox
"$PY" fetch_assets.py tex 1k leafy_grass sparse_grass forest_leaves_02 marble_cliff_05 gray_rocks gravel_floor_02 asphalt_04 cobblestone_floor_08 ganges_river_pebbles snow_02 painted_plaster_wall weathered_planks brown_planks_03 weathered_brown_planks roof_slates_02 grey_roof_01 clay_roof_tiles_03 roof_09 stone_wall_04 old_stone_wall pine_bark tree_bark_03
"$PY" fetch_assets.py model 1k fir_tree_01 shrub_03 fern_02
"$PY" fetch_sounds.py                   # Santa speaks through say_santa.mjs, which needs a package of its own
