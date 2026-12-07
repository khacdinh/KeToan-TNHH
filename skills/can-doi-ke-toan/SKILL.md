---
name: can-doi-ke-toan
description: Kiểm tra và giải thích Bảng cân đối kế toán B01-DN và Bảng cân đối số phát sinh (cân đối tài khoản) theo Thông tư 200 trên phần mềm "Kế toán TNHH" — tài sản có bằng nguồn vốn không, tổng phát sinh Nợ = Có, số dư đầu năm, tài khoản dư sai bên (tiền âm, kho âm, 133 dư Có, 214 dư Nợ), công nợ lưỡng tính 131/331/141/334/338/333 theo từng đối tượng, đối tượng bị bỏ trống, 421 so với lợi nhuận B02, phân loại ngắn hạn – dài hạn (242, 341, 131, 331) mà phần mềm chưa tách, chỉ tiêu nào lấy từ tài khoản nào. Dùng khi người dùng hỏi "bảng cân đối kế toán", "cân đối kế toán có cân không", "bảng cân đối phát sinh", "cân đối tài khoản", "tại sao tài sản không bằng nguồn vốn", "chỉ tiêu 131 / 312 / 421 lấy ở đâu", "tiền mặt bị âm", "số dư đầu năm sai", "kiểm tra số dư trước khi lập báo cáo tài chính".
---

# Bảng cân đối kế toán và cân đối số phát sinh (TT200)

Công ty ghi sổ trên phần mềm "Kế toán TNHH", hệ thống tài khoản **Thông tư 200**. Cách phần mềm lấy số cho từng mã số: `references/chi-tieu-b01-b02.md`. Đọc file đó trước khi giải thích một chỉ tiêu.

Năm tài chính 2026: Thông tư 99/2025 thay Thông tư 200 từ năm tài chính bắt đầu 01/01/2026 (doanh nghiệp nhỏ và vừa có thể chọn TT133). Mẫu của phần mềm vẫn là TT200. Khi người dùng sắp **nộp** báo cáo, nhắc một lần: mẫu nộp năm 2026 cần kế toán trưởng xác nhận theo chế độ công ty đã chọn **[cần kiểm tra]**. Các kiểm tra số dư dưới đây vẫn dùng được.

## 1. Lấy số liệu

Có công cụ `ke-toan-tnhh` (MCP của phần mềm) thì tự lấy, không bắt người dùng gõ lại:

| Cần | Gọi |
|---|---|
| Năm có số liệu, ngày khoá sổ | `tong_quan` |
| Bảng cân đối số phát sinh | `bao_cao` ten `trial-balance`, `nam`, `level` 1 (tổng hợp) hoặc 2–3 (chi tiết); `tu`, `den` khi cần một kỳ |
| B01-DN | `bao_cao` ten `balance-sheet`, `den` = ngày cuối kỳ. Kết quả có `can_doi` và `chenh_lech` |
| B02-DN | `bao_cao` ten `income-statement`, `tu`, `den` |
| Dư theo từng đối tượng | `bao_cao` ten `debt-summary`, `tk` (131, 331, 141, 334, 338, 333…) |
| Sổ chi tiết để truy lỗi | `bao_cao` ten `ledger`, `tk`, tuỳ chọn `ma_dt`, `tu`, `den` |
| Bước cuối tháng chưa chạy | `trang_thai_cuoi_thang` |
| Chứng từ thiếu đối tượng, vật tư, tài khoản | `kiem_tra_chung_tu` |

Không có công cụ: đề nghị người dùng xuất Excel từ phần mềm (Báo cáo › Bảng cân đối kế toán, Bảng cân đối phát sinh) rồi tải lên.

Mọi phép cộng trừ, so sánh làm bằng code, không tính nhẩm. Viết số có dấu chấm ngăn cách hàng nghìn (1.250.000 đ).

## 2. Kiểm tra bảng cân đối số phát sinh (làm trước B01)

Từ `trial-balance` level 1:

