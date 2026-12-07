# Chỉ tiêu B01-DN và B02-DN trong phần mềm Kế toán TNHH

Sinh từ mẫu mặc định `src/data/bc_mau.json` của phần mềm (Thông tư 200). Người dùng có thể đã sửa mẫu trong phần mềm: khi số liệu lệch với bảng này, hỏi lại.

Cách đọc cột **Cách lấy**:
- `TK …`: số dư cuối kỳ (B01) của các tài khoản bắt đầu bằng các số đó. Bên Tài sản lấy Dư Nợ − Dư Có; bên Nguồn vốn lấy Dư Có − Dư Nợ. Dự phòng, hao mòn (229x, 214x) vì thế ra số âm.
- `L` (lưỡng tính): tính **theo từng đối tượng** (khách hàng, nhà cung cấp, nhân viên…), chỉ cộng đối tượng có dư đúng bên. Cùng tài khoản 131 có thể nằm ở 131 (dư Nợ) và 313 (dư Có), không bù trừ.
- `P`: 421 cộng thêm lãi/lỗ của năm chưa kết chuyển (đầu 5–8 và 911), nên B01 vẫn cân khi chưa kết chuyển cuối năm.
- Công thức `110+120…`: cộng các mã số con.

## B01-DN – Bảng cân đối kế toán

