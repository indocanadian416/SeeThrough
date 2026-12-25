<p><img src="assets/img/logo.svg" alt="SeeThrough logo: a simple eye" width="72" height="72"></p>

# SeeThrough

**Check for hidden orders before you give anything to an AI.**

People hide instructions in emails, web pages and files. You can't see them, but an AI assistant reads them and may obey. SeeThrough is a free page that shows you, side by side, what you see and what the AI reads.

**Live:** https://indocanadian416.github.io/SeeThrough/

![SeeThrough checking the made-up invoice email: a red banner says 1 hidden instruction found that an AI could obey, with What you see beside What the AI reads](assets/img/screenshot.png)

> SeeThrough is a helper, not a guarantee. "These checks found nothing hidden" does not prove something is harmless. It is independent and not affiliated with any AI company.

## How to use it

1. Copy the email, web page, CV or AI skill you want to check.
2. Paste it into the box and press **Check it**, or upload an HTML, `.eml`, Markdown or text file.
3. Compare what you see with what the AI reads. **Red** is hidden text that gives an AI an order. **Amber** is hidden, disguised or worth a second look, but may be harmless. **Grey** is an ordinary comment.

Not sure where to start? Press one of the four made-up examples: an invoice email, a job CV, a web page and an AI skill README.

- **Email:** in Gmail, open the message, choose the three-dot menu, then *Show original*, then *Copy to clipboard*.
- **Web page:** right-click, *View page source*, and copy everything.
- **AI skill or README:** on GitHub, open the file, choose *Raw*, and copy everything.

## Privacy

Nothing you paste leaves the browser tab. There is no server, account, analytics, cookies or storage, and no AI model. The page only loads its own files. Closing or reloading the tab clears everything, and **Clear** removes the text, the results and the previews at once.

## How it works

SeeThrough parses the content into an inert copy (nothing in it can run or load), copies it through allow-lists into a locked preview, and asks the browser which text a person can actually see. Anything hidden by styling, layout, colour or position, plus comments, picture descriptions, labels, hidden form values, invisible characters, disguised links and text only in an email's plain-text copy, is shown in "What the AI reads" and checked for English order wording.

- How it works: [docs/HOW_IT_WORKS.md](docs/HOW_IT_WORKS.md)
- Every check and pattern: [docs/CHECKS.md](docs/CHECKS.md) (built from the rule files)
- Security design: [docs/SECURITY_DESIGN.md](docs/SECURITY_DESIGN.md)
- Automated security review: [docs/SECURITY_REVIEW.md](docs/SECURITY_REVIEW.md)

## Limits

- It cannot read PDF or Word files, or text inside pictures.
- It cannot open a web address; paste the page source instead.
- Order wording is recognised in English only.
- It cannot see content that a website's own scripts add.
- A given AI tool may read the content differently.
- It can miss new tricks.

More in [docs/LIMITS.md](docs/LIMITS.md).

## Host your own copy

SeeThrough is plain HTML, CSS and JavaScript with no build step and no runtime packages.

1. Download or clone this repository: `git clone https://github.com/indocanadian416/SeeThrough.git`
2. Try it locally: `cd SeeThrough && node scripts/serve.mjs` and open http://127.0.0.1:4180/SeeThrough/ (Node 20 or later, no install needed).
3. To publish it on GitHub Pages: fork the repository, then in **Settings → Pages** set **Source** to **GitHub Actions**. The `Deploy` workflow publishes it after the `CI` workflow passes on `main`.

Any static web server works; serve only the public files (`index.html`, `404.html`, `manifest.webmanifest`, `.nojekyll`, `assets/`, `rules/`, `samples/`), as `node scripts/collect-site.mjs` does. Page paths are relative. The 404 page links to `/SeeThrough/`; change those links if you serve it elsewhere.

## Development

```sh
npm ci                      # test tools only (Playwright, Ajv)
npm run check               # banned-code check, rule files, generated docs
npm run test:unit           # unit tests
npx playwright install      # first time only
npm run test:e2e            # Chromium, Firefox and WebKit at 320, 390, 768 and 1280 pixels
```

- Contributing: [CONTRIBUTING.md](CONTRIBUTING.md) · Security: [SECURITY.md](SECURITY.md) · Tests: [tests/README.md](tests/README.md)

Never post real emails, CVs, web pages or secrets in an issue, pull request or test.

## Licence

MIT © 2026 Pratik. The Barlow Semi Condensed font is under the SIL Open Font License; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

Created by [Pratik](https://github.com/indocanadian416). Independent and not affiliated with any AI company. A helper, not a guarantee.
