# How SeeThrough works

Everything happens inside your browser tab. Nothing you paste is sent, stored or logged.

1. **What did you paste?** SeeThrough decides whether the content is a raw email (it starts with mail headers), Markdown (for example an AI skill or README), HTML, or plain text. An uploaded file's extension is used as the hint.
2. **Emails are opened up.** Headers are read, multipart sections are split, and base64 and quoted-printable parts are decoded. The HTML part is what a person sees. The plain-text copy is compared with it line by line; text only in the plain-text copy counts as hidden. Extra text parts and text outside the parts are listed too. Attachments other than text are not opened.
3. **An inert copy is made.** HTML is parsed with the browser's `DOMParser`, which builds a document where nothing runs or loads. Markdown is turned into a few simple elements. Then the content is copied, one node at a time, into the "What you see" frame. Only allowed elements, attributes and style properties are copied; scripts, embeds, media, links' addresses, form actions and refreshes are left behind and noted.
4. **Layout is measured.** The frame is laid out at 800 by 600 pixels. For every piece of text, SeeThrough asks the browser whether a person could see it: is it set not to display, invisible, see-through, under 4 px, squashed to nothing, off the page, clipped, the same colour as its background, inside a closed section, or covered by something on top?
5. **What the AI reads is built.** The page is walked in order. Visible text becomes plain paragraphs. Hidden text is grouped by the element that hides it. Comments, page titles and descriptions, picture descriptions, labels, hover text, hidden form values, templates, `noscript`, script and style text are added where they appear. Invisible characters are shown by name, and Unicode tag characters and variation-selector runs are decoded so hidden messages become readable.
6. **Each part is checked.** Text is normalised (invisible characters removed, look-alike letters mapped to ordinary ones) and matched against the patterns in `rules/patterns.json`. Links are compared with the address they really open. Words that mix alphabets are listed.
7. **Colours are chosen.** See [CHECKS.md](CHECKS.md) for the full list:
   - **Red**: hidden text with one strong sign (cancelling instructions, speaking to an AI, a risky command, skipping a safety check, key files) or signs from two or more groups.
   - **Amber**: hidden text with one weak sign or none, disguised links, invisible characters, look-alike letters, and order wording in plain sight ("worth a second look").
   - **Grey**: ordinary comments.
8. **The result is shown.** The banner summarises the counts. "What the AI reads" is drawn using only SeeThrough's own elements and styles, so pasted styles cannot hide or fake a red box.

If anything goes wrong, takes longer than 4 seconds, or goes past a limit, the page says **"This could not be checked"** and shows no partial result.

## Limits SeeThrough applies

| What | Limit |
|---|---|
| Pasted text | 1,000,000 characters |
| Uploaded file | 3 MB |
| Page items | 20,000 |
| Nesting | 200 levels |
| Style rules | 4,000 |
| Characters without a space | 20,000 |
| Email parts | 500 parts, 20 levels deep |
| Time | 4 seconds |
