---
name: bao-cao-tai-chinh
description: Lập nháp và soát bộ báo cáo tài chính năm (hoặc giữa niên độ) theo Thông tư 200 từ số liệu phần mềm "Kế toán TNHH" — điều kiện khoá sổ trước khi lập (chạy cuối tháng đủ 12 tháng, kết chuyển 911, khấu hao, giá vốn, thuế TNDN 8211/3334, số dư đầu năm), lấy B01-DN Bảng cân đối kế toán, B02-DN Kết quả kinh doanh, B03-DN Lưu chuyển tiền tệ (trực tiếp / gián tiếp), kiểm tra chéo giữa các báo cáo và với tờ khai thuế, soạn thuyết minh B09-DN, phân tích chỉ số, hạn nộp và nơi nộp. Dùng khi người dùng nói "lập báo cáo tài chính", "BCTC năm 2026", "báo cáo tài chính cuối năm", "kiểm tra BCTC trước khi nộp", "thuyết minh báo cáo tài chính", "lưu chuyển tiền tệ", "kết quả kinh doanh năm nay lãi hay lỗ", "hạn nộp BCTC".
---

# Báo cáo tài chính (TT200, phần mềm Kế toán TNHH)

Phần mềm tự lập B01-DN, B02-DN, B03-DN theo Thông tư 200; **không** lập thuyết minh B09-DN. Cách lấy số từng chỉ tiêu: `references/chi-tieu-b01-b02.md`. Dàn ý thuyết minh: `references/thuyet-minh-b09.md`. Kiểm tra chi tiết số dư, công nợ lưỡng tính, ngắn hạn / dài hạn: dùng skill `can-doi-ke-toan` nếu có.

Mọi phép tính làm bằng code. Viết số có dấu chấm ngăn cách hàng nghìn (1.250.000 đ). Không đoán số liệu; thiếu thì ghi `[CẦN BỔ SUNG]` và hỏi.

## 0. Chế độ kế toán và mẫu biểu

- Thông tư 99/2025 thay Thông tư 200 từ năm tài chính bắt đầu 01/01/2026. Doanh nghiệp nhỏ và vừa có thể chọn Thông tư 133. Phần mềm vẫn lập theo mẫu TT200.
- Vì vậy với **BCTC năm 2026**: số liệu, kiểm tra trong skill này vẫn dùng được, nhưng **mẫu nộp** (tên chỉ tiêu, mã số) phải đối chiếu với chế độ công ty đã chọn, trên HTKK / iTaxViewer bản mới nhất **[cần kiểm tra]**. Nói rõ điều này một lần ở đầu và ở cuối câu trả lời; không tự khẳng định mẫu TT99 có chỉ tiêu nào nếu chưa có văn bản.

## 1. Điều kiện trước khi lập (khoá sổ)

Gọi `tong_quan` để biết năm có số liệu và ngày khoá sổ. Rồi kiểm tra, mỗi mục ghi Đạt / Chưa / Không áp dụng:

1. **Chạy cuối tháng đủ**: `trang_thai_cuoi_thang` cho từng tháng có số liệu. Bước nào `chua` hoặc `can_chay_lai` → người dùng chạy lại Kế toán tổng hợp › Tổng hợp cuối kỳ › Chạy cuối tháng (chạy lại nhiều lần không sao). Tháng 12 phải có bước kết chuyển.
2. **Chứng từ sạch**: `kiem_tra_chung_tu` không còn lỗi thiếu đối tượng, vật tư, tài khoản.
3. **Số dư đầu năm**: đã nhập và khớp BCTC năm trước đã nộp (xem skill `can-doi-ke-toan` mục 2).
4. **Tiền**: dư 111 khớp biên bản kiểm quỹ, dư 112 khớp sao kê ngân hàng 31/12 từng tài khoản (`bao_cao` ten `ledger` tk 111 / 112). Tiền âm là lỗi, không lập BCTC khi còn.
5. **Hàng tồn kho**: `stock-summary` không có mã tồn âm; khớp biên bản kiểm kê.
6. **TSCĐ, CCDC**: `bang-khau-hao` và `bang-phan-bo` tháng 12 đủ. 211 / 213 có số dư mà bước khấu hao báo "Chưa có tài sản cố định" → tài sản chưa được khai báo thẻ, khấu hao chưa trích: khai báo rồi chạy lại cuối tháng.
7. **Công nợ**: có biên bản đối chiếu với khách hàng, nhà cung cấp lớn (`debt-summary` 131, 331).
8. **Thuế TNDN năm**: đã hạch toán Nợ 8211 / Có 3334 theo số quyết toán (hoặc 0 nếu lỗ); `cit-provisional` để xem số tạm tính.
9. **Khoá sổ**: làm xong thì đề nghị người dùng đặt ngày khoá sổ trong phần mềm để không ai sửa số đã báo cáo.

Còn mục **Chưa** ở 1, 3, 4, 8: lập được bản nháp để xem, nhưng ghi rõ "chưa đủ điều kiện nộp".

## 2. Lấy báo cáo

Gọi `bao_cao` với `nam` và:

