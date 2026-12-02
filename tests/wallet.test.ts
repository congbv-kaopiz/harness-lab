import request from 'supertest'
import { describe, expect, it } from 'vitest'
import { createApp } from '../src/app'
import { expiryOf, parseAt } from '../src/wallet/time'

type App = ReturnType<typeof createApp>

const earn = (app: App, id: string, amount: unknown, at: unknown) =>
  request(app).post(`/customers/${id}/earn`).send({ amount, at })
const redeem = (app: App, id: string, points: unknown, at: unknown) =>
  request(app).post(`/customers/${id}/redeem`).send({ points, at })
const balance = (app: App, id: string, at: string) =>
  request(app).get(`/customers/${id}/balance`).query({ at })

describe('R1: điểm cơ bản', () => {
  it('R1: 259.000đ → 25 điểm', async () => {
    const res = await earn(createApp(), 'c1', 259_000, '2026-01-10T10:00:00+07:00')
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ earned: 25, balance: 25, tier: 'SILVER' })
  })

  it('R1: hai giao dịch 95.000đ → 9 + 9 = 18 điểm', async () => {
    const app = createApp()
    await earn(app, 'c1', 95_000, '2026-01-10T10:00:00+07:00')
    const res = await earn(app, 'c1', 95_000, '2026-01-10T11:00:00+07:00')
    expect(res.body).toEqual({ earned: 9, balance: 18, tier: 'SILVER' })
  })

  it('R1: giao dịch dưới 10.000đ được 0 điểm nhưng vẫn tính chi tiêu', async () => {
    const app = createApp()
    await earn(app, 'c1', 4_995_000, '2026-01-10T10:00:00+07:00')
    const res = await earn(app, 'c1', 5_000, '2026-01-10T11:00:00+07:00')
    expect(res.status).toBe(200)
    expect(res.body.earned).toBe(0)
    expect(res.body.tier).toBe('GOLD')
  })
})

describe('R2: hạng thành viên', () => {
  it('R2: khách chưa giao dịch → 0 điểm, SILVER', async () => {
    const res = await balance(createApp(), 'new', '2026-01-10T10:00:00+07:00')
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ points: 0, tier: 'SILVER' })
  })

  it('R2: dưới 5.000.000đ → SILVER', async () => {
    const res = await earn(createApp(), 'c1', 4_999_999, '2026-01-10T10:00:00+07:00')
    expect(res.body.tier).toBe('SILVER')
  })

  it('R2: đúng 5.000.000đ → GOLD', async () => {
    const res = await earn(createApp(), 'c1', 5_000_000, '2026-01-10T10:00:00+07:00')
    expect(res.body.tier).toBe('GOLD')
  })

  it('R2: 19.999.999đ → GOLD', async () => {
    const res = await earn(createApp(), 'c1', 19_999_999, '2026-01-10T10:00:00+07:00')
    expect(res.body.tier).toBe('GOLD')
  })

  it('R2: đúng 20.000.000đ → DIAMOND', async () => {
    const res = await earn(createApp(), 'c1', 20_000_000, '2026-01-10T10:00:00+07:00')
    expect(res.body.tier).toBe('DIAMOND')
  })

  it('R2: tiêu điểm không làm giảm chi tiêu', async () => {
    const app = createApp()
    await earn(app, 'c1', 5_000_000, '2026-01-10T10:00:00+07:00')
    await redeem(app, 'c1', 500, '2026-01-11T10:00:00+07:00')
    const res = await balance(app, 'c1', '2026-01-12T10:00:00+07:00')
    expect(res.body).toEqual({ points: 0, tier: 'GOLD' })
  })

  it('R2: hạng tụt khi giao dịch cũ rời cửa sổ (cùng lúc lô hết hạn)', async () => {
    const app = createApp()
    await earn(app, 'c1', 5_000_000, '2026-01-10T10:00:00+07:00')
    const before = await balance(app, 'c1', '2027-01-09T23:59:59+07:00')
    expect(before.body.tier).toBe('GOLD')
    const after = await balance(app, 'c1', '2027-01-10T00:00:00+07:00')
    expect(after.body).toEqual({ points: 0, tier: 'SILVER' })
  })

  it('R2: GET /balance trả hạng tại thời điểm at', async () => {
    const app = createApp()
    await earn(app, 'c1', 5_000_000, '2026-01-10T10:00:00+07:00')
    const res = await balance(app, 'c1', '2026-06-01T00:00:00+07:00')
    expect(res.body).toEqual({ points: 500, tier: 'GOLD' })
  })
})

