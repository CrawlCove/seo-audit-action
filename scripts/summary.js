#!/usr/bin/env node
/**
 * Turns a crawlcove JSON report into the Markdown posted to the job summary and
 * the PR comment, and writes the count outputs to $GITHUB_OUTPUT when set.
 *
 * Usage: node summary.js <report.json> [stderr.txt]
 * Env:   CRAWL_EXIT_CODE, INPUT_URL, INPUT_FAIL_ON, INPUT_THRESHOLD, GITHUB_OUTPUT
 *
 * No dependencies: this runs inside the consumer's workflow, so it must not
 * need an npm install of its own.
 */
const fs = require('node:fs')

const MAX_LISTED = 25
const CRAWLCOVE_URL = 'https://crawlcove.com/?utm_source=github&utm_medium=referral&utm_campaign=seo-audit-action'
const CLI_URL = 'https://github.com/CrawlCove/seo-crawler-cli'

/** Build the Markdown for a report. Pure — exported for tests. */
function renderSummary({ report, exitCode, url, failOn, threshold, stderr }) {
  const gating = new Set(
    failOn === 'none' ? [] : String(failOn).split(',').map((s) => s.trim()).filter(Boolean)
  )
  const lines = []

  if (!report) {
    lines.push('## CrawlCove SEO crawl: ⚠️ could not run')
    lines.push('')
    lines.push(`The crawl of ${url ? `\`${url}\`` : 'the start URL'} produced no report (exit code ${exitCode}).`)
    if (stderr && stderr.trim()) {
      lines.push('')
      lines.push('```')
      lines.push(stderr.trim())
      lines.push('```')
    }
    lines.push('')
    lines.push(footer())
    return lines.join('\n')
  }

  const s = report.summary
  // Since crawlcove-cli 1.2.7: a protected preview sends the crawler to a login page on
  // another site. That is one page checked, so it must not read as a clean site.
  const offSite = report.redirectedOffSite ? withoutQuery(report.redirectedOffSite) : null
  // Since 1.2.10: the same, when the login page is on the site itself.
  const signIn = report.redirectedToSignIn ? withoutQuery(report.redirectedToSignIn) : null
  // Since 1.2.9 a page that answers 401, 403, 418 or 429 is listed in `refused`, not counted as broken.
  const refused = new Set(report.refused ?? [])
  const startRefused = refused.has(report.seedUrl)
  const status = startRefused ? (exitCode === 0 ? '⚠️ the site refused the crawler' : '❌ failed, the site refused the crawler') : exitCode === 0 ? (offSite ? '⚠️ the site was not crawled' : signIn ? '⚠️ a sign-in page was checked, not the site' : '✅ passed') : exitCode === 1 ? '❌ failed' : '⚠️ could not run'
  lines.push(`## CrawlCove SEO crawl: ${status}`)
  lines.push('')
  lines.push(
    `Crawled **${report.pageCount}** page${report.pageCount === 1 ? '' : 's'} from \`${report.seedUrl}\`` +
      (report.truncated ? ` (stopped at max-pages ${report.maxPages})` : '') +
      '.' +
      (exitCode === 1 && !startRefused
        ? ` The gated checks total **${gatedTotal(s, gating)}**, threshold ${threshold}.`
        : '')
  )
  if (startRefused) {
    lines.push('')
    lines.push(
      `\`${report.seedUrl}\` refused the crawler, so nothing was checked. ` +
        'If the preview is protected, give the action an address that opens without signing in, or let the crawler through the firewall.'
    )
  }
  if (offSite) {
    lines.push('')
    lines.push(
      `\`${report.seedUrl}\` redirects to another site, \`${offSite}\`, so only that one page was checked. ` +
        'If this is a login page, give the action an address that opens without signing in.'
    )
  }
  if (signIn) {
    lines.push('')
    lines.push(
      `\`${report.seedUrl}\` sent the crawler to a sign-in page, \`${signIn}\`, so the pages behind it were not checked. ` +
        'Give the action an address that opens without signing in.'
    )
  }
  if (report.noindexHeaderEverywhere) {
    lines.push('')
    lines.push(
      'Every page sends the header `X-Robots-Tag: noindex`. That is normal on a preview address and is not counted. ' +
        'On a live site it keeps every page out of Google.'
    )
  }
  lines.push('')
  lines.push('| Check | Count | Fails the build |')
  lines.push('|---|---:|:---:|')
  lines.push(row('Broken links', s.brokenLinks, gating.has('broken-links')))
  lines.push(row('Missing titles', s.missingTitles, gating.has('missing-titles')))
  lines.push(row('Noindex pages', s.noindex, gating.has('noindex')))
  lines.push(row('Redirect chains (2+ hops)', s.redirectChains, gating.has('redirect-chains')))

  // Lists follow crawlcove-cli 1.2.0's counting, so each list's length matches its row:
  // a dead link is listed once on the page that links to it (with the status it got),
  // a failed page only on its own when nothing crawled links to it, and titles and
  // noindex only for pages that answered 2xx. Since 1.2.3 a linked PDF, image or feed
  // (h1Count is null) has no title to miss.
  const failure = new Map(
    report.pages
      .filter((p) => !refused.has(p.url) && (p.fetchError !== null || (p.statusCode !== null && p.statusCode >= 400)))
      .map((p) => [p.url, p.fetchError ?? `HTTP ${p.statusCode}`])
  )
  const linked = new Set()
  const brokenLinks = []
  for (const p of report.pages) {
    for (const target of p.brokenInternalLinks) {
      linked.add(target)
      brokenLinks.push(`\`${p.url}\` → \`${target}\`` + (failure.has(target) ? ` (${failure.get(target)})` : ''))
    }
  }
  const brokenPages = [...failure].filter(([u]) => !linked.has(u)).map(([u, why]) => `\`${u}\` (${why})`)
  const ok = (p) => p.statusCode !== null && p.statusCode >= 200 && p.statusCode < 300
  const missingTitles = report.pages.filter((p) => ok(p) && p.h1Count !== null && (!p.title || p.title.trim() === '')).map((p) => `\`${p.url}\``)
  // Since 1.2.8 a googlebot tag and the X-Robots-Tag header count too, except a header
  // that every page sends (a preview host's own).
  const says = (v) => /(^|[\s,:])(noindex|none)\b/i.test((v ?? '').replace(/max-[a-z-]+\s*:\s*[^\s,]+/gi, ''))
  const why = (p) => [
    says(p.robotsMeta) && `\`${p.robotsMeta}\``,
    says(p.googlebotMeta) && `googlebot tag \`${p.googlebotMeta}\``,
    !report.noindexHeaderEverywhere && p.h1Count !== null && p.indexable === false && says(p.xRobotsTag) && `X-Robots-Tag header \`${p.xRobotsTag}\``
  ].filter(Boolean)
  const noindex = report.pages
    .filter((p) => ok(p) && why(p).length > 0)
    .map((p) => `\`${p.url}\`: ${why(p).join(', ')}`)
  const chains = report.pages
    .filter((p) => p.redirectHops >= 2)
    .map((p) => `\`${p.url}\` → \`${p.finalUrl}\` (${p.redirectHops} hops)`)

  lines.push(...details('Broken links', [...brokenLinks, ...brokenPages]))
  lines.push(...details('Missing titles', missingTitles))
  lines.push(...details('Noindex pages', noindex))
  lines.push(...details('Redirect chains', chains))

  if (refused.size > 0 && !startRefused) {
    lines.push(...details(`Refused the crawler, so not checked (${refused.size})`, [...refused].map((u) => `\`${u}\``), true))
  }

  if (report.robotsIgnored) {
    lines.push('')
    lines.push('_robots.txt was ignored for this crawl (`ignore-robots: true`)._')
  } else if (report.robotsBlocked && report.robotsBlocked.length > 0) {
    lines.push(
      ...details(
        `Skipped because robots.txt disallows them (${report.robotsBlocked.length})`,
        report.robotsBlocked.map((u) => `\`${u}\``),
        true
      )
    )
  }

  lines.push('')
  lines.push(footer())
  return lines.join('\n')
}