| Mã số | Chỉ tiêu | Cách lấy | Thuyết minh |
|---|---|---|---|
| 100 | A. Tài sản ngắn hạn | 110+120+130+140+150 |  |
| 110 | I. Tiền và các khoản tương đương tiền | 111+112 |  |
| 111 | 1. Tiền | TK 111, 112, 113 | V.01 |
| 112 | 2. Các khoản tương đương tiền | — (phần mềm để trống) |  |
| 120 | II. Đầu tư tài chính ngắn hạn | 121+122+123 | V.02 |
| 121 | 1. Chứng khoán kinh doanh | TK 121 |  |
| 122 | 2. Dự phòng giảm giá chứng khoán kinh doanh | TK 2291 |  |
| 123 | 3. Đầu tư nắm giữ đến ngày đáo hạn | TK 1281, 1282, 1288 |  |
| 130 | III. Các khoản phải thu ngắn hạn | 131+132+133+134+135+136+137+139 |  |
| 131 | 1. Phải thu ngắn hạn của khách hàng | TK 131 (L) |  |
| 132 | 2. Trả trước cho người bán | TK 331 (L) |  |
| 133 | 3. Phải thu nội bộ ngắn hạn | TK 1362, 1363, 1368 |  |
| 134 | 4. Phải thu theo tiến độ kế hoạch hợp đồng xây dựng | TK 337 (L) |  |
| 135 | 5. Phải thu về cho vay ngắn hạn | TK 1283 |  |
| 136 | 6. Phải thu ngắn hạn khác | TK 1385, 1388, 334, 338, 141, 244 (L) | V.03 |
| 137 | 7. Dự phòng phải thu ngắn hạn khó đòi | TK 2293 |  |
| 139 | 8. Tài sản thiếu chờ xử lý | TK 1381 |  |
| 140 | IV. Hàng tồn kho | 141+149 |  |
| 141 | 1. Hàng tồn kho | TK 151, 152, 153, 154, 155, 156, 157, 158 | V.04 |
| 149 | 2. Dự phòng giảm giá hàng tồn kho | TK 2294 |  |
| 150 | V. Tài sản ngắn hạn khác | 151+152+153+154+155 |  |
| 151 | 1. Chi phí trả trước ngắn hạn | TK 242 |  |
| 152 | 2. Thuế giá trị gia tăng được khấu trừ | TK 133 |  |
| 153 | 3. Thuế và các khoản khác phải thu Nhà nước | TK 333 (L) | V.05 |
| 154 | 4. Giao dịch mua bán lại trái phiếu Chính phủ | TK 171 |  |
| 155 | 5. Tài sản ngắn hạn khác | — (phần mềm để trống) |  |
| 200 | B. Tài sản dài hạn | 210+220+230+240+250+260 |  |
| 210 | I. Các khoản phải thu dài hạn | 211+212+213+214+215+216+219 |  |
| 211 | 1. Phải thu dài hạn của khách hàng | — (phần mềm để trống) |  |
| 212 | 2. Trả trước cho người bán dài hạn | — (phần mềm để trống) |  |
| 213 | 3. Vốn kinh doanh ở đơn vị trực thuộc | TK 1361 |  |
| 214 | 4. Phải thu nội bộ dài hạn | — (phần mềm để trống) | V.06 |
| 215 | 5. Phải thu về cho vay dài hạn | — (phần mềm để trống) |  |
| 216 | 5. Phải thu dài hạn khác | — (phần mềm để trống) | V.07 |
| 219 | 6. Dự phòng phải thu dài hạn khó đòi | — (phần mềm để trống) |  |
| 220 | II. Tài sản cố định | 221+224+227 | V.08 |
| 221 | 1. TSCĐ hữu hình | 222+223 |  |
| 222 | - Nguyên giá | TK 211 |  |
| 223 | - Giá trị hao mòn lũy kế | TK 2141 |  |
| 224 | 2. TSCĐ thuê tài chính | 225+226 | V.09 |
| 225 | - Nguyên giá | TK 212 |  |
| 226 | - Giá trị hao mòn lũy kế | TK 2142 |  |
| 227 | 3. TSCĐ vô hình | 228+229 | V.10 |
| 228 | - Nguyên giá | TK 213 |  |
| 229 | - Giá trị hao mòn lũy kế | TK 2143 |  |
| 230 | III. Bất động sản đầu tư | 231+232 | V.12 |
| 231 | - Nguyên giá | TK 217 |  |
| 232 | - Giá trị hao mòn lũy kế | TK 2147 |  |
| 240 | IV. Tài sản dở dang dài hạn | 241+242 |  |
| 241 | 1. Chi phí sản xuất kinh doanh dài hạn | — (phần mềm để trống) |  |
| 242 | 2. Chi phí xây dựng cơ bản dở dang | TK 241 |  |
| 250 | V. Đầu tư tài chính dài hạn | 251+252+253+254+255 |  |
| 251 | 1. Đầu tư vào công ty con | TK 221 |  |
| 252 | 2. Đầu tư vào công ty liên doanh, liên kết | TK 222 |  |
| 253 | 3. Đầu tư khác vào công cụ vốn | TK 228 | V.13 |
| 254 | 4. Dự phòng đầu tư tài chính dài hạn | TK 2292 |  |
| 255 | 5. Đầu tư nắm giữ đến ngày đáo hạn | — (phần mềm để trống) |  |
| 260 | VI. Tài sản dài hạn khác | 261+262+263+268 |  |
| 261 | 1. Chi phí trả trước dài hạn | — (phần mềm để trống) | V.14 |
| 262 | 2. Tài sản thuế thu nhập hoãn lại | TK 243 | V.21 |
| 263 | 3. Thiết bị, vật tư, phụ tùng thay thế dài hạn | — (phần mềm để trống) |  |
| 268 | 4. Tài sản dài hạn khác | — (phần mềm để trống) |  |
| 270 | Tổng cộng tài sản | 100+200 |  |
| | **Nguồn vốn** | | |
| 300 | A. Nợ phải trả | 310+330 |  |
| 310 | I. Nợ ngắn hạn | 311+312+313+314+315+316+317+318+319+320+321+322+323+324 |  |
| 311 | 1. Vay và nợ thuê tài chính ngắn hạn | TK 341 | V.15 |
| 312 | 2. Phải trả cho người bán ngắn hạn | TK 331 (L) |  |
| 313 | 3. Người mua trả tiền trước ngắn hạn | TK 131 (L) |  |
| 314 | 4. Thuế và các khoản phải nộp Nhà nước | TK 333 (L) | V.16 |
| 315 | 5. Phải trả người lao động | TK 334 (L) |  |
| 316 | 6. Chi phí phải trả ngắn hạn | TK 335 | V.17 |
| 317 | 7. Phải trả nội bộ ngắn hạn | TK 336 |  |
| 318 | 8. Phải trả theo tiến độ kế hoạch hợp đồng xây dựng | TK 337 (L) |  |
| 319 | 9. Doanh thu chưa thực hiện ngắn hạn | TK 3387 |  |
| 320 | 10. Phải trả ngắn hạn khác | TK 3381, 3382, 3383, 3384, 3385, 3386, 3388, 3389, 344 (L) | V.18 |
| 321 | 11. Dự phòng phải trả ngắn hạn | TK 352 |  |
| 322 | 12. Quỹ khen thưởng, phúc lợi | TK 353 |  |
| 323 | 13. Quỹ bình ổn giá | TK 357 |  |
| 324 | 14. Giao dịch mua bán lại trái phiếu Chính phủ | — (phần mềm để trống) |  |
| 330 | II. Nợ dài hạn | 331+332+333+334+335+336+337+338+339+340+341+342+343 |  |
| 331 | 1. Phải trả người bán dài hạn | — (phần mềm để trống) |  |
| 332 | 2. Người mua trả tiền trước dài hạn | — (phần mềm để trống) |  |
| 333 | 3. Chi phí phải trả dài hạn | — (phần mềm để trống) |  |
| 334 | 4. Phải trả dài hạn nội bộ về vốn kinh doanh | — (phần mềm để trống) |  |
| 335 | 5. Phải trả nội bộ dài hạn | — (phần mềm để trống) |  |
| 336 | 6. Doanh thu chưa thực hiện dài hạn | — (phần mềm để trống) |  |
| 337 | 7. Phải trả dài hạn khác | — (phần mềm để trống) |  |
| 338 | 8. Vay và nợ thuê tài chính dài hạn | — (phần mềm để trống) | V.20 |
| 339 | 9. Trái phiếu chuyển đổi | TK 343 | V.21 |
| 340 | 10. Cổ phiếu ưu đãi | — (phần mềm để trống) |  |
| 341 | 11. Thuế thu nhập hoãn lại phải trả | TK 347 |  |
| 342 | 12. Dự phòng phải trả dài hạn | — (phần mềm để trống) |  |
| 343 | 13. Quỹ phát triển khoa học và công nghệ | TK 356 |  |
| 400 | B. Vốn chủ sở hữu | 410+430 |  |
| 410 | I. Vốn chủ sở hữu | 411+412+413+414+415+416+417+418+419+420+421+422 | V.22 |
| 411 | 1. Vốn góp của chủ sở hữu | TK 4111 |  |
| 412 | 2. Thặng dư vốn cổ phần | TK 4112 |  |
| 413 | 3. Quyền chọn chuyển đổi trái phiếu | TK 4113 |  |
| 414 | 4. Vốn khác của chủ sở hữu | TK 4118 |  |
| 415 | 5. Cổ phiếu quỹ | TK 419 |  |
| 416 | 6. Chênh lệch đánh giá lại tài sản | TK 412 |  |
| 417 | 7. Chênh lệch tỷ giá hối đoái | TK 413 |  |
| 418 | 8. Quỹ đầu tư phát triển | TK 414 |  |
| 419 | 9. Quỹ hỗ trợ sắp xếp doanh nghiệp | TK 417 |  |
| 420 | 10. Quỹ khác thuộc vốn chủ sở hữu | TK 418 |  |
| 421 | 11. Lợi nhuận sau thuế chưa phân phối | TK 421 (P) |  |
| 422 | 11. Nguồn vốn đầu tư XDCB | TK 441 |  |
| 430 | II. Nguồn kinh phí, quỹ khác | 432+433 |  |
| 432 | 1. Nguồn kinh phí | TK 461 | V.23 |
| 433 | 2. Nguồn kinh phí đã hình thành TSCĐ | TK 466 |  |
| 440 | Tổng cộng nguồn vốn | 300+400 |  |

