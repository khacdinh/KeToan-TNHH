# Dàn ý thuyết minh B09-DN (Thông tư 200) và cách lấy số từ phần mềm

Bố cục theo mẫu B09-DN của Thông tư 200. Số hiệu `V.xx` ở cột "Thuyết minh" trên B01 của phần mềm là số của mẫu phần mềm. Khi nộp, đánh số theo mẫu chính thức của chế độ công ty áp dụng **[cần kiểm tra]**.

Quy tắc chung:
- Phần chữ: hỏi người dùng, hoặc chép từ thuyết minh năm trước rồi hỏi có gì thay đổi. Không tự viết chính sách công ty không có.
- Phần số: lấy bằng công cụ `ke-toan-tnhh`, cộng lại bằng code, tổng phải khớp chỉ tiêu trên B01 / B02 / B03. Ghi "khớp mã số …" dưới mỗi bảng.
- Khoản mục không có số dư, không phát sinh cả hai năm thì bỏ, không để bảng trống.

## I. Đặc điểm hoạt động của doanh nghiệp

Hình thức sở hữu (công ty TNHH một / hai thành viên trở lên), lĩnh vực kinh doanh, ngành nghề chính, chu kỳ sản xuất kinh doanh thông thường, số lao động cuối năm (đếm từ `bang-luong` tháng 12), đặc điểm ảnh hưởng đến BCTC trong năm. Lấy tên, mã số thuế, địa chỉ từ `tong_quan` nếu có; phần còn lại hỏi.

## II. Kỳ kế toán, đơn vị tiền tệ

Năm tài chính 01/01 – 31/12; đơn vị tiền tệ: đồng Việt Nam (VND).

## III. Chuẩn mực và chế độ kế toán áp dụng

Chế độ kế toán công ty áp dụng cho năm (TT200 / TT99/2025 / TT133) **[cần kiểm tra với kế toán trưởng]**. Tuyên bố tuân thủ chuẩn mực và chế độ kế toán Việt Nam.

## IV. Các chính sách kế toán áp dụng

Hỏi và ghi: nguyên tắc ghi nhận tiền; phương pháp tính giá xuất kho (bình quân / nhập trước xuất trước, theo cài đặt phần mềm) và hạch toán hàng tồn kho (kê khai thường xuyên); phương pháp khấu hao TSCĐ (đường thẳng) và thời gian khấu hao theo nhóm; phân bổ chi phí trả trước, công cụ dụng cụ; ghi nhận doanh thu (bán hàng, dịch vụ, hợp đồng xây dựng); chi phí đi vay; dự phòng; thuế TNDN hiện hành, thuế suất áp dụng.

## V. Thông tin bổ sung cho Bảng cân đối kế toán

