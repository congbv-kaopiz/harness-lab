const VN_OFFSET_MS = 7 * 60 * 60 * 1000
const DAY_MS = 24 * 60 * 60 * 1000

// YYYY-MM-DDTHH:mm[:ss[.fff]](Z|±hh:mm) — bắt buộc có múi giờ (R7)
const ISO_RE =
  /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?(Z|([+-])(\d{2}):(\d{2}))$/

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

/** R7: parse chuỗi ISO 8601 có ngày, giờ và múi giờ. Trả epoch ms hoặc null nếu không hợp lệ. */
export function parseAt(value: unknown): number | null {
  if (typeof value !== 'string') return null
  const m = ISO_RE.exec(value)
  if (!m) return null

  const year = Number(m[1])
  const month = Number(m[2])
  const day = Number(m[3])
  const hour = Number(m[4])
  const minute = Number(m[5])
  const second = m[6] === undefined ? 0 : Number(m[6])
  const ms = m[7] === undefined ? 0 : Math.floor(Number(`0.${m[7]}`) * 1000)

  if (month < 1 || month > 12) return null
  if (day < 1 || day > daysInMonth(year, month)) return null
  if (hour > 23 || minute > 59 || second > 59) return null

  let offsetMs = 0
  if (m[8] !== 'Z') {
    const offH = Number(m[10])
    const offM = Number(m[11])
    if (offH > 23 || offM > 59) return null
    offsetMs = (m[9] === '-' ? -1 : 1) * (offH * 60 + offM) * 60 * 1000
  }

  return Date.UTC(year, month - 1, day, hour, minute, second, ms) - offsetMs
}

/**
 * R4: lô tích vào ngày D (giờ VN) hết hạn lúc 00:00:00 +07:00 của ngày D + 365.
 * Còn hạn tại T khi T < hạn.
 */
export function expiryOf(at: number): number {
  const vn = new Date(at + VN_OFFSET_MS)
  const startOfVnDay = Date.UTC(vn.getUTCFullYear(), vn.getUTCMonth(), vn.getUTCDate())
  return startOfVnDay + 365 * DAY_MS - VN_OFFSET_MS
}
