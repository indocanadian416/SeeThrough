// Limits that keep a check from freezing the page. When one is passed, the
// check stops and says "This could not be checked" instead of showing part of a result.
export const LIMITS = Object.freeze({
  chars: 1000000,          // characters in the box
  fileBytes: 3 * 1024 * 1024,
  items: 20000,            // page items: elements, comments and text pieces
  depth: 200,              // nesting levels
  cssRules: 4000,          // style rules across all style blocks
  token: 20000,            // characters in a row without a space
  mimeParts: 500,          // parts in one email
  mimeDepth: 20,           // emails inside emails
  timeMs: 4000,            // stop before 5 seconds
  shownText: 4000,         // characters shown in one box of "What the AI reads"
  listedPerType: 100,      // findings listed per kind (all are counted)
});

// The width the "What you see" frame is laid out at while hidden text is measured,
// so results do not depend on the size of your screen.
export const MEASURE_WIDTH = 800;
export const MEASURE_HEIGHT = 600;
