# Contributing to SeeThrough

Thank you for helping. SeeThrough checks content people are about to give to an AI, so it has to be careful and honest.

## Ground rules

1. **Never post real content**: no real emails, CVs, web pages, people, companies or secrets, anywhere. Use small made-up examples with `.example` addresses and mark them as made-up.
2. **Security first, then honesty, then looks.** Treat every pasted character as an attack.
3. **No tools that create hidden instructions.** SeeThrough only finds them.
4. Never use the words "safe", "clean" or "secure" for a result.
5. Never change an expected test result just to make a test pass.

## Changing a rule

Rules live in `rules/patterns.json` (English order wording) and `rules/lookalikes.json` (look-alike letters).

1. Add or edit an entry with a plain `reason`, an `example_match` and an `example_no_match`. Example text must be harmless.
2. Patterns must use bounded repeats only (`{0,30}`, never `*`, `+` or `{2,}`), so they stay fast on hostile input.
3. Run `node scripts/validate-rules.mjs` and `node scripts/build-checks-doc.mjs` (which rebuilds `docs/CHECKS.md`).
4. Add a test, including a "no false alarm" case if the wording could appear in ordinary text.

## Code

Plain HTML, CSS and JavaScript modules, no framework and no build step. Read [docs/SECURITY_DESIGN.md](docs/SECURITY_DESIGN.md) first. In short:

- pasted markup is parsed only by `DOMParser` and copied node by node through allow-lists;
- everything shown is set with `textContent`;
- `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval`, `new Function`, string timers and dynamic `srcdoc` are banned, and `scripts/check-code.mjs` fails CI if any appears;
- keep the Content Security Policy as it is: no inline scripts or styles and no outside connections.

Run everything with `npm test`. See [tests/README.md](tests/README.md).

By contributing you agree that your work is released under the MIT licence and you follow the [Code of Conduct](CODE_OF_CONDUCT.md).
