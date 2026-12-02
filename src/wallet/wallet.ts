import { expiryOf, parseAt } from './time'

export type Tier = 'SILVER' | 'GOLD' | 'DIAMOND'

export type WalletError =
  | 'INVALID_AMOUNT'
  | 'INVALID_POINTS'
  | 'INSUFFICIENT_POINTS'
  | 'INVALID_AT'
  | 'INVALID_RECIPIENT'
  | 'SAME_CUSTOMER'
  | 'TRANSFER_LIMIT_EXCEEDED'

export type Result<T> = { ok: true; value: T } | { ok: false; error: WalletError }

interface Purchase {
  at: number
  amount: number
  /** R2: giao dịch rời cửa sổ xét hạng cùng lúc lô điểm của nó hết hạn (R4) */
  expiry: number
}

interface Lot {
  at: number
  remaining: number
  expiry: number
}

interface Account {
  purchases: Purchase[]
  lots: Lot[]
  /** R16: các lần chuyển đi thành công */
  transfers: { at: number; points: number }[]
}

export type Store = Map<string, Account>

export function createStore(): Store {
  return new Map()
}

const GOLD_THRESHOLD = 5_000_000
const DIAMOND_THRESHOLD = 20_000_000

function getAccount(store: Store, id: string): Account {
  let acc = store.get(id)
  if (!acc) {
    acc = { purchases: [], lots: [], transfers: [] }
    store.set(id, acc)
  }
  return acc
}

function peekAccount(store: Store, id: string): Account {
  return store.get(id) ?? { purchases: [], lots: [], transfers: [] }
}

/** R2: tổng chi tiêu của các giao dịch còn trong cửa sổ tại T */
function spendAt(acc: Account, t: number): number {
  let sum = 0
  for (const p of acc.purchases) {
    if (p.at <= t && t < p.expiry) sum += p.amount
  }
  return sum
}

/** R2: bảng ngưỡng hạng */
export function tierOf(spend: number): Tier {
  if (spend >= DIAMOND_THRESHOLD) return 'DIAMOND'
  if (spend >= GOLD_THRESHOLD) return 'GOLD'
  return 'SILVER'
}

/** R4: số dư = tổng điểm còn lại của các lô còn hạn tại T */
function balanceAt(acc: Account, t: number): number {
  let sum = 0
  for (const lot of acc.lots) {
    if (lot.at <= t && t < lot.expiry) sum += lot.remaining
  }
  return sum
}

/** R1 + R3: điểm cơ bản làm tròn xuống, rồi nhân hệ số và làm tròn xuống lần nữa */
export function pointsFor(amount: number, tierBefore: Tier): number {
  const base = Math.floor(amount / 10_000)
  // Số nguyên hoá hệ số (×1, ×1,5, ×2) để tránh sai số dấu phẩy động
  if (tierBefore === 'DIAMOND') return base * 2
  if (tierBefore === 'GOLD') return Math.floor((base * 3) / 2)
  return base
}

export function earn(
  store: Store,
  id: string,
  input: { amount: unknown; at: unknown },
): Result<{ earned: number; balance: number; tier: Tier }> {
  // R7: INVALID_AT kiểm trước INVALID_AMOUNT
  const at = parseAt(input.at)
  if (at === null) return { ok: false, error: 'INVALID_AT' }
  const amount = input.amount
  if (typeof amount !== 'number' || !Number.isSafeInteger(amount) || amount <= 0) {
    return { ok: false, error: 'INVALID_AMOUNT' }
  }

  const acc = getAccount(store, id)
  // R3: hệ số theo hạng ngay trước giao dịch, chưa tính giao dịch này
  const tierBefore = tierOf(spendAt(acc, at))
  const earned = pointsFor(amount, tierBefore)
  const expiry = expiryOf(at)

  // R1: giao dịch dưới 10.000đ vẫn được ghi nhận vào chi tiêu
  acc.purchases.push({ at, amount, expiry })
  // R4: mỗi lần tích tạo một lô riêng
  acc.lots.push({ at, remaining: earned, expiry })

  return {
    ok: true,
    value: { earned, balance: balanceAt(acc, at), tier: tierOf(spendAt(acc, at)) },
  }
}

/** R6: số nguyên, tối thiểu 100, bội số của 50 */
function isValidPoints(points: unknown): points is number {
  return (
    typeof points === 'number' && Number.isSafeInteger(points) && points >= 100 && points % 50 === 0
  )
}

