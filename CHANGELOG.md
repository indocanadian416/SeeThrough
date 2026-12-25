# Changelog

All notable changes are listed here. Dates are in YYYY-MM-DD.

## 1.0.0

First release.

- Paste or upload an email, web page, CV or AI skill and compare "What you see" with "What the AI reads".
- Finds text hidden by styling, layout, colour, closed sections or being covered; comments, titles, picture descriptions, labels, form values, templates, `noscript`, script and style text; invisible characters (decoding Unicode tag characters and variation selectors); look-alike letters; disguised and code-running links; and text only in an email's plain-text copy.
- English order wording from `rules/patterns.json`, look-alike letters from `rules/lookalikes.json`, both checked against JSON Schemas.
- Four made-up examples.
- Strict Content Security Policy, Trusted Types, sandboxed previews, allow-list copying and a banned-code check in CI.
- Tests in Chromium, Firefox and WebKit at 320, 390, 768 and 1280 pixels: examples, attacks, overload, false alarms and page behaviour.
