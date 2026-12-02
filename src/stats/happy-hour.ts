import { Router } from 'express'

// Khung giờ vàng của KDN Coffee: 14:00–15:59 giờ Việt Nam, thứ Hai đến thứ Sáu.
export function laKhungGioVang(at: Date): boolean {
  const vn = new Date(at.getTime() + 7 * 60 * 60 * 1000)
  const thu = vn.getUTCDay()
  if (thu === 0 || thu === 6) return false
  const gio = vn.getUTCHours()
  return gio === 14 || gio === 15
}

export const statsRouter = Router()

statsRouter.get('/stats/happy-hour', (req, res) => {
  const at = new Date(String(req.query.at))
  if (Number.isNaN(at.getTime())) {
    res.status(400).json({ error: 'INVALID_AT' })
    return
  }
  res.json({ at: at.toISOString(), happyHour: laKhungGioVang(at) })
})
