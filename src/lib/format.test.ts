import { describe, expect, it } from 'vitest'
import { duration, latLon, localTime, utcDateLong, utcDateShort, utcTime } from './format'

describe('format helpers', () => {
  it('formats UTC time and dates', () => {
    const ms = Date.UTC(2024, 3, 8, 18, 17, 21)
    expect(utcTime(ms)).toBe('18:17:21')
    expect(utcDateShort(ms)).toBe('08 Apr 2024')
    expect(utcDateLong(ms)).toContain('8 April 2024')
  })

  it('formats localTime and appends local date only on day rollover', () => {
    expect(localTime(Date.UTC(2024, 3, 8, 12, 0, 0), null)).toBe('—')

    const sameDay = localTime(Date.UTC(2024, 3, 8, 12, 0, 0), 'UTC')
    expect(sameDay).toContain('12:00:00')
    expect(sameDay).not.toContain('(')

    // 23:30 UTC on 8 Apr is 08:30 on 9 Apr in Asia/Tokyo (UTC+9)
    const nextDay = localTime(Date.UTC(2024, 3, 8, 23, 30, 0), 'Asia/Tokyo')
    expect(nextDay).toContain('(9 Apr)')

    // 01:30 UTC on 8 Apr is 18:30 on 7 Apr in America/Los_Angeles (UTC-7 in April)
    const prevDay = localTime(Date.UTC(2024, 3, 8, 1, 30, 0), 'America/Los_Angeles')
    expect(prevDay).toContain('(7 Apr)')
  })

  it('formats durations with proper rounding across minute boundaries', () => {
    expect(duration(0)).toBe('0m 00s')
    expect(duration(59.6)).toBe('1m 00s')
    expect(duration(231.6)).toBe('3m 52s')
    expect(duration(471)).toBe('7m 51s')
  })

  it('formats latitude and longitude hemispheres', () => {
    expect(latLon(32.7767, -96.797)).toBe('32.78°N 96.80°W')
    expect(latLon(-33.8688, 151.2093)).toBe('33.87°S 151.21°E')
  })
})
