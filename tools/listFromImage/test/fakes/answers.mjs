// What the fake AI tool answers. This file holds no test of its own.

const lines = (...text) => text.join('\n');

/** A list the parser reads without an error. */
export const GOOD_LIST = lines(
  '<!-- A plate with four holes. The thickness is taken from the note on the drawing. -->',
  '',
  '# Document',
  '',
  '- units: mm',
  '- tolerance: 0.01',
  '- layers:',
  '  - Plate: #4682b4',
  '',
  '# Element: BooleanDifference',
  '',
  '## Plate',
  '',
  '- LayerName: Plate',
  '- orientation: top',
  '- width: 120',
  '- height: 80',
  '- depth: 5',
  '',
  '## Holes',
  '',
  '- orientation: top',
  '- shape: circle',
  '- radius: 3',
  '- depth: through',
  '- positions: (-50, -30), (50, -30), (-50, 30), (50, 30)',
  '- actions: subtract',
  '',
);

/** The same list with one line the parser cannot read: a width that is not a number. */
export const LIST_WITH_ERROR = GOOD_LIST.replace('- width: 120', '- width: wide');

/** The list with more lines the parser cannot read than `LIST_WITH_ERROR` has. */
export const LIST_WITH_MORE_ERRORS = LIST_WITH_ERROR.replace('- height: 80', '- height: tall').replace('- radius: 3', '- radius: round');

/** The good list with one line the parser only warns about: an orientation it does not know. */
export const LIST_WITH_WARNING = GOOD_LIST.replace('- orientation: top\n- width: 120', '- orientation: sideways\n- width: 120');

/** The good list inside a fence, with a sentence before it and one after it. */
export const FENCED_ANSWER = lines(
  'Here is the list for the plate:',
  '',
  '```markdown',
  GOOD_LIST.trimEnd(),
  '```',
  '',
  'The thickness comes from the note on the drawing.',
  '',
);

/** An answer that holds no list. */
export const PROSE_ANSWER = 'I could not open the picture, so I cannot write a list for it.\n';

/** What the fake writes to standard error before it ends with a non-zero exit code. */
export const FAILURE_LINES = Array.from({ length: 25 }, (_, index) => `fake-ai: line ${index + 1} of what went wrong`);

/** The exit code of the answer named "exit". */
export const FAILURE_EXIT_CODE = 3;

/** What the fake reports when it is asked for the answer named "is-error". */
export const IS_ERROR_TEXT = 'There is an issue with the selected model. It may not exist or you may not have access to it.';
