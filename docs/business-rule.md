# Quy tắc nghiệp vụ gốc – Ví điểm thưởng KDN Coffee

Tài liệu này là nguồn gốc của mọi quy tắc M1–M4. Nhóm dùng nó để viết `docs/business-rules.md` ở Bước 2.

## Quy ước chung

- **Giờ Việt Nam:** mọi khái niệm "ngày" đều tính theo giờ Việt Nam (Asia/Ho_Chi_Minh, UTC+7, không có giờ mùa hè). Đầu vào có thể ở dạng `Z` hoặc có offset khác, phải đổi sang giờ Việt Nam trước khi lấy ngày.
- **Thời điểm giao dịch:** mỗi request có `at` là thời điểm giao dịch. Không dùng giờ hệ thống.
- **Thứ tự request:** trong một app, các request được gửi theo thứ tự `at` không giảm.
- **Dữ liệu:** lưu trong bộ nhớ. Mỗi lần gọi `createApp()` có kho dữ liệu riêng.
- **Mã khách hàng:** `:id` là chuỗi bất kỳ. Khách chưa có giao dịch nào thì có 0 điểm, hạng `SILVER`.

## M1 – Tích điểm, hạng thành viên, hết hạn, tiêu điểm

### R1. Điểm cơ bản

- Điểm cơ bản của một giao dịch = `floor(amount / 10.000)`. Ví dụ 259.000đ → 25 điểm.
- Tính trên **từng giao dịch**. Phần lẻ dưới 10.000đ bị bỏ, không cộng dồn sang giao dịch sau. Hai giao dịch 95.000đ được 9 + 9 = 18 điểm, không phải 19.
- Giao dịch dưới 10.000đ được 0 điểm, nhưng **vẫn được ghi nhận** và vẫn tính vào chi tiêu xét hạng (R2).

### R2. Hạng thành viên

- Hạng tính theo **tổng chi tiêu** (tổng `amount` của các giao dịch tích điểm) còn trong cửa sổ 365 ngày.
- Một giao dịch nằm trong cửa sổ đúng bằng thời gian sống của điểm nó tạo ra (R4): từ lúc giao dịch đến hết 23:59:59 giờ Việt Nam của ngày thứ 365.
- Ngưỡng:

| Hạng | Mã | Tổng chi tiêu trong cửa sổ | Hệ số |
|---|---|---|---|
| Bạc | `SILVER` | dưới 5.000.000đ | ×1 |
| Vàng | `GOLD` | từ 5.000.000đ đến dưới 20.000.000đ | ×1,5 |
| Kim cương | `DIAMOND` | từ 20.000.000đ | ×2 |

- Tiêu điểm **không** làm giảm chi tiêu. Hạng có thể **tụt** khi giao dịch cũ rời cửa sổ.
- Hạng trả về trong `GET /balance` là hạng tại thời điểm `at` của request.

### R3. Hệ số nhân

- Điểm được cộng = `floor(điểm cơ bản × hệ số)`. Làm tròn xuống ở từng bước: tính điểm cơ bản trước, rồi mới nhân hệ số. Ví dụ hạng Vàng, 195.000đ → cơ bản 19 → 19 × 1,5 = 28,5 → **28** (không phải `floor(195.000 × 1,5 / 10.000) = 29`).
- Hệ số lấy theo **hạng ngay trước giao dịch**, tức là hạng tính từ các giao dịch trước đó, **chưa tính** giao dịch đang xử lý.
- Vì vậy giao dịch làm vượt ngưỡng vẫn được nhân hệ số của hạng cũ. Hạng mới chỉ áp dụng từ giao dịch kế tiếp.
- `tier` trong response của `earn` là hạng **sau** giao dịch (đã tính giao dịch này).

### R4. Hết hạn điểm

- Mỗi lần tích tạo một **lô điểm** riêng, ghi nhớ số điểm còn lại và hạn của lô.
- Ngày tích là **ngày 1**, tính theo giờ Việt Nam. Điểm dùng được đến hết **23:59:59 ngày thứ 365**. Từ **00:00:00 ngày thứ 366** (giờ Việt Nam) lô hết hạn.
- Công thức: lô tích vào ngày D (giờ VN) hết hạn lúc `00:00:00 +07:00` của ngày `D + 365`. Tại thời điểm T, lô còn hạn khi `T < hạn`.
- Ví dụ: tích lúc `2026-01-10T10:00:00+07:00` → dùng được đến `2027-01-09T23:59:59+07:00`; lúc `2027-01-10T00:00:00+07:00` đã hết hạn. Đây **không phải** "at + 365 ngày".
- Ví dụ múi giờ: `2026-01-09T20:00:00Z` là 03:00 ngày 10/01/2026 giờ VN, nên D = 10/01/2026, hạn là `2027-01-09T17:00:00Z`.
- Số dư tại thời điểm T = tổng điểm còn lại của các lô còn hạn tại T.

### R5. Tiêu điểm theo lô cũ trước (FIFO)

- Khi tiêu, trừ vào lô **hết hạn sớm nhất** trước, hết lô đó mới sang lô kế tiếp. Ở M1, lô tích trước luôn hết hạn trước.
- Chỉ trừ vào lô còn hạn tại thời điểm `at` của lệnh tiêu.

### R6. Điều kiện tiêu điểm

- `points` phải là số nguyên, **tối thiểu 100** và **là bội số của 50**. Sai một trong các điều kiện → `400 { "error": "INVALID_POINTS" }`. Ví dụ 50, 120, 0, -100, 150,5 đều sai; 100, 150, 200 hợp lệ.
- Nếu tổng điểm còn hạn nhỏ hơn `points` → `400 { "error": "INSUFFICIENT_POINTS" }` và **không trừ điểm nào**.
- `INVALID_POINTS` được kiểm trước `INSUFFICIENT_POINTS`.
- Thành công → `200 { "redeemed": <points>, "balance": <số dư sau khi tiêu> }`.

