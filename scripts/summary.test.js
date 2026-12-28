const test = require('node:test')
const assert = require('node:assert/strict')
const { renderSummary } = require('./summary.js')

function page(overrides) {
  return {
    url: 'https://acme.test/',
    finalUrl: 'https://acme.test/',
    statusCode: 200,
    redirectHops: 0,
    fetchError: null,
    title: 'Title',
    titleLength: 5,
    metaDescription: null,
    metaLength: null,
    h1Count: 1,
    canonical: null,
    robotsMeta: null,
    indexable: true,
    brokenInternalLinks: [],
    ...overrides
  }
}

function report(pages, extra = {}) {
  return {
    seedUrl: 'https://acme.test/',
    crawledAt: '2026-09-29T00:00:00.000Z',
    maxPages: 100,
    pageCount: pages.length,
    truncated: false,
    robotsIgnored: false,
    robotsBlocked: [],
    summary: { brokenLinks: 0, missingTitles: 0, noindex: 0, redirectChains: 0 },
    pages,
    ...extra
  }
}

const ALL = 'broken-links,missing-titles,noindex,redirect-chains'

test('a clean crawl renders as passed with every count zero and no details blocks', () => {
  const md = renderSummary({ report: report([page({})]), exitCode: 0, url: 'https://acme.test/', failOn: ALL, threshold: '1', stderr: '' })
  assert.match(md, /^## CrawlCove SEO crawl: ✅ passed/)
  assert.match(md, /Crawled \*\*1\*\* page from `https:\/\/acme.test\/`\./)
  assert.match(md, /\| Broken links \| 0 \| yes \|/)
  assert.doesNotMatch(md, /<details>/)
  assert.match(md, /utm_source=github&utm_medium=referral&utm_campaign=seo-audit-action/)
})

test('a preview that redirects to a login page elsewhere is not shown as passed, and its token stays out', () => {
  const r = report([page({ finalUrl: 'https://login.test/sso?nonce=secret' })], { redirectedOffSite: 'https://login.test/sso?nonce=secret' })
  const md = renderSummary({ report: r, exitCode: 0, url: 'https://acme.test/', failOn: ALL, threshold: '1', stderr: '' })
  assert.match(md, /^## CrawlCove SEO crawl: ⚠️ the site was not crawled/)
  assert.match(md, /redirects to another site, `https:\/\/login.test\/sso`, so only that one page was checked/)
  assert.doesNotMatch(md, /secret|passed/)
})

test('a preview that redirects to its own login page is not shown as passed', () => {
  const r = report([page({ finalUrl: 'https://acme.test/login?next=secret' })], { redirectedToSignIn: 'https://acme.test/login?next=secret' })
  const md = renderSummary({ report: r, exitCode: 0, url: 'https://acme.test/', failOn: ALL, threshold: '1', stderr: '' })
  assert.match(md, /^## CrawlCove SEO crawl: ⚠️ a sign-in page was checked, not the site/)
  assert.match(md, /sent the crawler to a sign-in page, `https:\/\/acme.test\/login`, so the pages behind it were not checked/)
  assert.doesNotMatch(md, /secret|passed/)
})

test('a failed crawl lists each dead link once, with the status it got, and the gated total', () => {
  const r = report(
    [
      page({ brokenInternalLinks: ['https://acme.test/missing'] }),
      page({ url: 'https://acme.test/missing', finalUrl: 'https://acme.test/missing', statusCode: 404, title: null, titleLength: null, indexable: false, robotsMeta: 'noindex' }),
      page({ url: 'https://acme.test/brochure.pdf', finalUrl: 'https://acme.test/brochure.pdf', title: null, titleLength: null, h1Count: null, indexable: false }),
      page({ url: 'https://acme.test/notitle', finalUrl: 'https://acme.test/notitle', title: null, titleLength: null })
    ],
    { summary: { brokenLinks: 1, missingTitles: 1, noindex: 0, redirectChains: 0 } }
  )
  const md = renderSummary({ report: r, exitCode: 1, url: 'https://acme.test/', failOn: 'broken-links', threshold: '1', stderr: '' })
  assert.match(md, /^## CrawlCove SEO crawl: ❌ failed/)
  assert.match(md, /The gated checks total \*\*1\*\*, threshold 1\./)
  assert.match(md, /\| Broken links \| 1 \| yes \|/)
  assert.match(md, /\| Missing titles \| 1 \| no \|/)
  assert.match(md, /<details><summary>Broken links \(1\)<\/summary>/)
  assert.match(md, /- `https:\/\/acme.test\/` → `https:\/\/acme.test\/missing` \(HTTP 404\)/)
  // the 404 page is not listed again on its own, and its title/noindex do not count
  assert.doesNotMatch(md, /- `https:\/\/acme.test\/missing` \(/)
  assert.match(md, /<details><summary>Missing titles \(1\)<\/summary>/)
  assert.doesNotMatch(md, /Noindex pages \(/)
})

test('a failed page that nothing links to is listed on its own', () => {
  const r = report(
    [page({}), page({ url: 'https://acme.test/sold-out', finalUrl: 'https://acme.test/sold-out', statusCode: 404 })],
    { summary: { brokenLinks: 1, missingTitles: 0, noindex: 0, redirectChains: 0 } }
  )
  const md = renderSummary({ report: r, exitCode: 1, url: 'https://acme.test/', failOn: ALL, threshold: '1', stderr: '' })
  assert.match(md, /<details><summary>Broken links \(1\)<\/summary>/)
  assert.match(md, /- `https:\/\/acme.test\/sold-out` \(HTTP 404\)/)
})

test('fail-on none gates nothing', () => {
  const md = renderSummary({ report: report([page({})]), exitCode: 0, url: 'x', failOn: 'none', threshold: '1', stderr: '' })
  assert.match(md, /\| Broken links \| 0 \| no \|/)
  assert.match(md, /\| Redirect chains \(2\+ hops\) \| 0 \| no \|/)
})

test('robots-blocked URLs are listed and an ignored robots.txt is disclosed', () => {
  const blocked = renderSummary({ report: report([page({})], { robotsBlocked: ['https://acme.test/private'] }), exitCode: 0, url: 'x', failOn: ALL, threshold: '1', stderr: '' })
  assert.match(blocked, /Skipped because robots.txt disallows them \(1\)/)
  assert.match(blocked, /- `https:\/\/acme.test\/private`/)
  const ignored = renderSummary({ report: report([page({})], { robotsIgnored: true }), exitCode: 0, url: 'x', failOn: ALL, threshold: '1', stderr: '' })
  assert.match(ignored, /robots.txt was ignored for this crawl/)
})

test('long lists are capped at 25 with a pointer to the JSON report', () => {
  const pages = Array.from({ length: 30 }, (_, i) => page({ url: `https://acme.test/p${i}`, title: null }))
  const md = renderSummary({ report: report(pages, { summary: { brokenLinks: 0, missingTitles: 30, noindex: 0, redirectChains: 0 } }), exitCode: 1, url: 'x', failOn: ALL, threshold: '1', stderr: '' })
  assert.match(md, /Missing titles \(30\)/)
  assert.match(md, /…and 5 more in the JSON report/)
})

test('a missing report renders the could-not-run state with the CLI stderr', () => {
  const md = renderSummary({ report: null, exitCode: 2, url: 'https://acme.test/', failOn: ALL, threshold: '1', stderr: 'crawlcove: robots.txt disallows https://acme.test/ for this crawler.' })
  assert.match(md, /^## CrawlCove SEO crawl: ⚠️ could not run/)
  assert.match(md, /exit code 2/)
  assert.match(md, /robots.txt disallows/)
})

test('a noindex is listed with the place it was found, and a preview host\'s own header is explained instead', () => {
  const render = (pages, extra) => renderSummary({ report: report(pages, extra), exitCode: 0, url: 'https://acme.test/', failOn: ALL, threshold: '1', stderr: '' })
  const mixed = render([
    page({}),
    page({ url: 'https://acme.test/a', googlebotMeta: 'noindex', indexable: false }),
    page({ url: 'https://acme.test/b', xRobotsTag: 'none', indexable: false }),
    page({ url: 'https://acme.test/c', xRobotsTag: 'otherbot: noindex' }),
    page({ url: 'https://acme.test/d', robotsMeta: 'max-image-preview: none' })
  ])
  assert.match(mixed, /acme\.test\/a`: googlebot tag `noindex`/)
  assert.match(mixed, /acme\.test\/b`: X-Robots-Tag header `none`/)
  assert.doesNotMatch(mixed, /acme\.test\/[cd]`/)
  const preview = render([page({ xRobotsTag: 'noindex', indexable: false })], { noindexHeaderEverywhere: true })
  assert.match(preview, /normal on a preview address/)
  assert.doesNotMatch(preview, /Noindex pages \(1\)/)
})

test('pages that refuse the crawler are listed on their own, and a refused start says nothing was checked', () => {
  const start = page({})
  const locked = page({ url: 'https://acme.test/members', statusCode: 403, title: null, h1Count: null, indexable: false })
  const some = renderSummary({ report: report([start, locked], { refused: [locked.url] }), exitCode: 0, url: 'x', failOn: ALL, threshold: '1', stderr: '' })
  assert.match(some, /✅ passed/)
  assert.match(some, /Refused the crawler, so not checked \(1\)/)
  assert.doesNotMatch(some, /HTTP 403/)
  const none = renderSummary({ report: report([{ ...start, statusCode: 403 }], { refused: [start.url], seedUrl: start.url }), exitCode: 1, url: 'x', failOn: ALL, threshold: '1', stderr: '' })
  assert.match(none, /❌ failed, the site refused the crawler/)
  assert.match(none, /nothing was checked/)
  assert.doesNotMatch(none, /gated checks total/)
})