## B02-DN – Báo cáo kết quả hoạt động kinh doanh

Lấy **phát sinh** trong kỳ (không phải số dư), loại trừ bút toán kết chuyển với 911. `PS Có` / `PS Nợ` là bên lấy số; `trừ đối ứng` là các tài khoản đối ứng không tính.

| Mã số | Chỉ tiêu | Cách lấy |
|---|---|---|
| 01 | 1. Doanh thu bán hàng và cung cấp dịch vụ | PS Có TK 511 (trừ đối ứng 911, 521, 3332, 33331) |
| 02 | 2. Các khoản giảm trừ doanh thu | 04+05+06+07 |
| 04 | - Chiết khấu thương mại | PS Nợ TK 5211 (trừ đối ứng 511) |
| 05 | - Giảm giá hàng bán | PS Nợ TK 5212 (trừ đối ứng 511) |
| 06 | - Hàng bán bị trả lại | PS Nợ TK 5213 (trừ đối ứng 511) |
| 07 | - Thuế tiêu thụ ĐB, thuế xuất khẩu phải nộp | PS Có TK 3332, 33331 đối ứng 511 |
| 10 | 3. Doanh thu thuần về bán hàng và cung cấp dịch vụ (10 = 01 - 02) | 01-02 |
| 11 | 4. Giá vốn hàng bán | PS Nợ TK 632 (trừ đối ứng 911) |
| 20 | 5. Lợi nhuận gộp về bán hàng và cung cấp dịch vụ (20 = 10 - 11) | 10-11 |
| 21 | 6. Doanh thu hoạt động tài chính | PS Có TK 515 (trừ đối ứng 911) |
| 22 | 7. Chi phí tài chính | PS Nợ TK 635 (trừ đối ứng 911) |
| 23 | - Trong đó: Chi phí lãi vay | PS Nợ TK 6354 (trừ đối ứng 911) |
| 24 | 8. Chi phí bán hàng | PS Nợ TK 641 (trừ đối ứng 911) |
| 25 | 9. Chi phí quản lý doanh nghiệp | PS Nợ TK 642 (trừ đối ứng 911) |
| 30 | 10. Lợi nhuận thuần từ hoạt động kinh doanh | 20+21-22-24-25 |
| 31 | 11. Thu nhập khác | PS Có TK 711 (trừ đối ứng 911) |
| 32 | 12. Chi phí khác | PS Nợ TK 811 (trừ đối ứng 911) |
| 40 | 13. Lợi nhuận khác (40 = 31 - 32) | 31-32 |
| 50 | 14. Tổng lợi nhuận kế toán trước thuế (50 = 30 + 40) | 30+40 |
| 51 | 15. Chi phí thuế TNDN hiện hành | PS Nợ TK 8211 (trừ đối ứng 911) |
| 52 | 16. Chi phí thuế TNDN hoãn lại | PS Nợ TK 8212 (trừ đối ứng 911) |
| 60 | 17. Lợi nhuận sau thuế thu nhập doanh nghiệp (60 = 50 - 51 - 52) | 50-51-52 |
| 70 | 18. Lãi cơ bản trên cổ phiếu | — (không áp dụng cho công ty TNHH) |
| 71 | 19. Lãi suy giảm trên cổ phiếu | — (không áp dụng cho công ty TNHH) |
