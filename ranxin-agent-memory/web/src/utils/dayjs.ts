import dayjs from 'dayjs'
import relativeTime from 'dayjs/plugin/relativeTime'
import utc from 'dayjs/plugin/utc'
import timezone from 'dayjs/plugin/timezone'
import isSameOrBefore from 'dayjs/plugin/isSameOrBefore'
import isSameOrAfter from 'dayjs/plugin/isSameOrAfter'
import 'dayjs/locale/zh-cn'

dayjs.extend(relativeTime)
dayjs.extend(utc)
dayjs.extend(timezone)
dayjs.extend(isSameOrBefore)
dayjs.extend(isSameOrAfter)
dayjs.locale('zh-cn')

const DEFAULT_TIMEZONE = 'Asia/Shanghai'

export const formatDate = (date: string | Date | number, format: string = 'YYYY-MM-DD HH:mm:ss'): string => {
  return dayjs(date).tz(DEFAULT_TIMEZONE).format(format)
}

export const formatRelative = (date: string | Date | number): string => {
  return dayjs(date).tz(DEFAULT_TIMEZONE).fromNow()
}

export const formatDateShort = (date: string | Date | number): string => {
  return dayjs(date).tz(DEFAULT_TIMEZONE).format('MM-DD HH:mm')
}

export const formatDateLong = (date: string | Date | number): string => {
  return dayjs(date).tz(DEFAULT_TIMEZONE).format('YYYY年MM月DD日 HH时mm分')
}

export const isExpired = (date: string | Date | number): boolean => {
  return dayjs(date).tz(DEFAULT_TIMEZONE).isBefore(dayjs().tz(DEFAULT_TIMEZONE))
}

export const getCurrentTime = (): string => {
  return dayjs().tz(DEFAULT_TIMEZONE).format('YYYY年MM月DD日 HH:mm')
}

export const getCurrentTimestamp = (): number => {
  return dayjs().tz(DEFAULT_TIMEZONE).valueOf()
}

export const addDays = (date: string | Date | number, days: number): string => {
  return dayjs(date).tz(DEFAULT_TIMEZONE).add(days, 'day').format('YYYY-MM-DD HH:mm:ss')
}

export const subtractDays = (date: string | Date | number, days: number): string => {
  return dayjs(date).tz(DEFAULT_TIMEZONE).subtract(days, 'day').format('YYYY-MM-DD HH:mm:ss')
}

export const diffDays = (date1: string | Date | number, date2: string | Date | number): number => {
  return dayjs(date1).tz(DEFAULT_TIMEZONE).diff(dayjs(date2).tz(DEFAULT_TIMEZONE), 'day')
}

export const isSameDay = (date1: string | Date | number, date2: string | Date | number): boolean => {
  return dayjs(date1).tz(DEFAULT_TIMEZONE).isSame(dayjs(date2).tz(DEFAULT_TIMEZONE), 'day')
}

export const toISOString = (date: string | Date | number): string => {
  return dayjs(date).tz(DEFAULT_TIMEZONE).toISOString()
}

export const parseUTC = (date: string | Date | number): dayjs.Dayjs => {
  return dayjs(date).utc()
}

export const convertTimezone = (date: string | Date | number, fromTz: string, toTz: string): string => {
  return dayjs(date).tz(fromTz).tz(toTz).format('YYYY-MM-DD HH:mm:ss')
}

export const formatTimeAgo = (date: string | Date | number): string => {
  const now = dayjs().tz(DEFAULT_TIMEZONE)
  const target = dayjs(date).tz(DEFAULT_TIMEZONE)
  const diffMs = now.diff(target)
  const diffSeconds = Math.floor(diffMs / 1000)
  const diffMinutes = Math.floor(diffSeconds / 60)
  const diffHours = Math.floor(diffMinutes / 60)
  const diffDays = Math.floor(diffHours / 24)

  if (diffSeconds < 10) {
    return '刚刚'
  } else if (diffSeconds < 60) {
    return `${diffSeconds}秒前`
  } else if (diffMinutes < 60) {
    return `${diffMinutes}分钟前`
  } else if (diffHours < 24) {
    return `${diffHours}小时前`
  } else if (diffDays < 7) {
    return `${diffDays}天前`
  } else {
    return target.format('MM-DD HH:mm')
  }
}

export default dayjs
