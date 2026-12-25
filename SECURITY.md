# Security policy

## Reporting a vulnerability

Please report security problems in SeeThrough privately, using GitHub's private vulnerability reporting:
https://github.com/indocanadian416/SeeThrough/security/advisories/new

Do not open a public issue for a vulnerability.

Examples of what to report:

- pasted content or a file that makes script run, opens a dialog, or moves the page;
- pasted content that makes the browser send a request anywhere;
- a way for pasted text to leave the browser tab (storage, the address bar, the title, the console);
- pasted content that hides or changes a red result, or makes SeeThrough say "These checks found nothing hidden" when something is hidden;
- content that freezes the page instead of stopping with "This could not be checked";
- a bypass of the Content Security Policy or the sandboxed previews.

## Never send real content

Do not include real emails, CVs, web pages, people's details or secrets in a report. Use a small made-up example with `.example` addresses.

## What is in scope

- The site at https://indocanadian416.github.io/SeeThrough/ and the code in this repository.

AI tools and assistants themselves are out of scope. Report those to their makers.

## Supported versions

Only the latest version on the `main` branch is supported.