| Mục | Nội dung | Lấy số |
|---|---|---|
| V.01 Tiền | Tiền mặt, tiền gửi ngân hàng (từng ngân hàng), tiền đang chuyển | `trial-balance` level 2–3: 111x, 112x, 113; cuối năm, đầu năm |
| V.02 Đầu tư tài chính | Chứng khoán kinh doanh, nắm giữ đến ngày đáo hạn (tiền gửi có kỳ hạn), dự phòng | 121, 128x, 229x |
| V.03 Phải thu | Phải thu khách hàng (chi tiết khách hàng chiếm từ 10% tổng trở lên), trả trước người bán, phải thu khác (tạm ứng 141, ký quỹ 244, 1388…) | `debt-summary` 131, 331 (dư Nợ), 141, 1388 |
| Nợ xấu | Khoản quá hạn, khó đòi, dự phòng đã lập | `tuoi-no` tk 131 |
| V.04 Hàng tồn kho | Nguyên vật liệu 152, công cụ 153, chi phí SXKD dở dang 154 (theo công trình nếu có), thành phẩm 155, hàng hoá 156; dự phòng 2294 | `trial-balance` level 1 các TK trên; `stock-summary`; dở dang theo công trình: `phan-tich` dim `ma_sp` |
| V.05 Thuế phải thu | Thuế nộp thừa (333 dư Nợ theo từng loại thuế) | `trial-balance` level 3: 333x |
| V.08 TSCĐ hữu hình | Bảng tăng giảm: nguyên giá, hao mòn, giá trị còn lại, đầu năm – tăng – giảm – cuối năm, theo nhóm (nhà cửa, máy móc, phương tiện, thiết bị quản lý) | `bang-khau-hao` tháng 12; `ledger` tk 211, 2141 |
| V.10 TSCĐ vô hình | Như trên | 213, 2143 |
| V.14 Chi phí trả trước | Ngắn hạn / dài hạn (sau điều chỉnh trình bày), chi tiết khoản lớn | 242, `bang-phan-bo` |
| V.15 / V.20 Vay | Từng khoản vay: bên cho vay, số đầu năm, tăng, giảm, cuối năm, lãi suất, thời hạn, phần đến hạn trả trong 12 tháng | `ledger` tk 341 theo `ma_dt` |
| V.16 Thuế phải nộp | Bảng từng loại thuế: đầu năm, số phải nộp trong năm, đã nộp, cuối năm (GTGT 3331, TNDN 3334, TNCN 3335, môn bài / khác 3338, 3339) | `trial-balance` level 3: 333x; `ledger` từng TK |
| V.17 Chi phí phải trả | Chi tiết khoản trích trước | 335 |
| V.18 Phải trả khác | Kinh phí công đoàn 3382, BHXH 3383, BHYT 3384, BHTN 3389, khác 3388 | `trial-balance` level 2: 338x |
| Phải trả người bán | Chi tiết nhà cung cấp chiếm từ 10% tổng trở lên, nợ quá hạn | `debt-summary` 331 (dư Có) |
| V.22 Vốn chủ sở hữu | Bảng biến động: vốn góp 4111, lợi nhuận chưa phân phối 421, quỹ; đầu năm – tăng – giảm – cuối năm; vốn góp theo từng thành viên (vốn điều lệ, đã góp) | `ledger` tk 4111, 421; vốn điều lệ theo giấy đăng ký: hỏi |

## VI. Thông tin bổ sung cho Báo cáo kết quả hoạt động kinh doanh

| Nội dung | Lấy số |
|---|---|
| Doanh thu bán hàng, cung cấp dịch vụ, hợp đồng xây dựng (5111, 5112, 5113…) | `trial-balance` level 2: 511x, phát sinh Có trừ kết chuyển; khớp B02 mã 01 |
| Các khoản giảm trừ doanh thu | 521x; khớp mã 02 |
| Giá vốn hàng bán | 632; khớp mã 11 |
| Doanh thu, chi phí tài chính (lãi tiền gửi, lãi vay, chênh lệch tỷ giá) | 515, 635, 6354 |
| Chi phí bán hàng, quản lý doanh nghiệp theo khoản mục (nhân viên, vật liệu, khấu hao, dịch vụ mua ngoài, khác) | `trial-balance` level 2: 641x, 642x |
| Chi phí sản xuất kinh doanh theo yếu tố (nguyên vật liệu, nhân công, khấu hao, dịch vụ mua ngoài, khác) | Cộng theo yếu tố từ 621, 622, 627, 641, 642 level 2 |
| Thu nhập khác, chi phí khác | 711, 811 |
| Chi phí thuế TNDN hiện hành: lợi nhuận kế toán, điều chỉnh tăng / giảm, thu nhập tính thuế, thuế suất, thuế phải nộp | B02 mã 50, 51; tờ khai 03/TNDN (hỏi số điều chỉnh) |

## VII. Thông tin bổ sung cho Báo cáo lưu chuyển tiền tệ

Giao dịch không bằng tiền ảnh hưởng đến BCTC (mua tài sản bằng nhận nợ, bù trừ công nợ – phiếu BT), tiền vay thực thu / thực trả trong năm. Hỏi người dùng; giao dịch bù trừ lấy từ `danh_sach_chung_tu` loại BT.

## VIII. Những thông tin khác

Nợ tiềm tàng, cam kết; sự kiện phát sinh sau ngày kết thúc năm tài chính; giao dịch và số dư với bên liên quan (thành viên góp vốn, giám đốc, công ty cùng chủ); thông tin so sánh (điều chỉnh số năm trước nếu có); hoạt động liên tục: nếu vốn chủ sở hữu âm (B01 mã 400 < 0) hoặc lỗ lớn, phải nêu kế hoạch của chủ sở hữu.

Người lập, kế toán trưởng, giám đốc ký; ngày lập.
