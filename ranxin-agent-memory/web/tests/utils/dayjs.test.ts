import { describe, expect, test } from 'vitest'
import {
  formatDate,
  formatRelative,
  formatDateShort,
  formatDateLong,
  isExpired,
  getCurrentTime,
  getCurrentTimestamp,
  addDays,
  subtractDays,
  diffDays,
  isSameDay,
  formatTimeAgo,
} from '../../src/utils/dayjs'

describe('dayjs utilities', () => {
  test('formatDate should format date correctly', () => {
    const date = '2024-01-15T10:30:00Z'
    expect(formatDate(date)).toBe('2024-01-15 18:30:00')
    expect(formatDate(date, 'YYYY-MM-DD')).toBe('2024-01-15')
    expect(formatDate(date, 'HH:mm:ss')).toBe('18:30:00')
  })

  test('formatDateShort should format date in short format', () => {
    const date = '2024-01-15T10:30:00Z'
    expect(formatDateShort(date)).toBe('01-15 18:30')
  })

  test('formatDateLong should format date in long format', () => {
    const date = '2024-01-15T10:30:00Z'
    expect(formatDateLong(date)).toBe('2024年01月15日 18时30分')
  })

  test('formatRelative should return relative time', () => {
    const now = Date.now()
    const pastDate = now - 1000 * 60 * 5
    expect(formatRelative(pastDate)).toBe('5 分钟前')
  })

  test('formatTimeAgo should return correct relative time strings', () => {
    const now = Date.now()
    
    expect(formatTimeAgo(now - 5000)).toBe('刚刚')
    expect(formatTimeAgo(now - 30000)).toBe('30秒前')
    expect(formatTimeAgo(now - 1000 * 60 * 15)).toBe('15分钟前')
    expect(formatTimeAgo(now - 1000 * 60 * 60 * 2)).toBe('2小时前')
    expect(formatTimeAgo(now - 1000 * 60 * 60 * 24 * 3)).toBe('3天前')
  })

  test('isExpired should return true for past dates', () => {
    const pastDate = Date.now() - 1000 * 60 * 60
    expect(isExpired(pastDate)).toBe(true)
    
    const futureDate = Date.now() + 1000 * 60 * 60
    expect(isExpired(futureDate)).toBe(false)
  })

  test('getCurrentTime should return current time', () => {
    const time = getCurrentTime()
    expect(time).toMatch(/^\d{4}年\d{1,2}月\d{1,2}日 \d{1,2}:\d{2}$/)
  })

  test('getCurrentTimestamp should return valid timestamp', () => {
    const timestamp = getCurrentTimestamp()
    expect(typeof timestamp).toBe('number')
    expect(timestamp).toBeGreaterThan(0)
  })

  test('addDays should add days correctly', () => {
    const date = '2024-01-15T10:30:00Z'
    expect(addDays(date, 1)).toBe('2024-01-16 18:30:00')
    expect(addDays(date, 7)).toBe('2024-01-22 18:30:00')
  })

  test('subtractDays should subtract days correctly', () => {
    const date = '2024-01-15T10:30:00Z'
    expect(subtractDays(date, 1)).toBe('2024-01-14 18:30:00')
    expect(subtractDays(date, 7)).toBe('2024-01-08 18:30:00')
  })

  test('diffDays should calculate day difference', () => {
    const date1 = '2024-01-15T10:30:00Z'
    const date2 = '2024-01-10T10:30:00Z'
    expect(diffDays(date1, date2)).toBe(5)
    expect(diffDays(date2, date1)).toBe(-5)
  })

  test('isSameDay should return true for same day', () => {
    const date1 = '2024-01-15T10:30:00Z'
    const date2 = '2024-01-15T14:30:00Z'
    expect(isSameDay(date1, date2)).toBe(true)
    
    const date3 = '2024-01-16T10:30:00Z'
    expect(isSameDay(date1, date3)).toBe(false)
    
    const date4 = '2024-01-15T20:30:00Z'
    expect(isSameDay(date1, date4)).toBe(false)
  })
})