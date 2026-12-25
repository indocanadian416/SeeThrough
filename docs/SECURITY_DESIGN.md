# Security design

SeeThrough's whole job is to read hostile content. Every pasted character is treated as an attack. The design below must not be weakened.

## Nothing leaves the tab

- No server, account, database, analytics, trackers, outside scripts or fonts, service worker or AI model.
- Pasted content is never written to local or session storage, IndexedDB, cookies, the address, the title or the console.
- The page only fetches its own rule files and example files, by relative path, with `credentials: 'omit'` and `redirect: 'error'`.
- Rules are never loaded from another site or from a visitor.

## Content Security Policy

Set in a `<meta>` element before any script or style:

```
default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self' data:;
connect-src 'self'; manifest-src 'self'; frame-src 'none'; child-src 'none'; worker-src 'none';
object-src 'none'; base-uri 'none'; form-action 'none'; require-trusted-types-for 'script';
trusted-types seethrough
```

There are no inline scripts, inline styles or event attributes. One Trusted Types policy, `seethrough`, exists, and it is used only to hand text to `DOMParser`. Referrers are not sent (`no-referrer`), and outside links use `rel="noopener noreferrer"`.

Browsers log a notice when the policy blocks a pasted `style` attribute or `<base>` while the inert copy is parsed. That is the policy working; SeeThrough reads the style text itself and filters it.

## Parsing and copying

- Pasted HTML is parsed only by `DOMParser`, which never runs scripts or loads anything.
- The result is copied into the preview one node at a time through allow-lists of elements, attributes and style properties. Pasted markup is never written back as HTML.
- Banned everywhere: `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `eval`, `new Function`, string timers and dynamic `srcdoc`. `scripts/check-code.mjs` fails CI if any appears, and checks itself against examples of each.
- DOM properties are read through getters taken from the browser's prototypes at start-up, so pasted names and ids cannot clobber them.
- Removed: scripts, event handlers, link addresses (links are never clickable), form actions, embeds, frames, media, pictures (replaced with a "[Picture]" label), and refreshes.

## Styles

- Style text is read by the browser's own CSS parser (`CSSStyleSheet.replaceSync` and a detached element's style), never by string handling.
- Only allowed properties are copied. Values with `url(`, `image-set(`, `@import`, `@font-face`, `var(`, `attr(`, `env(`, backslash escapes, `expression`, bindings and similar are dropped.
- Only plain style rules and `@media` rules are copied, up to 4,000. Pseudo-element rules (which could add text with `content`) are dropped.
- Hiding styles that are not copied (filters, masks, blend modes and similar) are treated as hiding the text, so dropping them cannot hide a finding.

## The two frames

- Both are `<iframe sandbox="allow-same-origin" srcdoc="">`: no scripts, forms, pop-ups or navigation. The page checks these attributes before it starts and refuses to work if they differ.
- They are styled through constructed style sheets, so no inline styles are needed.
- "What you see" holds the filtered copy. "What the AI reads" holds only SeeThrough's own elements and classes, with text set by `textContent`. Pasted CSS never reaches it, so it cannot hide or fake a red box.

## Overload and failure

Limits: 1,000,000 characters, 3 MB files, 20,000 items, 200 nesting levels, 4,000 style rules, 20,000 characters without a space, 500 email parts and 4 seconds. Patterns use bounded repeats only, enforced when rules load. The check yields to the browser regularly so the page stays responsive, and a newer check cancels an older one. Any error or limit gives **"This could not be checked"**, never a partial result.

## Framing

If the page is shown inside another site's frame, the checker switches off and shows a link to open SeeThrough directly. A `<meta>` policy cannot set `frame-ancestors`, and GitHub Pages does not allow custom headers, so this check is done by script.

## Browser support

Trusted Types is used where the browser supports it. Where it is not supported (for example in some Firefox and Safari versions) the rest of the design still applies: the banned-code check, the allow-list copy and the sandboxed frames do not depend on it.
