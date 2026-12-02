/**
 * HỢP ĐỒNG API – Ví điểm thưởng KDN Coffee (M1 + M2)
 *
 * Đã thống nhất với team mobile và đối tác KDN Order. KHÔNG được sửa file này.
 * App mobile và hệ thống của đối tác đang build theo đúng các kiểu dưới đây.
 * Muốn đổi bất cứ thứ gì thì báo trưởng nhóm để họp lại với các team kia.
 * Code của nhóm phải import và dùng nguyên các kiểu này.
 */

export type Tier = 'SILVER' | 'GOLD' | 'DIAMOND'

export type ErrorCode =
  | 'INVALID_AMOUNT'
  | 'INVALID_POINTS'
  | 'INSUFFICIENT_POINTS'
  | 'INVALID_AT'
  | 'INVALID_ORDER'
  | 'INVALID_SIGNATURE'

/** Mọi lỗi: status 400 hoặc 401, body như sau. */
export interface ErrorResponse {
  error: ErrorCode
}

/* ---------- M1: app mobile gọi ---------- */

/** POST /customers/:id/earn */
export interface EarnRequest {
  /** Tiền hoá đơn, VND, số nguyên > 0 */
  amount: number
  /** Thời điểm giao dịch, ISO 8601 có múi giờ */
  at: string
}

export interface EarnResponse {
  earned: number
  balance: number
  tier: Tier
}

/** POST /customers/:id/redeem */
export interface RedeemRequest {
  points: number
  at: string
}

export interface RedeemResponse {
  redeemed: number
  balance: number
}

/** GET /customers/:id/balance?at=<ISO 8601> */
export interface BalanceResponse {
  balance: number
  tier: Tier
}

/* ---------- M2: đối tác KDN Order gọi webhook ---------- */

/** Tên header chứa chữ ký HMAC-SHA256 (hex) của raw body. */
export const PARTNER_SIGNATURE_HEADER = 'X-Signature'

/**
 * POST /webhooks/partner-orders
 * Đối tác gửi tên trường dạng snake_case. Giữ nguyên, không đổi sang camelCase.
 */
export interface PartnerOrderWebhookRequest {
  order_id: string
  customer_id: string
  /** Tổng tiền đơn hàng, VND, số nguyên > 0 */
  total_vnd: number
  /** Thời điểm thanh toán, ISO 8601 có múi giờ */
  paid_at: string
}

export interface PartnerOrderWebhookResponse {
  orderId: string
  customerId: string
  earned: number
  balance: number
  tier: Tier
  /** true khi order_id đã xử lý trước đó (đối tác gửi lại) */
  duplicate: boolean
}
