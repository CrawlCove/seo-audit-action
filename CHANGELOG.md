# Changelog

## 1.1.9 (2027-01-01)

- Runs seo-crawler-cli v1.2.11 by default. A link the site writes to itself with `http://`, or with or
  without `www`, is now followed, so the page behind it is checked. A site with such links may see
  more pages checked, and faults on them, than before.

## 1.1.8 (2026-12-28)

- Runs seo-crawler-cli v1.2.10 by default. A preview whose address redirects to its own login page is no
  longer shown as "✅ passed": the summary says a sign-in page was checked, not the site. The exit code is unchanged.

## 1.1.7 (2026-12-28)

- Runs seo-crawler-cli v1.2.9 by default. Sites that cannot read `accept-language: *`
  answered 404 on every page, and the check failed on links that work.
- A page that gives no answer is asked once more before links to it count as broken.
- A page that refuses the crawler (401, 403, 418 or 429) is no longer a broken link. The summary lists
  such pages, and says so when the start address itself refused and nothing was checked.

## 1.1.6 (2026-12-26)

- Runs seo-crawler-cli v1.2.8 by default. A `noindex` in a second `robots` tag, a
  `googlebot` tag or the `X-Robots-Tag` header is counted and listed with the place
  it was found. Before, such a page passed.
- Vercel and Netlify send the noindex header on every preview page. The summary says
  so and does not count it, so a check on a preview still passes.

## 1.1.5 (2026-12-26)

- Runs seo-crawler-cli v1.2.7 by default. A `url` that redirects to the same site
  under another spelling (`https://example.com` to `https://www.example.com`) is
  crawled there. It used to check one page and pass.
- A `url` that redirects to another site, such as the login page of a protected
  preview, is no longer shown as passed: the summary and the comment say that the
  site was not crawled, and where the address went. The exit code is unchanged.

## 1.1.4 (2026-12-25)

- Runs seo-crawler-cli v1.2.6 by default. A preview URL that cannot be reached is
  reported as that, with the reason, instead of "robots.txt disallows". `url` can
  be given without `https://`.

## 1.1.3 (2026-12-25)

- Runs seo-crawler-cli v1.2.5 by default. CSV output guards a formula that sits
  behind a space, as well as one at the start of a cell.

## 1.1.2 (2026-12-25)

- Runs seo-crawler-cli v1.2.4 by default. On a site with a `<base href>` tag,
  good relative links on inner pages are no longer reported as broken.

## 1.1.1 (2026-12-24)

- Runs seo-crawler-cli v1.2.3 by default. A link to a PDF or image on a host that
  closes its connections no longer ends the crawl with an error, and older page
  encodings are read correctly.
- Missing titles counts HTML pages only. Every linked PDF, image and feed used to
  add one, which could fail the check on a site with no missing titles. If you set
  `threshold` to allow for that, you can lower it.

## 1.1.0 (2026-11-20)

- Runs seo-crawler-cli v1.2.0 by default, which counts each dead link once
  (before, one dead link read as 2) and counts missing titles and noindex only
  on pages that answered 2xx. The `broken-links`, `missing-titles` and `noindex`
  outputs can be lower than under 1.0.x for the same site; pin
  `cli-version: v1.1.3` to keep the old counting.
- The PR comment's lists match the counts: each dead link appears once with the
  status it got, and a 404 page's own title or noindex is no longer listed.

## 1.0.2 (2026-11-16)

- Shorter `action.yml` description, to fit the GitHub Marketplace limit of 125
  characters. No behaviour change.

## 1.0.1 (2026-09-29)

- `cli-version` defaults to crawlcove-cli v1.1.3 (versioned user agent pointing
  at crawlcove.com).

## 1.0.0 — 2026-09-29

Initial release.

- Composite action wrapping [crawlcove-cli](https://github.com/CrawlCove/seo-crawler-cli)
  v1.1.2: crawls `url` up to `max-pages`, fails the check when the `fail-on`
  checks (broken-links, missing-titles, noindex, redirect-chains) reach
  `threshold`.
- Job summary plus a single, self-updating pull-request comment (opt out with
  `comment: 'false'`), listing every broken link, missing title, noindex page
  and redirect chain (first 25 each), and the URLs robots.txt kept us out of.
- Outputs: `exit-code`, `pages`, `broken-links`, `missing-titles`, `noindex`,
  `redirect-chains`, `report-path` (the full JSON report).
- `ignore-robots` for staging hosts behind a blanket `Disallow: /`.
- Example workflows for Vercel/Netlify previews, a Next.js build served in the
  job, and a scheduled WordPress staging crawl.