1. **Ba cặp phải bằng nhau**: tổng dư đầu Nợ = Có, tổng phát sinh Nợ = Có, tổng dư cuối Nợ = Có. Lệch là lỗi dữ liệu nghiêm trọng (số dư đầu nhập lệch): dừng, báo người dùng kiểm tra Đầu kỳ › Số dư đầu tài khoản.
2. **Số dư đầu năm**: toàn bộ bằng 0 mà năm trước công ty đã hoạt động → **chưa nhập số dư đầu năm**, mọi chỉ tiêu B01 sai. Có số liệu năm trước trong phần mềm thì dư đầu năm nay phải bằng dư cuối năm trước (dùng chức năng "Chuyển số dư sang năm sau"); không có thì so với BCTC năm trước đã nộp.
3. **Tài khoản dư sai bên** (tính theo tài khoản cấp 1, công nợ xem mục 3):

| Dấu hiệu | Nguyên nhân hay gặp | Truy bằng |
|---|---|---|
| 111, 112 dư Có (tiền âm) | Thiếu phiếu thu / báo có, chi trùng, chưa nhập dư đầu tiền | `ledger` tk 111 / 112, đối chiếu sổ quỹ, sao kê |
| 152–156 dư Có | Xuất kho trước khi nhập, sai mã vật tư, sai kho | `stock-summary`, `stock-card` |
| 133 dư Có | Hạch toán giảm thuế đầu vào quá số có | `ledger` tk 133 |
| 211, 213 dư Có / 214 dư Nợ | Ghi giảm tài sản sai | `ledger`, `bang-khau-hao` |
| 211, 213 có số dư nhưng 214 bằng 0, và `trang_thai_cuoi_thang` bước khấu hao báo "Chưa có tài sản cố định" | Mua tài sản bằng phiếu kế toán nhưng chưa khai báo thẻ TSCĐ, nên khấu hao chưa trích | Danh mục tài sản cố định trong phần mềm; sau khi khai báo, chạy lại cuối tháng các tháng từ khi đưa vào sử dụng |
| 4111 dư Nợ | Nhập vốn góp sai bên | `ledger` tk 4111 |
| Đầu 5, 6, 7, 8 còn dư cuối năm | Chưa kết chuyển 911 (bước "kết chuyển" của Chạy cuối tháng 12) | `trang_thai_cuoi_thang` tháng 12 |
| 911 còn dư | Kết chuyển chưa hết | `ledger` tk 911 |

Báo lỗi kèm số tiền, tài khoản, và chứng từ nghi ngờ (số chứng từ, ngày) nếu tìm được.

## 3. Công nợ lưỡng tính

Tài khoản 131, 331, 141, 334, 338, 333, 337 (đánh dấu `L` trong `references/chi-tieu-b01-b02.md`) được phần mềm tách **theo từng đối tượng**: đối tượng dư Nợ vào bên Tài sản, dư Có vào bên Nguồn vốn, không bù trừ. Vì vậy B01 khác số dư ròng trên bảng cân đối số phát sinh là đúng.

Với mỗi tài khoản có số dư, gọi `debt-summary`:
- Dòng "(chưa chỉ định đối tượng)" ở 131, 331, 141: chứng từ thiếu mã khách hàng / nhà cung cấp / nhân viên, phải sửa (`ledger` với tk đó để tìm chứng từ). Ở 334, 338, 333 thì bình thường: bút toán lương, bảo hiểm, thuế do phần mềm tự lập ghi tổng, không theo người.
- 131 dư Có (người mua trả trước, mã 313), 331 dư Nợ (trả trước người bán, mã 132): hỏi người dùng có đúng là tiền ứng trước không, hay ghi nhầm đối tượng.
- Cùng một khách hàng / nhà cung cấp có hai mã đối tượng (một dư Nợ, một dư Có) → nên gộp mã.

## 4. Kiểm tra B01-DN

