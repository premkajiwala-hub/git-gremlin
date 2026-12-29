import type { ContributionDay, ContributionLevel } from '../shared/types'

/**
 * The contribution calendar exactly as the public profile page shows it.
 * A read-only sign-in can be given less than that: commits in an organisation's
 * private repos, for one, are on the profile but left out of the API's answer.
 */
export function parseProfileCalendar(html: string): ContributionDay[] {
  const attr = (tag: string, name: string) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1]
  // Each square is a <td>; its count is only in the tooltip that points at it.
  const counts = new Map<string, number>()
  for (const [, tag, text] of html.matchAll(/(<tool-tip\b[^>]*>)([^<]*)<\/tool-tip>/g)) {
    const id = attr(tag, 'for')
    const n = text.trim().match(/^(No|[\d,]+) contributions? /)
    if (id && n) counts.set(id, n[1] === 'No' ? 0 : Number(n[1].replace(/,/g, '')))
  }
  const days: ContributionDay[] = []
  for (const [tag] of html.matchAll(/<td\b[^>]*\sdata-date="[^>]*>/g)) {
    const date = attr(tag, 'data-date')
    const count = counts.get(attr(tag, 'id') ?? '')
    const level = Number(attr(tag, 'data-level'))
    if (date && count !== undefined && level >= 0 && level <= 4) days.push({ date, count, level: level as ContributionLevel })
  }
  return days.sort((a, b) => a.date.localeCompare(b.date))
}

/**
 * The profile's days up to `today`, or null if it can't be read. `page`
 * fetches the calendar page with the given query string.
 */
export async function profileDays(page: (query: string) => Promise<string | null>, today: string): Promise<ContributionDay[] | null> {
  let days = parseProfileCalendar((await page('')) ?? '')
  if (!days.length) return null
  // The page's own "today" can trail this PC's for the first hours after
  // midnight. A year's view has every date of that year, so it fills the gap.
  if (days[days.length - 1].date < today) {
    const year = today.slice(0, 4)
    days = mergeDays(days, parseProfileCalendar((await page(`?from=${year}-01-01&to=${year}-12-31`)) ?? ''))
  }
  return days.filter((d) => d.date <= today)
}

/** Two views of the same calendar: each day takes whichever counted more. */
export function mergeDays(days: ContributionDay[], more: ContributionDay[]): ContributionDay[] {
  const byDate = new Map(days.map((d) => [d.date, d]))
  for (const d of more) {
    const have = byDate.get(d.date)
    if (!have || d.count > have.count) byDate.set(d.date, d)
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date))
}
