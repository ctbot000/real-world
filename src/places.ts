// Where to go, what things are called, and the tour: one day in the village, then one year, then one night of it.
import type { Sky } from './world'
export type P6 = [number, number, number, number, number, number]
export interface Place { id: string; name: string; note: string; icon: string; at: P6; walk?: boolean }
export const PLACES: [string, Place[]][] = [
  ['Views', [
    { id: 'postcard', name: 'The postcard view', note: 'From above the northern shore', icon: 'Camera', at: [180, 30, -330, 212, 0, 45] },
    { id: 'skywalk', name: 'World Heritage lookout', note: '360 m above the rooftops', icon: 'Eye', at: [-404, 372, 98, 78, -38, 62] },
    { id: 'air', name: 'From the air', note: 'Village, lake and the Dachstein foothills', icon: 'Send', at: [620, 420, -760, 222, -22, 52] },
  ]],
  ['In the village', [
    { id: 'market', name: 'Market square', note: 'Fountain, column and café tables', icon: 'Church', at: [-14, 5, -12, 20, 4, 65], walk: true },
    { id: 'landing', name: 'Ferry landing', note: 'Boats to the railway station', icon: 'Ship', at: [60, 3, -85, 235, 4, 65] },
    { id: 'lookout', name: 'Photo spot', note: 'Where everyone takes the picture', icon: 'Footprints', at: [62, 10.9, -285, 190, -2, 60], walk: true },
    { id: 'maria', name: 'Maria am Berg', note: 'Parish church and charnel house on the rock', icon: 'Church', at: [8, 46, -186, 236, -4, 58] },
  ]],
  ['Around the lake', [
    { id: 'lahn', name: 'Lahn promenade', note: 'Swans, boat hire and the salt mine railway', icon: 'Bird', at: [-128, 5, 520, 330, -3, 60], walk: true },
    { id: 'station', name: 'Hallstatt station', note: 'A halt on the empty shore', icon: 'TrainFront', at: [966, 15, -548, 352, -1, 55] },
    { id: 'meadow', name: 'Lakeside meadow', note: 'Bathing island and grazing cows', icon: 'Trees', at: [130, 4, 985, 80, -4, 60], walk: true },
    { id: 'mine', name: 'Salzbergbahn', note: 'Funicular to the oldest salt mine', icon: 'CableCar', at: [-292, 34, 690, 318, 6, 55] },
  ]],
]
/** Names drawn over the scenery: text, x, z, metres above the ground, importance. */
export const MARKS: [string, number, number, number, number][] = [['Evangelical church', 21, -56, 46, 5], ['Maria am Berg', -36, -134, 30, 5], ['Market square', 0, -20, 14, 6], ['Ferry landing', 43, -100, 7, 4], ['Hallstatt station', 957, -601, 12, 5], ['Lahn', -160, 600, 16, 6], ['Rudolfsturm', -470, 124, 20, 5], ['Skywalk', -426, 113, 6, 3], ['Salzbergbahn', -317, 647, 12, 4], ['Schloss Grub', 1104, -10, 28, 4], ['Calvary church', -54, 1113, 28, 4], ['Bathing island', 110, 930, 8, 3], ['Obertraun', 2560, 487, 30, 7], ['World Heritage Museum', -27, 29, 16, 3]]
export const PEAKS = ['Plassen', 'Krippenstein', 'Hoher Sarstein', 'Zwölferkogel', 'Schneidkogel', 'Mittlerer Hirlatz', 'Hoher Dachstein', 'Hohes Kreuz', 'Hoher Ochsenkogel', 'Niederer Sarstein', 'Taubenkogel', 'Feuerkogel', 'Hoher Kalmberg', 'Löckerkogel', 'Solingerkogel', 'Niederer Krippenstein']
/** Rough areas for the title: name, x, z, radius. */
export const AREAS: [string, number, number, number][] = [['Market square', -2, -20, 42], ['Ferry landing', 45, -98, 34], ['Maria am Berg', -40, -140, 40], ['Rudolfsturm', -460, 122, 90], ['Hallstatt', -40, 0, 420], ['Lahn', -170, 620, 480], ['Hallstatt station', 957, -601, 220], ['Schloss Grub', 1104, -10, 160], ['Obertraun', 2560, 600, 1300], ['Salzberg valley', -1300, -150, 800]]

export interface Take { a: P6; b: P6; t: number; name: string; note: string; h: number; rate: number; sky?: Sky; sweep?: 'year'; /** Month from 0 and day; 16 July unless given. */ day?: [number, number] }
/** One day in July, then the whole year from the same spot, then Christmas Eve, as Santa Claus takes off from a roof beside the photo spot. */
export const TOUR: Take[] = [
  { a: [260, 34, -430, 210, 1, 42], b: [180, 30, -330, 212, 0, 42], t: 13, name: 'First light', note: '05:40, Hallstättersee', h: 5.67, rate: 40 },
  { a: [110, 7, -170, 214, 3, 50], b: [84, 5, -128, 222, 5, 50], t: 11, name: 'The ferry meets every train', note: '09:18, Hallstatt Markt', h: 9.3, rate: 5 },
  { a: [-404, 372, 98, 60, -36, 58], b: [-398, 366, 110, 96, -34, 58], t: 12, name: 'Salt made this place', note: '11:00, World Heritage lookout', h: 11, rate: 20 },
  { a: [-15, 7, -12, 8, 6, 62], b: [-11, 7, -16, 32, 4, 62], t: 11, name: 'Lunch in the square', note: '12:20, Marktplatz', h: 12.33, rate: 2 },
  { a: [66, 11.2, -292, 195, -2, 58], b: [58, 11.2, -279, 187, -1, 58], t: 11, name: 'Everybody wants the picture', note: '13:10, Gosaumühlstraße', h: 13.17, rate: 2 },
  { a: [-120, 4, 540, 350, -4, 55], b: [-134, 5, 500, 326, -2, 55], t: 11, name: 'Swans before noon, boats after', note: '15:00, Lahn', h: 15, rate: 3 },
  { a: [966, 15, -548, 350, -1, 55], b: [965, 14.6, -554, 354, -1, 55], t: 11, name: 'A halt on the empty shore', note: '16:03, Hallstatt station', h: 16.056, rate: 4 },
  { a: [-132, 16, 440, 45, 3, 54], b: [-112, 21, 385, 53, 4, 54], t: 13, name: 'Long light', note: '20:30, the Sarstein across the lake', h: 20.5, rate: 30 },
  { a: [74, 3, -112, 232, 4, 58], b: [58, 3, -84, 238, 5, 58], t: 12, name: 'Lamps on', note: '21:35, lakeside', h: 21.58, rate: 10 },
  { a: [172, 5, -252, 209, 9, 58], b: [140, 5, -212, 216, 12, 58], t: 12, name: 'Then only the stars', note: '00:20, on the water', h: 24.33, rate: 120, sky: 'clear' },
  { a: [180, 30, -330, 212, 0, 45], b: [172, 29, -318, 212, 0, 44], t: 30, name: 'And a whole year', note: '', h: 12.6, rate: 0, sweep: 'year', sky: 'fair' },
  { a: [66, 25.6, -293, 229, -4, 46], b: [63, 28.5, -286, 204, 7, 38], t: 17, name: 'And one night of it', note: '24 December, 17:09, from roof to roof', h: 17 + 570.5 / 3600, rate: 1, sky: 'fair', day: [11, 24] },
]
