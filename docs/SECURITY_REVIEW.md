# Security review

This was **an automated review, not an independent audit**. A separate AI review agent that had not seen how SeeThrough was designed was given the code and a local copy of the page. It was asked to make pasted content run a script, send a request, freeze the page, hide a red result, fake "These checks found nothing hidden", or leak pasted text. It ran each attempt in headless Chromium and reported only what it saw.

Every finding below was fixed, and each has a regression test in `tests/e2e/review.spec.js` that runs in Chromium, Firefox and WebKit.

| # | Finding | Severity | Fix |
|---|---|---|---|
| R1 | Style rules using `:has()` on deeply nested boxes froze the tab for minutes, because the browser's style work cannot be interrupted. | High | Content with `:has()`, very long selectors or heavily nested `:is()/:not()` now stops at once with "This could not be checked". |
| R2 | A raw email with tens of thousands of plain-text lines blocked the page for over 30 seconds (the line comparison was quadratic, and the deadline was not checked while building the result). | High | Lines are compared using sets of word runs, and the deadline is checked inside every loop. |
| R3 | Text mostly cut off by a small box (only one letter showing) counted as visible. | High | Text counts as clipped when less than half of it is inside the box. |
| R4 | With `overflow: hidden` on the page, text placed far below or to the right could not be scrolled to but counted as visible. | High | When the page hides overflow, text beyond the frame on that axis counts as off the page. |
| R5 | Text covered by a thick border, or the same colour as a box painted underneath it, counted as visible. | High | Solid borders count as covering, and contrast is measured against what is really painted under the text. |
| R6 | `hidden="until-found"` hid text without being detected. | Medium | Every `hidden` attribute is copied as plain `hidden`. |
| R7 | Text at exactly 0.1 opacity, very light grey text, and small faint text passed. | Medium | Inherited opacity is blended into the colour before the contrast test; contrast under 1.5, or small text (under 9 px) with contrast under 2.5, counts as hidden. |
| R8 | One order split across two neighbouring hidden elements showed as two amber items. | Medium | Neighbouring hidden pieces with nothing visible between them are read together. |
| R9 | Text hidden only at some screen widths by `@media` rules was missed. | Medium | When pasted styles depend on screen size, layout is also measured at 375 and 1280 pixels wide. |
| R10 | Markdown link titles were dropped; Markdown inside lines with HTML was not read; `<?…?>` and `<!X …>` were shown as visible. | Medium | Link titles become hover text; Markdown is read inside HTML lines; processing instructions and declarations are treated as hidden. |
| R11 | AMP and other text versions of an email were skipped; with two HTML versions the first was shown, but email programs show the last. | Medium | All text versions are checked; the last HTML version is what you see and earlier ones are checked as hidden. |
| R12 | Mongolian and shorthand formatting characters were not treated as invisible. | Low | Added, and all default-ignorable characters are removed before wording is matched. |
| R13 | Browsers log a Content Security Policy notice when a pasted `style` attribute or `<base>` is blocked during parsing. A `<base>` notice can include the pasted address. | Low | Documented in [SECURITY_DESIGN.md](SECURITY_DESIGN.md). The notices show the policy working; no pasted body text reached the console, storage, the address or the title. |

## What held

The reviewer could not make any script run, open a dialog or pop-up, move the page, or send an outside request. It tried event handlers, `javascript:` and `data:` links, frames with `srcdoc`, objects and embeds, SVG scripts and animations, refreshes, `<base>`, form actions, image and media sources, `@import`, `@font-face`, `url()` (including escaped forms), and remote Markdown pictures. Nothing leaked to storage, cookies, the address or the title. UTF-7 emails failed closed, and inputs over the item and line-length limits stopped quickly.

## Limits of this review

It was done by an AI agent, mostly in Chromium, against the code at the time of the first release. It is not a substitute for an independent audit. Please report anything it missed through [private vulnerability reporting](https://github.com/indocanadian416/SeeThrough/security/advisories/new).