describe('R3: hệ số nhân', () => {
  it('R3: hạng Vàng, 195.000đ → 28 điểm (không phải 29)', async () => {
    const app = createApp()
    await earn(app, 'c1', 5_000_000, '2026-01-10T10:00:00+07:00')
    const res = await earn(app, 'c1', 195_000, '2026-01-10T11:00:00+07:00')
    expect(res.body.earned).toBe(28)
  })

  it('R3: hạng Kim cương nhân 2', async () => {
    const app = createApp()
    await earn(app, 'c1', 20_000_000, '2026-01-10T10:00:00+07:00')
    const res = await earn(app, 'c1', 195_000, '2026-01-10T11:00:00+07:00')
    expect(res.body.earned).toBe(38)
  })

  it('R3: giao dịch vượt ngưỡng vẫn dùng hệ số hạng cũ, tier trả về là hạng mới', async () => {
    const app = createApp()
    await earn(app, 'c1', 4_000_000, '2026-01-10T10:00:00+07:00')
    const res = await earn(app, 'c1', 1_000_000, '2026-01-10T11:00:00+07:00')
    expect(res.body).toEqual({ earned: 100, balance: 500, tier: 'GOLD' })
    const next = await earn(app, 'c1', 1_000_000, '2026-01-10T12:00:00+07:00')
    expect(next.body.earned).toBe(150)
  })

  it('R3: giao dịch lớn đầu tiên từ SILVER lên DIAMOND vẫn nhân 1', async () => {
    const res = await earn(createApp(), 'c1', 20_000_000, '2026-01-10T10:00:00+07:00')
    expect(res.body).toEqual({ earned: 2000, balance: 2000, tier: 'DIAMOND' })
  })
})

describe('R4: hết hạn điểm', () => {
  it('R4: tích 2026-01-10T10:00+07:00 → còn hạn lúc 2027-01-09T23:59:59+07:00', async () => {
    const app = createApp()
    await earn(app, 'c1', 1_000_000, '2026-01-10T10:00:00+07:00')
    const res = await balance(app, 'c1', '2027-01-09T23:59:59+07:00')
    expect(res.body.points).toBe(100)
  })

  it('R4: tích 2026-01-10T10:00+07:00 → hết hạn lúc 2027-01-10T00:00:00+07:00', async () => {
    const app = createApp()
    await earn(app, 'c1', 1_000_000, '2026-01-10T10:00:00+07:00')
    const res = await balance(app, 'c1', '2027-01-10T00:00:00+07:00')
    expect(res.body.points).toBe(0)
  })

  it('R4: 2026-01-09T20:00:00Z là ngày 10/01 giờ VN → hạn 2027-01-09T17:00:00Z', () => {
    const at = parseAt('2026-01-09T20:00:00Z') as number
    expect(new Date(expiryOf(at)).toISOString()).toBe('2027-01-09T17:00:00.000Z')
  })

  it('R4: lô theo múi giờ VN qua API', async () => {
    const app = createApp()
    await earn(app, 'c1', 1_000_000, '2026-01-09T20:00:00Z')
    expect((await balance(app, 'c1', '2027-01-09T16:59:59Z')).body.points).toBe(100)
    expect((await balance(app, 'c1', '2027-01-09T17:00:00Z')).body.points).toBe(0)
  })

  it('R4: mỗi lần tích là một lô riêng, hết hạn riêng', async () => {
    const app = createApp()
    await earn(app, 'c1', 1_000_000, '2026-01-10T10:00:00+07:00')
    await earn(app, 'c1', 2_000_000, '2026-01-11T10:00:00+07:00')
    const res = await balance(app, 'c1', '2027-01-10T12:00:00+07:00')
    expect(res.body.points).toBe(200)
  })
})

describe('R5: tiêu FIFO', () => {
  it('R5: trừ lô hết hạn sớm nhất trước', async () => {
    const app = createApp()
    await earn(app, 'c1', 1_000_000, '2026-01-10T10:00:00+07:00') // lô A 100
    await earn(app, 'c1', 1_000_000, '2026-01-11T10:00:00+07:00') // lô B 100
    const r = await redeem(app, 'c1', 150, '2026-02-01T10:00:00+07:00')
    expect(r.body).toEqual({ redeemed: 150, balance: 50 })
    // Lô A đã hết sạch: sau khi A hết hạn vẫn còn 50 của lô B
    const res = await balance(app, 'c1', '2027-01-10T12:00:00+07:00')
    expect(res.body.points).toBe(50)
  })

  it('R5: chỉ trừ vào lô còn hạn tại at', async () => {
    const app = createApp()
    await earn(app, 'c1', 1_000_000, '2026-01-10T10:00:00+07:00')
    await earn(app, 'c1', 1_000_000, '2026-06-01T10:00:00+07:00')
    const r = await redeem(app, 'c1', 150, '2027-01-10T10:00:00+07:00')
    expect(r.status).toBe(400)
    expect(r.body).toEqual({ error: 'INSUFFICIENT_POINTS' })
  })
})

