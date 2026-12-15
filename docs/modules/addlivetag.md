# AddLiveTag · Hợp đồng kết nối và kiểm thử

M3 cung cấp dữ liệu để M4 lưu giá. Đọc [giới hạn thực tế](../KNOWN_ISSUES.md). Ba liên kết sau chỉ có trên máy gốc và không bắt buộc để triển khai. Có thể tham khảo [parser Phase 1](../../experiments/addlivetag/input.mjs), [client Phase 1](../../experiments/addlivetag/client.mjs) và [bộ test](../../experiments/addlivetag/tests/client.test.mjs). Viết adapter TypeScript riêng. CLI cũ chỉ chọn một phần trường, vì vậy phải map thêm tên, shop, ảnh, lượng bán và đánh giá khi nguồn có trả.

## Cổng dữ liệu đề xuất

```ts
type Source = 'api' | 'db' | 'fallback' | 'unknown'
type Status = 'success' | 'stale' | 'skipped' | 'not_found' | 'gone'
  | 'no_data' | 'missing' | 'invalid' | 'error' | 'unknown'
type Result<T> = {
  itemId: string
  status: Status
  reason: string | null
  receivedAt: string
  data: T | null
}
type Batch<T> = {
  items: Result<T>[]
  limits: Record<string, number | boolean>
  truncated: boolean
}
type Quote = {
  priceVnd: string | null
  source: Source
  lastUpdateRaw: string | null
  variantExternalId: string | null
  priceKind: 'BASE' | 'FLASH' | 'UNKNOWN'
  metadata: Record<string, string | number | boolean | null>
}
type Daily = {date: string, priceVnd: string, currency: 'VND', recordedTimeRaw: string | null}
interface PriceProvider {
  resolveShortUrl(url: string): Promise<string>
  getPrices(ids: string[], opts: {refresh: boolean, maxApi: number}): Promise<Batch<Quote>>
  getHistory(ids: string[], opts: {days: number}): Promise<Batch<Daily[]>>
}
```

Lỗi toàn yêu cầu như timeout hoặc key bị từ chối trả lỗi có mã, thời gian nhận và giới hạn nếu có. Lỗi từng sản phẩm được giữ trong `items`.

Đề xuất mỗi lần gọi port ứng với một lô đã khử trùng. Tách lô ở service điều phối để mỗi request có hạn mức và kết quả riêng. Trường mở rộng tùy chọn phải qua danh sách cho phép. Fixture và live thực hiện cùng interface.

## Từ đầu vào tới request

1. Nhận chuỗi chữ số dương, `https://shopee.vn/product/<shop>/<item>`, slug kết thúc bằng `-i.<shop>.<item>`, có thể có www, bỏ query và fragment. Nhận short URL https trên đúng `s.shopee.vn` hoặc `vn.shp.ee`. Dùng URL parser và kiểm tra hostname chính xác, protocol, port, credentials, path. Từ chối hostname giả, ID 0, số không an toàn, khoảng trắng trong ID.
2. Gửi HTTPS chỉ đến `https://data.addlivetag.com`, header `X-API-Key` từ backend, từ chối redirect. Không tự tải URL người dùng. Timeout đề xuất 20 giây gồm cả đọc body. Không log URL đầy đủ, đối tượng lỗi chứa headers, cookie, referrer hoặc raw response chưa lọc.
3. Gộp theo item ID để gọi, giữ ánh xạ về từng dòng input. Tránh chuyển ID lớn sang số JS. Nếu phản hồi có ID ở cả hai cấp nhưng mâu thuẫn, không nhận giá. Nếu có shopId trái link đã biết, đánh dấu cần kiểm tra.

