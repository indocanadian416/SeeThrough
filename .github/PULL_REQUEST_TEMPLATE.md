## What this changes

## Checklist

- [ ] No real emails, CVs, web pages, people, companies or secrets. Example text uses `.example` addresses and is marked as made-up.
- [ ] No banned code (see `scripts/check-code.mjs`), no outside requests, no storage.
- [ ] New or changed rules have a plain reason and match / no-match examples, and I ran `node scripts/build-checks-doc.mjs`.
- [ ] `npm test` passes, and I did not change an expected result just to make a test pass.
