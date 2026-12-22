# Data and licences

The code is MIT licensed (see `LICENSE`). Everything in `public/data` is made from the sources below by the scripts in `tools/`, and keeps their terms.

| Source | Used for | Files | Licence |
| --- | --- | --- | --- |
| [BEV, Bundesamt für Eich- und Vermessungswesen](https://data.bev.gv.at): airborne laser terrain and surface models, 1 m, as of 15 September 2019 | Shape of the land, trees, roof shapes, house heights | `height_*.h16`, `terrain.json`, `canopy.webp`, `trees_core.bin`, `buildings.bin`, `splat_*.webp` | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), changed |
| Data source: [basemap.at](https://basemap.at), orthophoto | Colour of the ground, kind of forest | `photo_*.avif`, `conifer.webp`, `splat_*.webp`, house colours in `buildings.bin` | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), changed |
| [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright) | House footprints, streets, paths, rails, piers, boat lines, lake outline, names | `buildings.bin`, `buildings.json`, `network.json`, `splat_*.webp` | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) |
| [Poly Haven](https://polyhaven.com) | Plaster, wood, stone, roofs, grass, twigs and leaves | `ground_*.avif`, `walls_*.avif`, `foliage_*`, `materials.json` | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) |
| [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox) | People, animals and how they move | `rigs.*`, `people.avif`, `animals.avif` | MIT, © 2020 Microsoft (text below) |
| [Open-Meteo](https://open-meteo.com) | Weather right now, fetched by the browser only when a visitor asks for it | none stored | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |

`buildings.bin`, `buildings.json` and `network.json` are databases derived from OpenStreetMap and are offered under the ODbL 1.0.

Libraries: [three.js](https://threejs.org) (MIT), [Astronomy Engine](https://github.com/cosinekitty/astronomy) (MIT), [Lucide](https://lucide.dev) (ISC), and for the build [Vite](https://vite.dev), [TypeScript](https://www.typescriptlang.org), [meshoptimizer](https://github.com/zeux/meshoptimizer), NumPy, SciPy, Rasterio, pyproj, Shapely and Pillow.

## Microsoft Rocketbox

MIT License. Copyright (c) 2020 Microsoft

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