1. `can_doi` = true (mã 270 = 440). Nếu lệch (`chenh_lech` ≠ 0): tài khoản có số dư nhưng không thuộc chỉ tiêu nào (so danh sách tài khoản có số dư với cột "Cách lấy"; ví dụ 161), hoặc mẫu báo cáo trong phần mềm đã bị sửa.
2. **421 và B02**: 421 cuối kỳ − 421 đầu năm = lợi nhuận sau thuế B02 mã 60 − lợi nhuận đã chia, đã trích quỹ trong năm. Lệch thì có bút toán ghi thẳng vào 421 cần giải thích.
3. **Chỉ tiêu dự phòng, hao mòn** (122, 137, 149, 223, 226, 229, 232, 254) phải là số âm. Dương là sai bên.
4. **Cho vay ngắn hạn 1283** chỉ nằm ở mã 135; mã 123 lấy 1281, 1282, 1288. Nếu 1283 có số dư mà mã 123 lớn hơn tổng 1281 + 1282 + 1288 thì phần mềm đang chạy bản cũ (cộng 1283 hai lần): đề nghị người dùng cập nhật phần mềm và mở lại.
5. **Phân loại ngắn hạn – dài hạn phần mềm chưa tách**. Mẫu đưa toàn bộ vào ngắn hạn:

| Tài khoản | Phần mềm đưa vào | Phần trên 12 tháng (hoặc hơn một chu kỳ kinh doanh) phải trình bày ở |
|---|---|---|
| 242 Chi phí trả trước | 151 | 261 |
| 341 Vay và nợ thuê tài chính | 311 | 338 (phần đến hạn trả trong 12 tháng tới giữ ở 311) |
| 131 dư Nợ / 331 dư Có | 131 / 312 | 211 / 331 |
| 331 dư Nợ / 131 dư Có | 132 / 313 | 212 / 332 |
| 3387 Doanh thu chưa thực hiện | 319 | 336 |
| 335, 338 | 316, 320 | 333, 337 |

   Có số dư ở các tài khoản này thì hỏi người dùng thời hạn còn lại (hợp đồng vay, hợp đồng thuê, kỳ phân bổ), rồi lập **bảng điều chỉnh trình bày**: chỉ tiêu, số phần mềm, số điều chỉnh, số trình bày. Đây chỉ là chuyển chỉ tiêu khi trình bày, **không** lập bút toán. Tổng tài sản và tổng nguồn vốn không đổi.
6. **Cột đầu năm** = số dư đầu năm đã nhập. Phải khớp cột cuối năm của B01 năm trước đã nộp, cả sau khi điều chỉnh trình bày như trên.

## 5. Giải thích một chỉ tiêu

Khi người dùng hỏi "mã X lấy ở đâu / sao bằng Y": tra `references/chi-tieu-b01-b02.md`, nêu tài khoản và cách lấy, rồi chứng minh bằng số: số dư từng tài khoản (hoặc từng đối tượng nếu là `L`) cộng ra đúng số trên báo cáo. Không khớp thì nói rõ phần chênh và nghi ngờ (mẫu đã sửa, kỳ khác ngày).

## 6. Đầu ra

1. Kết luận một dòng: "Bảng cân đối **cân** / **không cân** (chênh …)".
2. Bảng **Lỗi phải sửa** (sai số liệu: tiền âm, kho âm, thiếu đối tượng, thiếu số dư đầu…), mỗi dòng: tài khoản, số tiền, nguyên nhân có thể, cách sửa trong phần mềm.
3. Bảng **Điều chỉnh trình bày** (ngắn hạn / dài hạn), nếu có.
4. Bảng **Cần anh/chị xác nhận** (trả trước, thời hạn vay, chính sách).
5. Sửa chứng từ trong phần mềm chỉ qua `xem_truoc_*` rồi chờ người dùng đồng ý (`xac_nhan_thay_doi`); không tự sửa nhiều chứng từ một lúc.
6. Câu chốt: "Số liệu nháp – kế toán trưởng soát xét trước khi ký nộp."
