import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { createApp } from '../src/app'

type App = ReturnType<typeof createApp>

const earn = (app: App, id: string, amount: unknown, at: unknown) =>
  request(app).post(`/customers/${id}/earn`).send({ amount, at })
const redeem = (app: App, id: string, points: unknown, at: unknown) =>
  request(app).post(`/customers/${id}/redeem`).send({ points, at })
const transfer = (app: App, from: string, to: unknown, points: unknown, at: unknown) =>
  request(app).post(`/customers/${from}/transfer`).send({ to, points, at })
const balance = (app: App, id: string, at: string) =>
  request(app).get(`/customers/${id}/balance`).query({ at })

describe('M3: bảng ví dụ nghiệm thu', () => {
  it('R12: chuyển 100 điểm từ A sang B', async () => {
    const app = createApp()
    await earn(app, 'A', 1_000_000, '2026-03-01T10:00:00+07:00')
    const res = await transfer(app, 'A', 'B', 100, '2026-03-02T10:00:00+07:00')
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ transferred: 100, fromBalance: 0, toBalance: 100 })
  })

  it('R13: người nhận giữ hạn gốc của lô', async () => {
    const app = createApp()
    await earn(app, 'A', 1_000_000, '2026-01-10T10:00:00+07:00')
    await transfer(app, 'A', 'B', 100, '2026-12-01T10:00:00+07:00')
    expect((await balance(app, 'B', '2027-01-09T23:59:59+07:00')).body.points).toBe(100)
    expect((await balance(app, 'B', '2027-01-10T00:00:00+07:00')).body.points).toBe(0)
  })

  it('R13: chuyển 150 từ hai lô → B nhận 100 hạn lô cũ + 50 hạn lô mới', async () => {
    const app = createApp()
    await earn(app, 'A', 1_000_000, '2026-01-10T10:00:00+07:00')
    await earn(app, 'A', 1_000_000, '2026-06-10T10:00:00+07:00')
    const res = await transfer(app, 'A', 'B', 150, '2026-12-01T10:00:00+07:00')
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ transferred: 150, fromBalance: 50, toBalance: 150 })
    const at = '2027-01-10T00:00:00+07:00'
    expect((await balance(app, 'B', at)).body.points).toBe(50)
    expect((await balance(app, 'A', at)).body.points).toBe(50)
  })

  it('R14: người nhận tiêu lô nhận từ A trước vì hết hạn sớm hơn', async () => {
    const app = createApp()
    await earn(app, 'A', 1_000_000, '2026-01-10T10:00:00+07:00')
    await earn(app, 'B', 1_000_000, '2026-11-01T10:00:00+07:00')
    await transfer(app, 'A', 'B', 100, '2026-12-01T10:00:00+07:00')
    const r = await redeem(app, 'B', 100, '2026-12-02T10:00:00+07:00')
    expect(r.status).toBe(200)
    expect((await balance(app, 'B', '2027-01-10T00:00:00+07:00')).body.points).toBe(100)
  })

  it('R15: chuyển điểm không đổi chi tiêu xét hạng, người nhận không được nhân hệ số', async () => {
    const app = createApp()
    await earn(app, 'A', 5_000_000, '2026-03-01T10:00:00+07:00')
    await transfer(app, 'A', 'B', 500, '2026-03-02T10:00:00+07:00')
    const earnB = await earn(app, 'B', 100_000, '2026-03-03T10:00:00+07:00')
    expect(earnB.body).toEqual({ earned: 10, balance: 510, tier: 'SILVER' })
    const a = await balance(app, 'A', '2026-03-03T12:00:00+07:00')
    expect(a.body).toEqual({ points: 0, tier: 'GOLD' })
  })

  it('R16: hạn mức 1.000 điểm mỗi ngày theo giờ VN', async () => {
    const app = createApp()
    await earn(app, 'A', 20_000_000, '2026-03-01T10:00:00+07:00')

    const t1 = await transfer(app, 'A', 'B', 600, '2026-03-02T09:00:00+07:00')
    expect(t1.status).toBe(200)

    const t2 = await transfer(app, 'A', 'C', 450, '2026-03-02T20:00:00+07:00')
    expect(t2.status).toBe(400)
    expect(t2.body).toEqual({ error: 'TRANSFER_LIMIT_EXCEEDED' })

    const t3 = await transfer(app, 'A', 'C', 400, '2026-03-02T23:59:59+07:00')
    expect(t3.status).toBe(200)
    expect(t3.body.fromBalance).toBe(1000)

    // 17:00Z = 00:00 ngày 03/03 giờ VN → sang ngày mới
    const t4 = await transfer(app, 'A', 'C', 100, '2026-03-02T17:00:00Z')
    expect(t4.status).toBe(200)
    expect(t4.body.fromBalance).toBe(900)
  })

  it('R12: thứ tự lỗi và không đổi gì khi lỗi', async () => {
    const app = createApp()
    await earn(app, 'A', 1_000_000, '2026-01-10T10:00:00+07:00') // 100 điểm
    const at = '2026-01-11T10:00:00+07:00'

    const same = await transfer(app, 'A', 'A', 100, at)
    expect(same.status).toBe(400)
    expect(same.body).toEqual({ error: 'SAME_CUSTOMER' })

    const noTo = await transfer(app, 'A', '', 100, at)
    expect(noTo.status).toBe(400)
    expect(noTo.body).toEqual({ error: 'INVALID_RECIPIENT' })

    const badPoints = await transfer(app, 'A', 'B', 120, at)
    expect(badPoints.status).toBe(400)
    expect(badPoints.body).toEqual({ error: 'INVALID_POINTS' })

    const insufficient = await transfer(app, 'A', 'B', 200, at)
    expect(insufficient.status).toBe(400)
    expect(insufficient.body).toEqual({ error: 'INSUFFICIENT_POINTS' })

    expect((await balance(app, 'A', at)).body.points).toBe(100)
    expect((await balance(app, 'B', at)).body.points).toBe(0)
  })

  it('R12, R4: lô hết hạn không chuyển được → INSUFFICIENT_POINTS', async () => {
    const app = createApp()
    await earn(app, 'A', 1_000_000, '2026-01-10T10:00:00+07:00')
    await earn(app, 'A', 500_000, '2026-12-01T10:00:00+07:00')
    const res = await transfer(app, 'A', 'B', 100, '2027-01-10T00:00:00+07:00')
    expect(res.status).toBe(400)
    expect(res.body).toEqual({ error: 'INSUFFICIENT_POINTS' })
  })
})