export function redeem(
  store: Store,
  id: string,
  input: { points: unknown; at: unknown },
): Result<{ redeemed: number; balance: number }> {
  // R7: INVALID_AT → INVALID_POINTS → INSUFFICIENT_POINTS
  const at = parseAt(input.at)
  if (at === null) return { ok: false, error: 'INVALID_AT' }
  const points = input.points
  if (!isValidPoints(points)) return { ok: false, error: 'INVALID_POINTS' }

  const acc = peekAccount(store, id)
  // R6: không đủ thì không trừ điểm nào
  if (balanceAt(acc, at) < points) return { ok: false, error: 'INSUFFICIENT_POINTS' }

  // R5: trừ lô hết hạn sớm nhất trước, chỉ lô còn hạn tại at
  const usable = acc.lots
    .filter((lot) => lot.at <= at && at < lot.expiry && lot.remaining > 0)
    .sort((a, b) => a.expiry - b.expiry)
  let left = points
  for (const lot of usable) {
    if (left === 0) break
    const take = Math.min(lot.remaining, left)
    lot.remaining -= take
    left -= take
  }

  return { ok: true, value: { redeemed: points, balance: balanceAt(acc, at) } }
}

const DAILY_TRANSFER_LIMIT = 1000

/** Ngày theo giờ VN (số ngày kể từ epoch VN) */
function vnDay(t: number): number {
  return Math.floor((t + 7 * 60 * 60 * 1000) / (24 * 60 * 60 * 1000))
}

export function transfer(
  store: Store,
  id: string,
  input: { to: unknown; points: unknown; at: unknown },
): Result<{ transferred: number; fromBalance: number; toBalance: number }> {
  // R12: INVALID_AT → INVALID_POINTS → INVALID_RECIPIENT → SAME_CUSTOMER
  //      → TRANSFER_LIMIT_EXCEEDED → INSUFFICIENT_POINTS
  const at = parseAt(input.at)
  if (at === null) return { ok: false, error: 'INVALID_AT' }
  const points = input.points
  if (!isValidPoints(points)) return { ok: false, error: 'INVALID_POINTS' }
  const to = input.to
  if (typeof to !== 'string' || to === '') return { ok: false, error: 'INVALID_RECIPIENT' }
  if (to === id) return { ok: false, error: 'SAME_CUSTOMER' }

  const from = peekAccount(store, id)
  // R16: tổng điểm đã chuyển thành công trong cùng ngày VN
  const day = vnDay(at)
  const sentToday = (from.transfers ?? [])
    .filter((x) => vnDay(x.at) === day)
    .reduce((s, x) => s + x.points, 0)
  if (sentToday + points > DAILY_TRANSFER_LIMIT) {
    return { ok: false, error: 'TRANSFER_LIMIT_EXCEEDED' }
  }
  if (balanceAt(from, at) < points) return { ok: false, error: 'INSUFFICIENT_POINTS' }

  const sender = getAccount(store, id)
  const receiver = getAccount(store, to)
  // R13 + R5: trừ FIFO, người nhận nhận đúng phần lô đó, giữ nguyên hạn gốc
  const usable = sender.lots
    .filter((lot) => lot.at <= at && at < lot.expiry && lot.remaining > 0)
    .sort((a, b) => a.expiry - b.expiry)
  let left = points
  for (const lot of usable) {
    if (left === 0) break
    const take = Math.min(lot.remaining, left)
    lot.remaining -= take
    left -= take
    receiver.lots.push({ at, remaining: take, expiry: lot.expiry })
  }
  // R15: không đụng tới purchases của cả hai bên
  sender.transfers.push({ at, points })

  return {
    ok: true,
    value: {
      transferred: points,
      fromBalance: balanceAt(sender, at),
      toBalance: balanceAt(receiver, at),
    },
  }
}

export function getBalance(
  store: Store,
  id: string,
  input: { at: unknown },
): Result<{ points: number; tier: Tier }> {
  const at = parseAt(input.at)
  if (at === null) return { ok: false, error: 'INVALID_AT' }
  const acc = peekAccount(store, id)
  // R2 + R8: hạng và số dư tại thời điểm at
  return { ok: true, value: { points: balanceAt(acc, at), tier: tierOf(spendAt(acc, at)) } }
}