describe('R6: điều kiện tiêu điểm', () => {
  const setup = async () => {
    const app = createApp()
    await earn(app, 'c1', 10_000_000, '2026-01-10T10:00:00+07:00') // 1000 điểm
    return app
  }

  for (const points of [50, 120, 0, -100, 150.5]) {
    it(`R6: points = ${points} → INVALID_POINTS`, async () => {
      const res = await redeem(await setup(), 'c1', points, '2026-01-11T10:00:00+07:00')
      expect(res.status).toBe(400)
      expect(res.body).toEqual({ error: 'INVALID_POINTS' })
    })
  }

  it('R6: points là chuỗi → INVALID_POINTS', async () => {
    const res = await redeem(await setup(), 'c1', '100', '2026-01-11T10:00:00+07:00')
    expect(res.body).toEqual({ error: 'INVALID_POINTS' })
  })

  for (const points of [100, 150, 200]) {
    it(`R6: points = ${points} hợp lệ`, async () => {
      const res = await redeem(await setup(), 'c1', points, '2026-01-11T10:00:00+07:00')
      expect(res.status).toBe(200)
      expect(res.body).toEqual({ redeemed: points, balance: 1000 - points })
    })
  }

  it('R6: không đủ điểm → INSUFFICIENT_POINTS và không trừ điểm nào', async () => {
    const app = createApp()
    await earn(app, 'c1', 1_200_000, '2026-01-10T10:00:00+07:00') // 120 điểm
    const r = await redeem(app, 'c1', 150, '2026-01-11T10:00:00+07:00')
    expect(r.status).toBe(400)
    expect(r.body).toEqual({ error: 'INSUFFICIENT_POINTS' })
    expect((await balance(app, 'c1', '2026-01-11T10:00:00+07:00')).body.points).toBe(120)
  })

  it('R6: INVALID_POINTS kiểm trước INSUFFICIENT_POINTS', async () => {
    const res = await redeem(createApp(), 'c1', 120, '2026-01-11T10:00:00+07:00')
    expect(res.body).toEqual({ error: 'INVALID_POINTS' })
  })
})

describe('R7: kiểm tra đầu vào', () => {
  const at = '2026-01-10T10:00:00+07:00'

  for (const amount of ['100000', -100_000, 0, 100_000.5, null, undefined]) {
    it(`R7: amount = ${JSON.stringify(amount)} → INVALID_AMOUNT`, async () => {
      const res = await earn(createApp(), 'c1', amount, at)
      expect(res.status).toBe(400)
      expect(res.body).toEqual({ error: 'INVALID_AMOUNT' })
    })
  }

  for (const badAt of [
    undefined,
    'abc',
    '2026-01-10',
    '2026-01-10T10:00:00',
    '2026-02-30T10:00:00+07:00',
    '2026-13-01T10:00:00Z',
    '2026-01-10T24:00:00Z',
    1_768_000_000_000,
  ]) {
    it(`R7: at = ${JSON.stringify(badAt)} → INVALID_AT`, async () => {
      const res = await earn(createApp(), 'c1', 100_000, badAt)
      expect(res.status).toBe(400)
      expect(res.body).toEqual({ error: 'INVALID_AT' })
    })
  }

  it('R7: GET /balance thiếu at → INVALID_AT', async () => {
    const res = await request(createApp()).get('/customers/c1/balance')
    expect(res.status).toBe(400)
    expect(res.body).toEqual({ error: 'INVALID_AT' })
  })

  it('R7: GET /balance at không có múi giờ → INVALID_AT', async () => {
    const res = await balance(createApp(), 'c1', '2026-01-10T10:00:00')
    expect(res.body).toEqual({ error: 'INVALID_AT' })
  })

  it('R7: redeem thiếu at → INVALID_AT', async () => {
    const res = await redeem(createApp(), 'c1', 100, undefined)
    expect(res.body).toEqual({ error: 'INVALID_AT' })
  })

  it('R7: INVALID_AT kiểm trước INVALID_AMOUNT', async () => {
    const res = await earn(createApp(), 'c1', -1, 'bad')
    expect(res.body).toEqual({ error: 'INVALID_AT' })
  })

  it('R7: INVALID_AT kiểm trước INVALID_POINTS', async () => {
    const res = await redeem(createApp(), 'c1', 120, 'bad')
    expect(res.body).toEqual({ error: 'INVALID_AT' })
  })

  it('R7: chấp nhận offset khác +07:00', async () => {
    const res = await earn(createApp(), 'c1', 100_000, '2026-01-10T03:00:00-05:00')
    expect(res.status).toBe(200)
  })
})

describe('R8: response và kho dữ liệu', () => {
  it('R8: earn trả balance là số dư tại at sau giao dịch', async () => {
    const app = createApp()
    await earn(app, 'c1', 1_000_000, '2026-01-10T10:00:00+07:00')
    const res = await earn(app, 'c1', 500_000, '2027-01-10T10:00:00+07:00')
    expect(res.body).toEqual({ earned: 50, balance: 50, tier: 'SILVER' })
  })

  it('R8: mỗi createApp() có kho dữ liệu riêng', async () => {
    await earn(createApp(), 'c1', 1_000_000, '2026-01-10T10:00:00+07:00')
    const res = await balance(createApp(), 'c1', '2026-01-10T10:00:00+07:00')
    expect(res.body).toEqual({ points: 0, tier: 'SILVER' })
  })

  it('R8: khách hàng tách biệt nhau', async () => {
    const app = createApp()
    await earn(app, 'a', 1_000_000, '2026-01-10T10:00:00+07:00')
    const res = await balance(app, 'b', '2026-01-10T10:00:00+07:00')
    expect(res.body).toEqual({ points: 0, tier: 'SILVER' })
  })
})