| GET | Query | Đọc kết quả |
|---|---|---|
| `/product-data/product-data.php` | `url` được mã hóa bằng URLSearchParams | `status=success` và `productInfo.itemId`, nếu thiếu trả lỗi phân giải. |
| `/product-data/product-data-batch.php` | `item_ids` phân cách bằng dấu phẩy, `max_api` theo ngân sách. Chỉ thêm `clear_cache=1` khi thực sự yêu cầu lấy mới. | `products[]`, `itemId`, `status`, `reason`, `dataSource`, `productInfo` và `limits` |
| `/price-tracking/history.php` | `item_ids`, `type=price`, `days` trong 1–730, không bật changes_only | `range`, `items[].price.points[]`, `stats`, `limits.truncated` |

Mẫu tối giản để viết test, đã bỏ thông tin không cần thiết.

```json
{"status":"success","products":[{"itemId":1589295236,"status":"success","dataSource":"db","productInfo":{"itemId":"1589295236","price":169000,"lastUpdate":"2026-12-14 15:48:51"}},{"itemId":"45703342049","status":"stale","reason":"api_fetch_failed"}],"limits":{"apiRemaining":148,"sourceRateLimited":false}}
```

```json
{"status":"success","range":{"from":"2026-12-13","to":"2026-12-14","days":2},"items":[{"itemId":"1589295236","status":"success","price":{"points":[{"date":"2026-12-14","price":169000,"currency":"VND","recordedTime":"2026-12-14 15:48:51"}],"stats":{"min":169000,"max":169000,"dayCount":1}}}],"limits":{"truncated":false}}
```

## Quy tắc giải mã

- Kiểm tra HTTP, JSON, trạng thái bao ngoài và mảng bắt buộc. Ghép theo ID, sắp trả lại đúng danh sách được yêu cầu. Dòng trùng mâu thuẫn, thiếu dòng hoặc mã ngoài lô không được ghi đè dòng khác. Mã lạ ghi lý do an toàn và giữ nguyên giá tốt cũ.
- `productInfo.price` là giá cấp sản phẩm. Lưu VND nguyên dương sau khi xác minh dạng số, chấp nhận chuỗi thập phân có phần lẻ bằng 0. Không bóc chữ tùy tiện từ `500k`, không làm tròn âm hoặc số lẻ. Hợp đồng hiện tại của Batch Shopee VN cho phép mặc định VND khi thiếu currency, ghi dấu suy luận. Với currency khác VND thì cách ly. Chỉ gắn SKU khi có ID thực sự khớp. Cờ flash không đủ để đổi chuỗi giá BASE.
- Dữ liệu mở rộng từ `productInfo` chỉ lấy các trường đã kiểm tra như `shopId`, `shopName`, `productName`, `imageUrl`, `productLink`, `rating`, `sales`, `inStock`. Không suy ra hết hàng từ việc nguồn không trả stock. Không dùng affiliate URL hoặc định danh affiliate.
- `success` và `api` nghĩa là nguồn báo đã lấy mới, `db` là cache. `stale` hay `fallback` chỉ tham khảo. `gone`, `not_found`, `no_data` cần xử lý riêng, không tự xóa. `skipped` do hết quota giữ lịch thử sau. Xem [quy tắc giá](tracking.md).
- Chia lô ban đầu 20 mã như CLI, giảm theo ngân sách. 20 × 730 = 14.600 điểm theo ngày. Nếu bị cắt, tách đôi lô và thử lại có giới hạn. Một mã vẫn bị cắt thì đánh dấu partial và hiển thị số ngày thực. Không biến lỗi mới thành lịch sử trống. Giữ ngày calendar gốc khi thiếu offset. Không tin thống kê từ nguồn trước khi tự tính trên tập cùng khoảng.
- `401/403` dừng dùng key, `429` tôn trọng Retry-After dạng giây hoặc HTTP date. Ghi nhận `sourceCooldownSeconds`, `sourceRateLimited`, `apiRemaining`, `dbRemaining` và `remaining` khi có. Không dùng giá trị null làm 0. Giữ bộ đếm theo loại hạn mức và nguồn, không coi một HTTP request là một lượt lấy giá.

Đối chiếu khi tích hợp live với [Batch](https://data.addlivetag.com/shopee/) và [History](https://data.addlivetag.com/#price-commission-history). Không dùng key thật trong fixture.
