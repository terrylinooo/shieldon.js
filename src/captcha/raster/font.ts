/**
 * A bitmap font for the image CAPTCHA, in place of GD's built-in font 5:
 * upper-case letters and digits (the only characters an image CAPTCHA
 * alphabet may hold), 5 x 7 dots drawn at twice their size.
 *
 * @internal Not exported from the package root.
 */
import type { Bitmap } from './bitmap.js';

/** imagefontwidth(): the width of a character cell. */
export const FONT_WIDTH = 10;

/** imagefontheight(): the height of a character cell. */
export const FONT_HEIGHT = 15;

/** How many pixels a dot of a glyph covers each way. */
const SCALE = 2;

/** Each glyph as seven rows of five dots, "#" for ink. */
const GLYPHS: ReadonlyMap<string, string> = new Map(
  Object.entries({
    A: '.###. #...# #...# ##### #...# #...# #...#',
    B: '####. #...# #...# ####. #...# #...# ####.',
    C: '.###. #...# #.... #.... #.... #...# .###.',
    D: '###.. #..#. #...# #...# #...# #..#. ###..',
    E: '##### #.... #.... ####. #.... #.... #####',
    F: '##### #.... #.... ####. #.... #.... #....',
    G: '.###. #...# #.... #.### #...# #...# .####',
    H: '#...# #...# #...# ##### #...# #...# #...#',
    I: '.###. ..#.. ..#.. ..#.. ..#.. ..#.. .###.',
    J: '..### ...#. ...#. ...#. ...#. #..#. .##..',
    K: '#...# #..#. #.#.. ##... #.#.. #..#. #...#',
    L: '#.... #.... #.... #.... #.... #.... #####',
    M: '#...# ##.## #.#.# #.#.# #...# #...# #...#',
    N: '#...# #...# ##..# #.#.# #..## #...# #...#',
    O: '.###. #...# #...# #...# #...# #...# .###.',
    P: '####. #...# #...# ####. #.... #.... #....',
    Q: '.###. #...# #...# #...# #.#.# #..#. .##.#',
    R: '####. #...# #...# ####. #.#.. #..#. #...#',
    S: '.#### #.... #.... .###. ....# ....# ####.',
    T: '##### ..#.. ..#.. ..#.. ..#.. ..#.. ..#..',
    U: '#...# #...# #...# #...# #...# #...# .###.',
    V: '#...# #...# #...# #...# #...# .#.#. ..#..',
    W: '#...# #...# #...# #.#.# #.#.# #.#.# .#.#.',
    X: '#...# #...# .#.#. ..#.. .#.#. #...# #...#',
    Y: '#...# #...# .#.#. ..#.. ..#.. ..#.. ..#..',
    Z: '##### ....# ...#. ..#.. .#... #.... #####',
    '0': '.###. #...# #..## #.#.# ##..# #...# .###.',
    '1': '..#.. .##.. ..#.. ..#.. ..#.. ..#.. .###.',
    '2': '.###. #...# ....# ...#. ..#.. .#... #####',
    '3': '##### ...#. ..#.. ...#. ....# #...# .###.',
    '4': '...#. ..##. .#.#. #..#. ##### ...#. ...#.',
    '5': '##### #.... ####. ....# ....# #...# .###.',
    '6': '..##. .#... #.... ####. #...# #...# .###.',
    '7': '##### ....# ...#. ..#.. .#... .#... .#...',
    '8': '.###. #...# #...# .###. #...# #...# .###.',
    '9': '.###. #...# #...# .#### ....# ...#. .##..',
  }),
);

/**
 * imagestring(): `character` with its cell's top left corner at (x, y);
 * a character the font lacks draws nothing.
 */
export function drawCharacter(image: Bitmap, x: number, y: number, character: string, color: number): void {
  const rows = GLYPHS.get(character)?.split(' ') ?? [];

  rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++) {
      if (row[i] === '#') {
        image.fillRect(x + i * SCALE, y + j * SCALE, x + i * SCALE + SCALE - 1, y + j * SCALE + SCALE - 1, color);
      }
    }
  });
}