| Báo cáo | ten | Tham số |
|---|---|---|
| B01-DN | `balance-sheet` | `den` = YYYY-12-31 (hoặc ngày cuối kỳ giữa niên độ) |
| B02-DN | `income-statement` | `tu` = YYYY-01-01, `den` |
| B03-DN | `cash-flow` | `tu`, `den`, `phuong_phap` = `truc_tiep` hoặc `gian_tiep` (theo cách công ty đã lập năm trước; không rõ thì hỏi, doanh nghiệp nhỏ thường dùng trực tiếp) |
| Cân đối số phát sinh | `trial-balance` | `level` 1, sau đó 2 khi cần chi tiết |

Cột "kỳ trước" của B02 và cột "đầu năm" của B01 chỉ đúng khi phần mềm có số liệu năm trước / số dư đầu năm. Năm đầu dùng phần mềm thì lấy cột kỳ trước từ BCTC năm trước đã nộp (hỏi người dùng file).

## 3. Kiểm tra chéo

Tính từng cặp bằng code, trình bày bảng: kiểm tra, vế trái, vế phải, chênh, kết luận.

| # | Kiểm tra | Phải bằng |
|---|---|---|
| 1 | B01 mã 270 | B01 mã 440 |
| 2 | B01 mã 110 cuối kỳ | B03 mã 70 (phần mềm tự so, trả về khớp / không khớp) |
| 3 | B03 mã 60 | B01 mã 110 đầu năm |
| 4 | B01 mã 421 cuối kỳ − đầu năm | B02 mã 60 − lợi nhuận đã chia, đã trích quỹ trong năm |
| 5 | B02 mã 51 | Phát sinh Nợ 8211 trong năm; số thuế TNDN trên tờ khai quyết toán 03/TNDN |
| 6 | B02 mã 01 | Doanh thu trên tờ khai GTGT cả năm (`to_khai_gtgt` từng kỳ, cộng lại); chênh phải giải thích được (doanh thu không chịu thuế, thời điểm xuất hoá đơn) |
| 7 | B02 mã 11 | Có doanh thu bán hàng hoá mà mã 11 = 0 → chưa chạy tính giá vốn |
| 8 | B02 mã 23 | Không lớn hơn mã 22 |
| 9 | B01 cột đầu năm, B02 cột kỳ trước | BCTC năm trước đã nộp |
| 10 | B01 chỉ tiêu dự phòng, hao mòn | Số âm |

Lệch ở 1, 2, 3, 4 là lỗi: dừng, chỉ ra nguyên nhân có thể (skill `can-doi-ke-toan`), không trình bày bản đó như bản hoàn chỉnh.

Mẫu của phần mềm đưa hết 242, 341, công nợ, 3387 vào ngắn hạn: phần dài hạn phải điều chỉnh khi trình bày (chi tiết ở skill `can-doi-ke-toan` mục 4).

## 4. Thuyết minh B09-DN

Soạn theo `references/thuyet-minh-b09.md`: phần chữ (đặc điểm, chính sách) hỏi người dùng hoặc lấy từ năm trước; phần số lấy từ phần mềm như file đó chỉ dẫn. Mọi số trong thuyết minh phải khớp chỉ tiêu tương ứng trên B01 / B02 / B03; tự cộng lại và ghi "đã khớp" hoặc chênh bao nhiêu.

## 5. Phân tích nhanh (khi người dùng hỏi)

Tính từ B01 / B02, so với năm trước nếu có:
- Biên lợi nhuận gộp = 20 / 10; biên lợi nhuận ròng = 60 / 10.
- Khả năng thanh toán hiện hành = 100 / 310; nhanh = (110 + 120 + 130) / 310.
- Nợ / vốn chủ sở hữu = 300 / 400. Vốn chủ âm (400 < 0) là cảnh báo lớn: nêu rõ.
- Vòng quay phải thu = 10 / bình quân 131; vòng quay hàng tồn kho = 11 / bình quân 141.

Giải thích biến động lớn bằng số liệu (`phan-tich` theo khoản mục, công trình), không phỏng đoán.

## 6. Đầu ra và nộp

1. Bảng số liệu B01, B02, B03 theo **mã số** (cột kỳ này, kỳ trước / đầu năm), đã áp dụng điều chỉnh trình bày nếu có, để người dùng nhập vào HTKK hoặc đối chiếu với bản in từ phần mềm.
2. Bảng kiểm tra chéo (mục 3) và danh sách điều kiện khoá sổ (mục 1).
3. Bản nháp thuyết minh B09-DN, phần thiếu ghi `[CẦN BỔ SUNG]`.
4. Bảng **Cần anh/chị kiểm tra**: lỗi, điều chỉnh trình bày, mẫu biểu TT99 / TT133 / TT200 **[cần kiểm tra]**.
5. Hạn nộp BCTC năm: chậm nhất ngày cuối cùng của tháng thứ 3 sau khi kết thúc năm tài chính, cùng hồ sơ quyết toán thuế TNDN; năm 2026 là **31/03/2027** (ngày nghỉ thì theo quy định lùi hạn). Nộp cho cơ quan thuế qua thuế điện tử; nơi nhận khác (đăng ký kinh doanh, thống kê) theo chế độ công ty áp dụng **[cần kiểm tra]**. Người lập, kế toán trưởng (hoặc phụ trách kế toán) và người đại diện theo pháp luật ký.
6. Không tự nộp, không tự khoá sổ. Sửa chứng từ chỉ qua `xem_truoc_*` rồi chờ người dùng đồng ý.
7. Câu chốt: "Bản nháp – kế toán trưởng hoặc dịch vụ kế toán soát xét trước khi ký nộp. Số liệu và mẫu nộp cần đối chiếu lại trên HTKK."
