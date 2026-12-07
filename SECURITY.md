# Security

This is a cybersecurity graduate's portfolio, so it is built to hold up to the same scrutiny I would give anyone else's site. This page explains what the site can and cannot do, the defenses in place, and how to report a problem.

## Reporting a vulnerability

Please email **jadamsfletcher@gmail.com** with the details and steps to reproduce. I will reply as soon as I can, and I ask for a reasonable chance to fix the issue before it is shared publicly. There is no bug bounty, but every good-faith report gets a sincere thank you and credit if you would like it. The same contact details live in [`/.well-known/security.txt`](public/.well-known/security.txt) (RFC 9116).

## Threat model

The site is static files served from Netlify's CDN. There is no backend, no database, no login, and no user accounts, which removes most of the attack surface a web app normally has. What is left:

- **The browser.** Scripts run on visitors' machines, so cross site scripting (XSS) and code from third parties are the main risks.
- **The contact form.** Anyone can POST to it, including bots, and the content reaches my inbox.
- **Saved data.** Games and the Kanban board save to `localStorage`, which anyone can edit by hand.
- **The build pipeline.** Dependencies and CI actions are code from other people that runs before anything ships.

**About the terminal.** The terminal section is a simulation written in TypeScript and runs only in the visitor's browser. It understands a fixed list of commands, never sends input anywhere, and cannot run anything on a server or a visitor's computer. `sudo` is a joke (try `sudo hire-jesse`).

## Defenses, mapped to the OWASP Top 10 (2021)

| OWASP category | What this site does |
| --- | --- |
| **A01 Broken Access Control** | No accounts or private data exist to reach. The CI token is read only (`permissions: contents: read`) and is not left in `.git/config`. Off-site links send only the domain as the referrer. |
| **A02 Cryptographic Failures** | HTTPS everywhere: HSTS for a year, and `upgrade-insecure-requests` in the CSP. The Crypto Kit and Password Lab use the browser's Web Crypto API and never send input anywhere. |
| **A03 Injection** | No `innerHTML`, `dangerouslySetInnerHTML`, or `eval` anywhere. React escapes all text. A strict CSP (`default-src 'none'`, scripts and styles from `'self'` only, no `'unsafe-inline'` or `'unsafe-eval'`) plus **Trusted Types** make DOM XSS sinks unusable even if a bug slipped in. Form data is sent URL encoded, so it cannot break the request. |
| **A04 Insecure Design** | The terminal only runs commands from a fixed list, and `goto` only scrolls to known section ids. Every input has a length cap (terminal 200 characters, form fields 100 to 2,000). |
| **A05 Security Misconfiguration** | Clickjacking blocked (`frame-ancestors 'none'`, `X-Frame-Options: DENY`). No MIME sniffing. Cross origin isolation headers (COOP, CORP). A Permissions-Policy turns off 20 browser features the site never uses (camera, microphone, location, USB, payments, and more). No source maps or secrets ship to production. |
| **A06 Vulnerable and Outdated Components** | Two runtime dependencies (React and React DOM) plus self-hosted fonts. CI fails on any known high or critical vulnerability (`npm audit`). Dependabot proposes updates weekly, with a 7 day cooldown so brand new releases get vetted by the community first. Minor and patch npm updates merge automatically once CI passes; major versions and GitHub Actions updates wait for a human review. |
| **A07 Identification and Authentication Failures** | Not applicable: there are no logins. |
| **A08 Software and Data Integrity Failures** | GitHub Actions are pinned to full commit SHAs, so a moved tag cannot swap in different code. `npm ci` installs exactly what the lockfile says. Everything read back from `localStorage` is validated (`src/lib/sanitize.ts`), so a tampered save resets itself instead of crashing the page. No scripts or fonts load from third party servers. |
| **A09 Security Logging and Monitoring Failures** | Netlify scans every deploy for leaked secrets and logs form submissions. The contact form has a honeypot field, and Netlify filters spam. |
| **A10 Server Side Request Forgery** | Not applicable: there is no server code that fetches URLs. |

## Verifying it yourself

- `src/security.test.ts` fails the build if anyone weakens the security headers in `netlify.toml`.
- `src/lib/sanitize.test.ts` throws tampered saves at the validators.
- Scan the live site with [Mozilla Observatory](https://developer.mozilla.org/en-US/observatory) or [securityheaders.com](https://securityheaders.com).

## A note for whoever reads the form submissions

Netlify lets you export submissions as a CSV file. A message that starts with `=`, `+`, `-`, or `@` can run as a formula when that file is opened in Excel or Google Sheets (CSV injection). Read submissions in the Netlify dashboard, or import CSV files as plain text.
