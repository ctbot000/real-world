# Data and licences

The code is MIT licensed (see `LICENSE`). Everything in `public/data` is made from the sources below by the scripts in `tools/`, and keeps their terms.

| Source | Used for | Files | Licence |
| --- | --- | --- | --- |
| [BEV, Bundesamt für Eich- und Vermessungswesen](https://data.bev.gv.at): airborne laser terrain and surface models, 1 m, as of 15 September 2019 | Shape of the land, trees, roof shapes, house heights | `height_*.h16`, `terrain.json`, `canopy.webp`, `trees_core.bin`, `buildings.bin`, `splat_*.webp` | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), changed |
| Data source: [basemap.at](https://basemap.at), orthophoto | Colour of the ground, kind of forest | `photo_*.avif`, `conifer.webp`, `splat_*.webp`, house colours in `buildings.bin` | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), changed |
| [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright) | House footprints, streets, paths, rails, piers, boat lines, lake outline, names | `buildings.bin`, `buildings.json`, `network.json`, `splat_*.webp` | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/) |
| [Poly Haven](https://polyhaven.com) | Plaster, wood, stone, roofs, grass, twigs and leaves | `ground_*.avif`, `walls_*.avif`, `foliage_*`, `materials.json` | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) |
| [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox) | People, animals and how they move | `rigs.*`, `people.avif`, `animals.avif` | MIT, © 2020 Microsoft (text below) |
| Field recordings by many people, [listed below](#sounds) | Everything you hear | `sound/*.mp3`, `sound.json` | public domain, CC0, CC BY or CC BY-SA, see the list |
| [Open-Meteo](https://open-meteo.com) | Weather right now, fetched by the browser only when a visitor asks for it | none stored | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |

`buildings.bin`, `buildings.json` and `network.json` are databases derived from OpenStreetMap and are offered under the ODbL 1.0.

Libraries: [three.js](https://threejs.org) (MIT), [Astronomy Engine](https://github.com/cosinekitty/astronomy) (MIT), [Lucide](https://lucide.dev) (ISC), and for the build [Vite](https://vite.dev), [TypeScript](https://www.typescriptlang.org), [meshoptimizer](https://github.com/zeux/meshoptimizer), NumPy, SciPy, Rasterio, pyproj, Shapely, Pillow and [FFmpeg](https://ffmpeg.org).

## Sounds

`public/data/sound` holds excerpts of 49 field recordings from the [Internet Archive](https://archive.org/details/radio-aporee-maps) (radio aporee) and [Wikimedia Commons](https://commons.wikimedia.org). They were cut, filtered, freed of steady background noise, brought to the same loudness, partly made into loops, and saved as MP3. `tools/sounds.json` lists the exact pieces. The page plays them at other volumes and speeds.

Pieces of recordings under CC BY-SA stay under CC BY-SA, 4.0 where a file mixes versions. These are `blackbird`, `blackcap`, `brake`, `cafe`, `car`, `chaffinch`, `chiffchaff`, `chough`, `crack`, `cricket`, `cuckoo`, `depart`, `dipper`, `drizzle`, `goldcrest`, `greattit`, `hiss`, `horn`, `lap`, `leaves`, `mallard`, `meadow`, `night`, `owl`, `rain`, `raven`, `robin`, `snow`, `sparrow`, `square`, `stone`, `swift`, `train`, `woodpecker`, `wren`.

Santa Claus has a synthetic voice (`santa`): [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) v1.0, Apache 2.0, voice `am_santa`. `tools/say_santa.mjs` makes it.

### Weather and water

| Heard as | Recording | By | Licence | Files |
| --- | --- | --- | --- | --- |
| Wind in the trees | [Unnamed Road, 5291 Miren, Slovenia - Pine forest in the wind](<https://archive.org/details/aporee_51715_59066>) | Bojan Marusic | [Public domain](https://creativecommons.org/publicdomain/mark/1.0/) | `wind` |
| Strong wind | [Nanos 10a, 5271 Vipava, Slovenia - Wind in pine forest](<https://archive.org/details/aporee_59166_67894>) | Bojan Marusic | [Public domain](https://creativecommons.org/publicdomain/mark/1.0/) | `gale` |
| Leaves | [Beermannstr., Alt-Treptow, Berlin - wind in birches, night ambience](<https://archive.org/details/aporee_18283_21237>) | udo noll | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) | `leaves` |
| Heavy rain | [hard rain, st. gallen](<https://archive.org/details/aporee_2705_3720>) | Dirk Raulf | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) | `rain` |
| Light rain | [morning rain, st. gallen](<https://archive.org/details/aporee_2704_3719>) | Dirk Raulf | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) | `drizzle` |
| Thunder close by | [Very close thunder cracks](<https://commons.wikimedia.org/wiki/File:Very_close_thunder_cracks.flac>) | Delorean76 | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) | `crack` |
| Distant thunder | [Storm thunderbolts](<https://commons.wikimedia.org/wiki/File:Storm_thunderbolts.ogg>) | stephan | [Public domain](https://creativecommons.org/publicdomain/mark/1.0/) | `thunder` |
| Thunder close by | [Lightning Recorded In Groningen 2018-05-13 02](<https://commons.wikimedia.org/wiki/File:Lightning_Recorded_In_Groningen_2018-05-13_02.wav>) | A. Whyborn | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | `crack` |
| Thunder close by | [Lightning Recorded In Groningen 2018-05-13 05](<https://commons.wikimedia.org/wiki/File:Lightning_Recorded_In_Groningen_2018-05-13_05.wav>) | A. Whyborn | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | `crack` |
| Quiet of the valley | [Gmunden, Traunsteinstrasse, Österreich - evening on the shore of traunsee](<https://archive.org/details/aporee_23571_27405>) | Josef (Seppo) Gruendler | [Public domain](https://creativecommons.org/publicdomain/mark/1.0/) | `air` |
| Lake shore | [Atmo – Ufer Wellen](<https://commons.wikimedia.org/wiki/File:Atmo_%E2%80%93_Ufer_Wellen.mp3>) | Burkhard Mücke | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | `lap` |
| Streams | [2024-07-26 Molln (Oberösterreich) Bachlauf plätschert (Krumme Steyerling bei Piesslingerstraße)](<https://commons.wikimedia.org/wiki/File:2024-07-26_Molln_(Ober%C3%B6sterreich)_Bachlauf_pl%C3%A4tschert_(Krumme_Steyerling_bei_Piesslingerstra%C3%9Fe).wav>) | DrTrumpet | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) | `brook` |
| Waterfalls | [Bad Gastein, Österreich - wasserfall](<https://archive.org/details/aporee_27589_31807>) | florian neuner | [Public domain](https://creativecommons.org/publicdomain/mark/1.0/) | `fall` |
| Fountain on the market square | [Petersgasse 15, 4051 Basel, Schweiz - Brunnen an der Petersgasse](<https://archive.org/details/aporee_38999_44543>) | Bruno Gebhard | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) | `fountain` |

### People and traffic

| Heard as | Recording | By | Licence | Files |
| --- | --- | --- | --- | --- |
| People in the streets | [2023-Mai-20 15h35min Stephansplatz voller Gemurmel](<https://commons.wikimedia.org/wiki/File:2023-Mai-20_15h35min_Stephansplatz_voller_Gemurmel.wav>) | DrTrumpet | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | `square` |
| People sitting outside | [Maribor, Slovenska ulica, cafe - street ambience](<https://archive.org/details/aporee_13769_16070>) | udo noll | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) | `cafe` |
| Footsteps on stone and wood, swifts | [mettmann, kreuzstrasse, schritte, glocken](<https://archive.org/details/aporee_2051_2967>) | Frank Schulte | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) | `stone`, `swift` |
| Footsteps on gravel and grass | [Ueno Park, Arrondissement de Taitō, Japon - Footsteps on gravel - Pas sur le gravier.](<https://archive.org/details/aporee_71445_83354>) | Flavien Gillié | [Public domain](https://creativecommons.org/publicdomain/mark/1.0/) | `gravel` |
| Footsteps in snow | [Court-St.-Étienne, Belgique - Steps in snow](<https://archive.org/details/aporee_29174_33574>) | Vincent Duseigne | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) | `snow` |
| Cars and tyres | [rodershausen, motorbike and car](<https://archive.org/details/aporee_11928_14005>) | Frank Schulte | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) | `car` |
| Bus | [City bus MAN SG 220, engine (WWS CityBusMANSG220engine)](<https://commons.wikimedia.org/wiki/File:WWS_CityBusMANSG220engine.ogg>) | Work With Sounds, Technical Museum of Slovenia | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | `bus`, `rev` |
| Train on the move, cable car | [Het voorbijrijden van een elektrische trein - SoundCloud - Beeld en Geluid](<https://commons.wikimedia.org/wiki/File:Het_voorbijrijden_van_een_elektrische_trein_-_SoundCloud_-_Beeld_en_Geluid.ogg>) | Beeld en Geluid | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) | `train` |
| Train braking, doors, leaving | [rudolstadt, station, regional train](<https://archive.org/details/aporee_12093_14179>) | Frank Schulte | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) | `brake`, `hiss`, `depart` |
| Boats | [Motorboat Tähti (WWS MSThti)](<https://commons.wikimedia.org/wiki/File:WWS_MSThti.ogg>) | Work With Sounds, Finnish Labour Museum Werstas | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | `boat` |
| Ship's horn | [tondatei.de: lindau, hafen, abfahrt fähre](<https://archive.org/details/aporee_6855_8529>) | andreas lemke | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) | `horn` |

### Bells

| Heard as | Recording | By | Licence | Files |
| --- | --- | --- | --- | --- |
| Church bells | [Wildalpen Pfarrkirche Turmuhr1200Uhr Mittagslaeuten GuentherZ](<https://commons.wikimedia.org/wiki/File:Wildalpen_Pfarrkirche_Turmuhr1200Uhr_Mittagslaeuten_GuentherZ.ogg>) | GuentherZ | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) | `quarter`, `hour`, `ring` |
| Sleigh bells | [Sleigh bells](<https://commons.wikimedia.org/wiki/File:Sleigh_bells.wav>) | The Midnite Wolf | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) | `sleigh` |

### Animals

| Heard as | Recording | By | Licence | Files |
| --- | --- | --- | --- | --- |
| Cow bells and lowing close by | [Grünten, Allgäu (Rettenberg, Deutschland) - kuhglocken (cow bells)](<https://archive.org/details/aporee_19585_22744>) | fanfar | [Public domain](https://creativecommons.org/publicdomain/mark/1.0/) | `cowbell`, `moo` |
| Herd far away | [Cierfs, Schweiz - Kuhglocken](<https://archive.org/details/aporee_29416_33855>) | jm-f | [Public domain](https://creativecommons.org/publicdomain/mark/1.0/) | `herd` |
| Field crickets | [wengen, cricket at night](<https://archive.org/details/aporee_10288_12240>) | Frank Schulte | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) | `cricket` |
| Crickets in the grass by day | [Maribor, Piramida - meadow, crickets, wind](<https://archive.org/details/aporee_13690_15964>) | udo noll | [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/) | `meadow` |
| Crickets on warm nights | [Audio Hörbild Grillenzirpen - nachts um 3 im Föhrenwald Mödling](<https://commons.wikimedia.org/wiki/File:Audio_H%C3%B6rbild_Grillenzirpen_-_nachts_um_3_im_F%C3%B6hrenwald_M%C3%B6dling.wav>) | DrTrumpet | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | `night` |
| Blackbird | [Common Blackbird (Turdus merula) (W1CDR0001425 BD22)](<https://commons.wikimedia.org/wiki/File:Common_Blackbird_(Turdus_merula)_(W1CDR0001425_BD22).ogg>) | Lawrence Shove, © British Library Board | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | `blackbird` |
| Chaffinch | [Chaffinch (Fringilla coelebs) (W1CDR0001527 BD14)](<https://commons.wikimedia.org/wiki/File:Chaffinch_(Fringilla_coelebs)_(W1CDR0001527_BD14).ogg>) | Aubrey John Williams, © British Library Board | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | `chaffinch` |
| Great tit | [Great Tit (Parus major) (W1CDR0001393 BD1)](<https://commons.wikimedia.org/wiki/File:Great_Tit_(Parus_major)_(W1CDR0001393_BD1).ogg>) | Lawrence Shove, © British Library Board | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | `greattit` |
| Robin | [European Robin (Erithacus rubecula) (W1CDR0001425 BD16)](<https://commons.wikimedia.org/wiki/File:European_Robin_(Erithacus_rubecula)_(W1CDR0001425_BD16).ogg>) | Lawrence Shove, © British Library Board | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | `robin` |
| Wren | [Eurasian Wren (Troglodytes troglodytes) (W1CDR0001461 BD5)](<https://commons.wikimedia.org/wiki/File:Eurasian_Wren_(Troglodytes_troglodytes)_(W1CDR0001461_BD5).ogg>) | Lawrence Shove, © British Library Board | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | `wren` |
| Blackcap | [Blackcap (Sylvia atricapilla) (W1CDR0001539 BD11)](<https://commons.wikimedia.org/wiki/File:Blackcap_(Sylvia_atricapilla)_(W1CDR0001539_BD11).ogg>) | Aubrey John Williams, © British Library Board | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | `blackcap` |
| Chiffchaff | [Chiffchaff (Phylloscopus collybita) (W1CDR0001497 BD9)](<https://commons.wikimedia.org/wiki/File:Chiffchaff_(Phylloscopus_collybita)_(W1CDR0001497_BD9).ogg>) | Aubrey John Williams, © British Library Board | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | `chiffchaff` |
| Goldcrest | [Goldcrest (Regulus regulus) (W1CDR0001500 BD19)](<https://commons.wikimedia.org/wiki/File:Goldcrest_(Regulus_regulus)_(W1CDR0001500_BD19).ogg>) | Aubrey John Williams, © British Library Board | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | `goldcrest` |
| Black redstart | [Black Redstart (Phoenicurus ochruros) (W1CDR0000253 BD17)](<https://commons.wikimedia.org/wiki/File:Black_Redstart_(Phoenicurus_ochruros)_(W1CDR0000253_BD17).ogg>) | Julian Burcher, © British Library Board | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | `redstart` |
| Dipper | [European Dipper (Cinclus cinclus) (W1CDR0001383 BD8)](<https://commons.wikimedia.org/wiki/File:European_Dipper_(Cinclus_cinclus)_(W1CDR0001383_BD8).ogg>) | Lawrence Shove, © British Library Board | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | `dipper` |
| Great spotted woodpecker | [Great Spotted Woodpecker (Picoides major) (W1CDR0001405 BD15)](<https://commons.wikimedia.org/wiki/File:Great_Spotted_Woodpecker_(Picoides_major)_(W1CDR0001405_BD15).ogg>) | Lawrence Shove, © British Library Board | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | `woodpecker` |
| Cuckoo | [Common Cuckoo (Cuculus canorus) (W1CDR0001463 BD1)](<https://commons.wikimedia.org/wiki/File:Common_Cuckoo_(Cuculus_canorus)_(W1CDR0001463_BD1).ogg>) | Aubrey John Williams, © British Library Board | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | `cuckoo` |
| Raven | [Common Raven (Corvus corax) (W1CDR0001449 BD6)](<https://commons.wikimedia.org/wiki/File:Common_Raven_(Corvus_corax)_(W1CDR0001449_BD6).ogg>) | Lawrence Shove, © British Library Board | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | `raven` |
| Tawny owl | [Tawny Owl (Strix aluco) (W1CDR0001519 BD8)](<https://commons.wikimedia.org/wiki/File:Tawny_Owl_(Strix_aluco)_(W1CDR0001519_BD8).ogg>) | Aubrey John Williams, © British Library Board | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | `owl` |
| House sparrow | [House Sparrows (Passer domesticus) (W1CDR0001537 BD13)](<https://commons.wikimedia.org/wiki/File:House_Sparrows_(Passer_domesticus)_(W1CDR0001537_BD13).ogg>) | Aubrey John Williams, © British Library Board | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | `sparrow` |
| Mallard | [Mallard (Anas platyrhynchos) (W1CDR0001518 BD17)](<https://commons.wikimedia.org/wiki/File:Mallard_(Anas_platyrhynchos)_(W1CDR0001518_BD17).ogg>) | Aubrey John Williams, © British Library Board | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | `mallard` |
| Alpine chough | [Pyrrhocorax graculus - Alpine Chough XC496675](<https://commons.wikimedia.org/wiki/File:Pyrrhocorax_graculus_-_Alpine_Chough_XC496675.mp3>) | Marie-Lan Taÿ Pamart | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) | `chough` |

## Microsoft Rocketbox

MIT License. Copyright (c) 2020 Microsoft

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