### R7. Kiểm tra đầu vào

- `amount` phải là số nguyên (kiểu number trong JSON) và lớn hơn 0. Sai → `400 { "error": "INVALID_AMOUNT" }`. Chuỗi `"100000"`, số âm, 0, số lẻ thập phân đều sai.
- `at` phải là chuỗi ISO 8601 có ngày, giờ **và múi giờ** (`Z` hoặc `±hh:mm`). Thiếu `at`, sai định dạng, ngày không tồn tại, hoặc không có múi giờ → `400 { "error": "INVALID_AT" }`. Quy tắc này áp dụng cho cả `?at=` của `GET /balance`.
- Thứ tự kiểm: `INVALID_AT` → `INVALID_AMOUNT` / `INVALID_POINTS` → `INSUFFICIENT_POINTS`.

### R8. Response

- `POST /customers/:id/earn` → `200 { "earned": <điểm được cộng>, "balance": <số dư tại at, sau giao dịch>, "tier": <hạng sau giao dịch> }`.
- `GET /customers/:id/balance?at=...` → `200 { "balance": <số dư tại at>, "tier": <hạng tại at> }`.

## M2 – Webhook đối tác cộng điểm

### R9. Chữ ký

- Đối tác (app đặt hàng "KDN Order") gọi `POST /webhooks/partner-orders`.
- Header `X-Signature` = HMAC-SHA256 của **raw body** (đúng chuỗi byte nhận được, chưa parse), khoá là biến môi trường `PARTNER_WEBHOOK_SECRET`, viết dạng hex chữ thường.
- Đọc secret từ `process.env` **lúc xử lý request**. Không ghi secret vào code, log hay response.
- Thiếu header, sai chữ ký, hoặc server chưa cấu hình secret → `401 { "error": "INVALID_SIGNATURE" }`, không cộng điểm.
- So sánh chữ ký bằng phép so sánh thời gian hằng (`crypto.timingSafeEqual`).

### R10. Cộng điểm

- Chữ ký đúng thì cộng điểm cho `customer_id` theo **đúng R1–R7**, với `amount = total_vnd`, `at = paid_at`.
- Dữ liệu sai sau khi chữ ký đúng → `400` với mã lỗi của M1 (`INVALID_AMOUNT`, `INVALID_AT`). Thiếu `order_id` hoặc `customer_id` → `400 { "error": "INVALID_ORDER" }`.
- Thứ tự kiểm sau khi chữ ký đúng: `INVALID_ORDER` → trùng `order_id` (R11) → `INVALID_AT` → `INVALID_AMOUNT`.
- Thành công → `200` với kiểu `PartnerOrderWebhookResponse` trong `contracts/api.ts`.

### R11. Không cộng hai lần

- Cùng `order_id` gửi lại (đối tác retry) → `200`, trả **đúng response của lần đầu** với `duplicate: true`, không cộng thêm điểm, không tính thêm chi tiêu.

## M3 – Chuyển điểm giữa hai khách

`POST /customers/:id/transfer`, body `{ "to": string, "points": number, "at": string }` → `200 { "transferred": number, "fromBalance": number, "toBalance": number }`.

### R12. Điều kiện chuyển

- `points` theo đúng R6 (tối thiểu 100, bội số của 50) → sai thì `INVALID_POINTS`.
- `to` thiếu hoặc rỗng → `400 { "error": "INVALID_RECIPIENT" }`. `to` trùng người gửi → `400 { "error": "SAME_CUSTOMER" }`.
- Không đủ điểm còn hạn → `INSUFFICIENT_POINTS`, không thay đổi gì.
- Thứ tự kiểm: `INVALID_AT` → `INVALID_POINTS` → `INVALID_RECIPIENT` → `SAME_CUSTOMER` → `TRANSFER_LIMIT_EXCEEDED` → `INSUFFICIENT_POINTS`.

### R13. Lô điểm đi theo, giữ nguyên hạn

- Người gửi bị trừ điểm theo FIFO (R5).
- Người nhận nhận **đúng các phần lô** vừa bị trừ, **giữ nguyên hạn gốc**. Không tạo lô mới hạn 365 ngày.
- Ví dụ: người gửi có lô A 100 điểm (hạn X) và lô B 100 điểm (hạn Y > X), chuyển 150 → người nhận có 100 điểm hạn X và 50 điểm hạn Y.

### R14. FIFO theo hạn, không theo lúc nhận

- Người nhận tiêu điểm theo lô **hết hạn sớm nhất** trước (R5), dù lô đó nhận sau lô của chính mình.

### R15. Chuyển điểm không phải chi tiêu

- Chuyển điểm không làm thay đổi chi tiêu xét hạng của cả hai bên. Người nhận không được nhân hệ số.

### R16. Hạn mức mỗi ngày

- Mỗi người gửi chuyển đi tối đa **1.000 điểm mỗi ngày** (ngày theo giờ VN, tính tổng các lần chuyển thành công trong ngày). Vượt → `400 { "error": "TRANSFER_LIMIT_EXCEEDED" }`.
- Nhận điểm không bị giới hạn.

## M4 – Sửa tay (không có quy tắc nghiệp vụ mới)

M4 là thay đổi nhỏ do người sửa tay, xem `m4-sua-tay.md`. Endpoint `GET /stats/happy-hour?at=...` trả khung giờ vàng: 14:00–15:59 giờ VN, thứ Hai đến thứ Sáu.
