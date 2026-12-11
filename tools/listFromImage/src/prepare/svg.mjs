// Vector drawings: the SVG source goes to the AI as text, because it holds real
// coordinates, and as a picture when a converter is at hand.

/** The programs that can turn an SVG into a PNG, in the order they are looked for. */
export const SVG_CONVERTERS = Object.freeze(['magick']);

// The picture is for looking at, so it does not need to be large.
const DENSITY = '144';
const LARGEST = '1600x1600>';

/**
 * Renders an SVG to a PNG with the first converter that is on PATH.
 *
 * The converter is started inside `folder` and is given plain file names only, so
 * nothing of the person's own path reaches its command line.
 *
 * @param {object} job
 * @param {string} job.folder the folder that holds the source and gets the picture
 * @param {string} job.source the SVG's file name inside the folder
 * @param {string} job.target the PNG's file name inside the folder
 * @param {(name: string) => string | null} job.findProgram
 * @param {(program: string, args: string[], options: { cwd: string }) => { ok: boolean, message: string }} job.runProgram
 * @returns {{ ok: true, converter: string } | { ok: false, converter: string | null, message: string }}
 */
export function renderSvg({ folder, source, target, findProgram, runProgram }) {
  const program = findProgram('magick');
  if (!program) return { ok: false, converter: null, message: 'no converter was found' };

  const args = ['-background', 'white', '-density', DENSITY, `svg:${source}`, '-flatten', '-resize', LARGEST, `png:${target}`];
  const result = runProgram(program, args, { cwd: folder });
  if (!result.ok) return { ok: false, converter: 'magick', message: result.message };
  return { ok: true, converter: 'magick' };
}
