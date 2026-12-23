# Real World

A living copy of Hallstatt, Austria, that runs in your browser. The valley is the surveyed one, the sun and stars stand where they really stand, and a village goes about its day.

**[Open the live site](https://ctbot000.github.io/real-world/)**

[![Hallstatt on a July morning, drawn by the browser](public/cover.jpg)](https://ctbot000.github.io/real-world/)

Every picture on this page was drawn by the site itself.

| | |
| --- | --- |
| ![The market square at noon](docs/market.jpg) | ![The regional train arriving at Hallstatt station](docs/station.jpg) |
| ![The village in February snow](docs/winter.jpg) | ![The slopes in October](docs/autumn.jpg) |
| ![The village and its lights on the lake](docs/night.jpg) | ![From the World Heritage lookout](docs/heights.jpg) |
| ![Santa Claus and nine reindeer above the snowy roofs](docs/santa.jpg) | ![Santa Claus waving from a chimney, presents in the sleigh](docs/chimney.jpg) |

## What is real and what is not

| Real | Modelled | Invented |
| --- | --- | --- |
| Shape of the land, from a 1 m laser survey | House fronts: footprint, height, roof shape and roof colour are measured, wall colours, windows and balconies are generated | The people, their names and their plans |
| 7,493 buildings where they stand | Trains, ferries and buses follow a simplified hourly timetable | The weather, unless you pick **Live** |
| 16,500 trees around the village, one by one | The other 416,000 trees, placed from forest maps made from the same survey | |
| Sun, moon and stars for any date and time | Snow, leaves, leaf colour and flowers follow the date and the weather of the past days | |
| Streets, stairs, paths, rails, piers and boat lines | | |

**Live** sets the clock to now and asks Open-Meteo for the current weather in Hallstatt. Nothing else leaves your browser: no cookies, no tracking.

## Santa Claus

On 24 December he comes in over the lake at 17:00 Hallstatt time and calls at 401 houses until about half past one. Press the gift button or X, or open [the page with him in it](https://ctbot000.github.io/real-world/#santa), and you are there on Christmas Eve, right behind the sleigh. With **Live** on he is out when it really is that night.

- He lands on the ridge where a sleigh with nine reindeer fits, and hovers beside the chimney where it does not.
- The route is planned in your browser from the roofs, trees and towers, so he flies over them and not through them.
- Like everybody else he follows the clock: wind him back, speed him up, or send somebody the second he waves.

## Getting around

| Input | Does |
| --- | --- |
| Drag | Look around |
| Scroll or pinch | Move towards what you point at |
| W A S D or arrows, Q and E | Travel, down and up; Shift is faster |
| Double-click | Go there |
| Click a person, boat or train | See who or what it is, and follow |
| The two ribbons | Time of day and day of the year |
| Space, comma, full stop | Pause, slower, faster |
| G, F, X, T | Walk, follow somebody, follow Santa Claus, tour |
| N, P, M, H | Names, photo, sound, hide the controls |

The share button copies a link to the exact view, second and weather. Sound starts with your first click, tap or key, because browsers do not allow it earlier; M or the loudspeaker switches it off.

It needs WebGL 2 and a reasonably recent computer or phone. Picture quality adapts by itself and can be set in the About box.

## How it works

- **No server.** A static page built with [three.js](https://threejs.org), TypeScript and Vite. All shaders are written for this scene, because no library covers a surveyed Alpine valley with its light, water and forest in one frame budget.
- **Light.** Sky, haze and sunlight come from one physical model of the atmosphere, exposed like a camera. Mountains cast shadows across the valley, clouds cast theirs on the slopes, and fog fills it from the lake up.
- **Forest.** Trees near you are geometry. The others are pictures taken from 64 directions when the page starts, relit every frame.
- **A clock and nothing else.** Weather, snow cover, trains and every person's position are functions of the time (`src/sim`). That is why time can run at 600× or jump back to last October, and why a link shows two people the same moment.
- **Sound** comes from 49 field recordings, several of them from the Alps. Each is placed where it belongs: birds in the trees around you in the months and hours when they sing, bells in the towers, water along the streams, engines, hooves and shoes with whoever has them. Distance makes them quieter and duller, the valley answers with an echo, and your ear adapts to loud and quiet places. Only Santa Claus has a synthetic voice.

```
src/sim     clock, sun, weather, timetable, street network, people's plans, Santa's round (runs without a browser)
src         engine, sky, terrain, water, trees, houses, controls
public/data the valley and its sounds, 31 MB
tools       scripts that turn the survey, photographs and recordings into public/data
test        checks of the simulation
```

## Run it

```bash
npm install
npm run dev
```

`npm test` checks the simulation, `npm run build` writes the site to `dist`.

`public/data` is in the repository, so rebuilding it is optional. It needs Python with `tools/requirements.txt`, Node, Chrome, FFmpeg and about 2 GB:

```bash
RAW_DIR=/absolute/path/to/raw tools/fetch.sh
RAW_DIR=/absolute/path/to/raw tools/bake.sh
```

The files in the repository were made by running these scripts one at a time. The two shell files only put them in order and have not been run from start to finish.

## Sources and licences

Code: MIT. Data: [DATA.md](DATA.md) lists every source, file and licence.

- Terrain and surface models: [© BEV](https://data.bev.gv.at), CC BY 4.0, processed
- Aerial image: [Data source: basemap.at](https://basemap.at), CC BY 4.0, processed
- Buildings, streets, rails, boats and names: [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL
- Materials: [Poly Haven](https://polyhaven.com), CC0
- People and animals: [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox), MIT. Santa Claus and the reindeer start from its gardener and its deer; coat, beard, antlers, harness and sleigh are made in code
- Sounds: recordings from [radio aporee](https://archive.org/details/radio-aporee-maps) at the Internet Archive and from [Wikimedia Commons](https://commons.wikimedia.org), each with its author and licence in [DATA.md](DATA.md#sounds). Many are CC BY-SA, and the pieces used here stay so
- Live weather: [Open-Meteo](https://open-meteo.com), CC BY 4.0

This is a hobby project, not an official product of the municipality, the railway or the ferry company. Do not plan a trip with its timetable.
