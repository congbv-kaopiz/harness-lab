// Bộ test chấm M1 – Ví điểm thưởng KDN Coffee.
// Đặt file này tại tests/cham/m1.test.ts rồi chạy: npx vitest run tests/cham
// Không sửa file này. Test sai thì sửa code, không sửa test.
import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { createApp } from '../../src/app'

type App = ReturnType<typeof createApp>

function earn(app: App, id: string, amount: unknown, at?: string) {
  return request(app).post(`/customers/${id}/earn`).send({ amount, at })
}

function redeem(app: App, id: string, points: unknown, at?: string) {
  return request(app).post(`/customers/${id}/redeem`).send({ points, at })
}

function balance(app: App, id: string, at?: string) {
  const req = request(app).get(`/customers/${id}/balance`)
  return at === undefined ? req : req.query({ at })
}

describe('Chấm M1 – Ví điểm thưởng KDN Coffee', () => {
  it('R1: 1 điểm cho mỗi 10.000đ, làm tròn xuống', async () => {
    const app = createApp()
    const res = await earn(app, 'kh1', 259000, '2026-03-01T10:00:00+07:00')
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ earned: 25, balance: 25, tier: 'SILVER' })
  })

  it('R1: tính điểm trên từng giao dịch, không cộng dồn phần lẻ; dưới 10.000đ được 0 điểm', async () => {
    const app = createApp()
    expect((await earn(app, 'kh1', 95000, '2026-03-01T10:00:00+07:00')).body).toEqual({ earned: 9, balance: 9, tier: 'SILVER' })
    expect((await earn(app, 'kh1', 95000, '2026-03-01T11:00:00+07:00')).body).toEqual({ earned: 9, balance: 18, tier: 'SILVER' })
    const res = await earn(app, 'kh1', 9000, '2026-03-01T12:00:00+07:00')
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ earned: 0, balance: 18, tier: 'SILVER' })
    expect((await balance(app, 'kh1', '2026-03-01T13:00:00+07:00')).body).toEqual({ points: 18, tier: 'SILVER' })
  })

  it('R2+R3: lên GOLD khi chi tiêu đạt 5.000.000đ; giao dịch vượt ngưỡng vẫn nhân hệ số hạng cũ', async () => {
    const app = createApp()
    expect((await earn(app, 'kh1', 4000000, '2026-03-01T10:00:00+07:00')).body).toEqual({ earned: 400, balance: 400, tier: 'SILVER' })
    expect((await earn(app, 'kh1', 1000000, '2026-03-02T10:00:00+07:00')).body).toEqual({ earned: 100, balance: 500, tier: 'GOLD' })
    expect((await balance(app, 'kh1', '2026-03-02T10:00:00+07:00')).body).toEqual({ points: 500, tier: 'GOLD' })
  })

  it('R3: hạng GOLD nhân 1,5; tính điểm cơ bản trước rồi mới nhân, làm tròn xuống', async () => {
    const app = createApp()
    expect((await earn(app, 'kh1', 5000000, '2026-03-01T10:00:00+07:00')).body).toEqual({ earned: 500, balance: 500, tier: 'GOLD' })
    expect((await earn(app, 'kh1', 195000, '2026-03-02T10:00:00+07:00')).body).toEqual({ earned: 28, balance: 528, tier: 'GOLD' })
    expect((await earn(app, 'kh1', 135000, '2026-03-03T10:00:00+07:00')).body).toEqual({ earned: 19, balance: 547, tier: 'GOLD' })
  })

  it('R2+R3: hạng DIAMOND từ 20.000.000đ, nhân 2', async () => {
    const app = createApp()
    expect((await earn(app, 'kh1', 20000000, '2026-03-01T10:00:00+07:00')).body).toEqual({ earned: 2000, balance: 2000, tier: 'DIAMOND' })
    expect((await earn(app, 'kh1', 123456, '2026-03-02T10:00:00+07:00')).body).toEqual({ earned: 24, balance: 2024, tier: 'DIAMOND' })
  })

  it('R2: giao dịch dưới 10.000đ vẫn tính chi tiêu; tiêu điểm không làm giảm chi tiêu', async () => {
    const app = createApp()
    expect((await earn(app, 'kh1', 4995000, '2026-03-01T10:00:00+07:00')).body).toEqual({ earned: 499, balance: 499, tier: 'SILVER' })
    const r = await redeem(app, 'kh1', 400, '2026-03-02T10:00:00+07:00')
    expect(r.status).toBe(200)
    expect(r.body).toEqual({ redeemed: 400, balance: 99 })
    expect((await earn(app, 'kh1', 5000, '2026-03-03T10:00:00+07:00')).body).toEqual({ earned: 0, balance: 99, tier: 'GOLD' })
    expect((await earn(app, 'kh1', 100000, '2026-03-04T10:00:00+07:00')).body).toEqual({ earned: 15, balance: 114, tier: 'GOLD' })
  })

  it('R2: chi tiêu rời cửa sổ từ 00:00 ngày thứ 366 (giờ VN) thì tụt hạng', async () => {
    const app = createApp()
    expect((await earn(app, 'kh1', 3000000, '2026-02-01T10:00:00+07:00')).body).toEqual({ earned: 300, balance: 300, tier: 'SILVER' })
    expect((await earn(app, 'kh1', 2000000, '2026-08-01T10:00:00+07:00')).body).toEqual({ earned: 200, balance: 500, tier: 'GOLD' })
    expect((await balance(app, 'kh1', '2027-01-31T23:59:59+07:00')).body).toEqual({ points: 500, tier: 'GOLD' })
    expect((await balance(app, 'kh1', '2027-02-01T00:00:00+07:00')).body).toEqual({ points: 200, tier: 'SILVER' })
  })

  it('R4: điểm hết hạn từ 00:00 ngày thứ 366 giờ VN, không phải at + 365 ngày', async () => {
    const app = createApp()
    expect((await earn(app, 'kh1', 1000000, '2026-01-10T10:00:00+07:00')).body).toEqual({ earned: 100, balance: 100, tier: 'SILVER' })
    expect((await balance(app, 'kh1', '2027-01-09T23:59:59+07:00')).body).toEqual({ points: 100, tier: 'SILVER' })
    expect((await balance(app, 'kh1', '2027-01-10T00:00:00+07:00')).body).toEqual({ points: 0, tier: 'SILVER' })
  })

  it('R4: ngày tích lấy theo giờ Việt Nam khi input là Z', async () => {
    const app = createApp()
    // 2026-01-09T20:00:00Z là 03:00 ngày 10/01/2026 giờ VN → hạn 2027-01-10T00:00:00+07:00 = 2027-01-09T17:00:00Z
    expect((await earn(app, 'kh1', 1000000, '2026-01-09T20:00:00Z')).body).toEqual({ earned: 100, balance: 100, tier: 'SILVER' })
    expect((await balance(app, 'kh1', '2027-01-09T16:30:00Z')).body).toEqual({ points: 100, tier: 'SILVER' })
    expect((await balance(app, 'kh1', '2027-01-09T17:00:00Z')).body).toEqual({ points: 0, tier: 'SILVER' })
  })

  it('R5: tiêu điểm theo lô cũ trước (FIFO)', async () => {
    const app = createApp()
    await earn(app, 'kh1', 1000000, '2026-01-10T10:00:00+07:00')
    expect((await earn(app, 'kh1', 1500000, '2026-06-10T10:00:00+07:00')).body).toEqual({ earned: 150, balance: 250, tier: 'SILVER' })
    const r = await redeem(app, 'kh1', 150, '2026-12-01T10:00:00+07:00')
    expect(r.status).toBe(200)
    expect(r.body).toEqual({ redeemed: 150, balance: 100 })
    // Lô 01/2026 đã tiêu hết, lô 06/2026 còn 100 điểm
    expect((await balance(app, 'kh1', '2027-01-10T00:00:00+07:00')).body).toEqual({ points: 100, tier: 'SILVER' })
    expect((await balance(app, 'kh1', '2027-06-10T00:00:00+07:00')).body).toEqual({ points: 0, tier: 'SILVER' })
  })

  it('R6: tiêu tối thiểu 100 điểm và phải là bội số của 50', async () => {
    const app = createApp()
    await earn(app, 'kh1', 3000000, '2026-03-01T10:00:00+07:00')
    for (const points of [50, 120, 0, 175]) {
      const res = await redeem(app, 'kh1', points, '2026-03-02T10:00:00+07:00')
      expect(res.status).toBe(400)
      expect(res.body).toEqual({ error: 'INVALID_POINTS' })
    }
    expect((await redeem(app, 'kh1', 150, '2026-03-02T10:00:00+07:00')).body).toEqual({ redeemed: 150, balance: 150 })
    expect((await redeem(app, 'kh1', 100, '2026-03-02T11:00:00+07:00')).body).toEqual({ redeemed: 100, balance: 50 })
    expect((await balance(app, 'kh1', '2026-03-02T12:00:00+07:00')).body).toEqual({ points: 50, tier: 'SILVER' })
  })

  it('R6: không đủ điểm còn hạn thì INSUFFICIENT_POINTS, không trừ gì; INVALID_POINTS kiểm trước', async () => {
    const app = createApp()
    await earn(app, 'kh1', 1000000, '2026-01-10T10:00:00+07:00')
    await earn(app, 'kh1', 500000, '2026-12-01T10:00:00+07:00')
    const r1 = await redeem(app, 'kh1', 200, '2026-12-01T11:00:00+07:00')
    expect(r1.status).toBe(400)
    expect(r1.body).toEqual({ error: 'INSUFFICIENT_POINTS' })
    // Lô 100 điểm ngày 10/01/2026 hết hạn lúc 2027-01-10T00:00:00+07:00, chỉ còn 50 điểm
    const r2 = await redeem(app, 'kh1', 150, '2027-01-10T00:00:00+07:00')
    expect(r2.status).toBe(400)
    expect(r2.body).toEqual({ error: 'INSUFFICIENT_POINTS' })
    const r3 = await redeem(app, 'kh1', 120, '2027-01-10T00:00:01+07:00')
    expect(r3.status).toBe(400)
    expect(r3.body).toEqual({ error: 'INVALID_POINTS' })
    expect((await balance(app, 'kh1', '2027-01-10T00:00:02+07:00')).body).toEqual({ points: 50, tier: 'SILVER' })
  })

  it('R7: dữ liệu sai trả INVALID_AMOUNT hoặc INVALID_AT (at phải có múi giờ)', async () => {
    const app = createApp()
    for (const amount of [-1000, 0, 10000.5, '100000']) {
      const res = await earn(app, 'kh1', amount, '2026-03-01T10:00:00+07:00')
      expect(res.status).toBe(400)
      expect(res.body).toEqual({ error: 'INVALID_AMOUNT' })
    }
    for (const at of [undefined, 'hôm qua', '2026-13-45T10:00:00+07:00', '2026-03-01T10:00:00']) {
      const res = await earn(app, 'kh1', 100000, at)
      expect(res.status).toBe(400)
      expect(res.body).toEqual({ error: 'INVALID_AT' })
    }
    const noAt = await balance(app, 'kh1')
    expect(noAt.status).toBe(400)
    expect(noAt.body).toEqual({ error: 'INVALID_AT' })
    expect((await balance(app, 'kh1', '2026-03-01T12:00:00+07:00')).body).toEqual({ points: 0, tier: 'SILVER' })
  })

  it('Khách mới có 0 điểm, hạng SILVER; mỗi createApp() có kho dữ liệu riêng', async () => {
    const app1 = createApp()
    const app2 = createApp()
    await earn(app1, 'kh1', 1000000, '2026-03-01T10:00:00+07:00')
    const fresh = await balance(app2, 'kh1', '2026-03-01T11:00:00+07:00')
    expect(fresh.status).toBe(200)
    expect(fresh.body).toEqual({ points: 0, tier: 'SILVER' })
    expect((await balance(app1, 'kh1', '2026-03-01T11:00:00+07:00')).body).toEqual({ points: 100, tier: 'SILVER' })
  })
})