function gatedTotal(summary, gating) {
  const key = { 'broken-links': 'brokenLinks', 'missing-titles': 'missingTitles', noindex: 'noindex', 'redirect-chains': 'redirectChains' }
  let total = 0
  for (const g of gating) if (key[g]) total += summary[key[g]]
  return total
}

function row(label, count, gates) {
  return `| ${label} | ${count} | ${gates ? 'yes' : 'no'} |`
}

function details(title, items, skipCountInTitle = false) {
  if (items.length === 0) return []
  const shown = items.slice(0, MAX_LISTED)
  const out = ['', `<details><summary>${skipCountInTitle ? title : `${title} (${items.length})`}</summary>`, '']
  for (const item of shown) out.push(`- ${item}`)
  if (items.length > shown.length) out.push(`- …and ${items.length - shown.length} more in the JSON report`)
  out.push('', '</details>')
  return out
}

/** Login redirects carry one-time tokens in the query, and this text can end up in a public comment. */
function withoutQuery(url) {
  return url.replace(/[?#].*$/s, '')
}

function footer() {
  return `See every page, every finding and the fixes ranked in [Crawl Cove](${CRAWLCOVE_URL}). Crawled by [seo-crawler-cli](${CLI_URL}).`
}

function writeOutputs(report) {
  const file = process.env.GITHUB_OUTPUT
  if (!file) return
  const s = report ? report.summary : null
  const kv = {
    pages: report ? report.pageCount : 0,
    'broken-links': s ? s.brokenLinks : 0,
    'missing-titles': s ? s.missingTitles : 0,
    noindex: s ? s.noindex : 0,
    'redirect-chains': s ? s.redirectChains : 0
  }
  fs.appendFileSync(file, Object.entries(kv).map(([k, v]) => `${k}=${v}\n`).join(''))
}

function main() {
  const [reportPath, stderrPath] = process.argv.slice(2)
  let report = null
  if (reportPath && fs.existsSync(reportPath)) {
    report = JSON.parse(fs.readFileSync(reportPath, 'utf8'))
  }
  const stderr = stderrPath && fs.existsSync(stderrPath) ? fs.readFileSync(stderrPath, 'utf8') : ''
  const exitCode = Number(process.env.CRAWL_EXIT_CODE ?? (report ? 0 : 2))
  process.stdout.write(
    renderSummary({
      report,
      exitCode,
      url: process.env.INPUT_URL,
      failOn: process.env.INPUT_FAIL_ON ?? 'broken-links,missing-titles,noindex,redirect-chains',
      threshold: process.env.INPUT_THRESHOLD ?? '1',
      stderr
    }) + '\n'
  )
  writeOutputs(report)
}

module.exports = { renderSummary }
if (require.main === module) main()
