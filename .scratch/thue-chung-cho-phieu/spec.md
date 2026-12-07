Status: implemented (not committed: the folder is not a git repository)
Type: spec

# Thuế GTGT chung cho cả phiếu hàng hóa, và dòng tổng ở danh sách phiếu

## Problem Statement

Kế toán nhập phiếu nhập mua (và hóa đơn bán hàng, hàng bán trả lại) theo hóa đơn của nhà cung cấp, thường nhiều dòng hàng. Hiện nay thuế GTGT được chọn và tính **riêng từng dòng**: mỗi dòng có ô chọn thuế suất, mỗi dòng làm tròn tiền thuế của riêng nó. Khi hóa đơn có nhiều dòng số lẻ, tổng các tiền thuế đã làm tròn từng dòng **lệch** so với số thuế in trên hóa đơn (hóa đơn tính thuế một lần trên tổng tiền hàng). Kế toán phải đi sửa tay từng dòng cho khớp, rất mất công và dễ sai.

Ngoài ra, khi mở một phiếu thì thấy được tổng cộng (tiền hàng, thuế, tổng thanh toán), nhưng **ở màn hình danh sách phiếu thì không có tổng cộng của từng phiếu, cũng không có dòng tổng** cho cả danh sách. Muốn biết tổng thanh toán của một phiếu hay của cả kỳ phải mở từng phiếu hoặc tự cộng tiền hàng với thuế.

## Solution

1. Trên phiếu hàng hóa (phiếu nhập mua, hóa đơn bán hàng, hàng bán trả lại), **bỏ ô thuế ở từng dòng**. Thay bằng **một ô thuế chung cho cả phiếu**, đặt cùng chỗ với khung "Hóa đơn GTGT" (nơi đã nhập một lần số hóa đơn, ký hiệu, người bán). Chọn một mã thuế, phần mềm tính thuế **một lần** trên tổng tiền hàng của cả phiếu, làm tròn một lần. Kế toán có thể gõ lại số thuế đúng như in trên hóa đơn nếu muốn (khi đó tổng phiếu bằng đúng hóa đơn).
2. Phiếu có hai thuế suất khác nhau thì **tách thành hai phiếu**, mỗi phiếu một thuế suất.
3. Ở **danh sách phiếu**, thêm cột **Tổng cộng** (tiền hàng cộng thuế) cho từng phiếu và thêm **dòng tổng** ở cuối bảng, ví dụ "Tổng cộng: tiền hàng, thuế, tổng thanh toán" cho toàn bộ phiếu khớp bộ lọc hiện tại.

## User Stories

1. Là kế toán nhập mua hàng, tôi muốn chọn thuế GTGT một lần cho cả phiếu nhập mua, để không phải chọn lại từng dòng.
2. Là kế toán, tôi muốn thuế được tính một lần trên tổng tiền hàng của phiếu, để tổng thuế không lệch vài đồng do làm tròn từng dòng.
3. Là kế toán, tôi muốn gõ số thuế đúng như trên hóa đơn vào ô thuế của phiếu, để tổng phiếu bằng đúng tổng trên hóa đơn của nhà cung cấp.
4. Là kế toán, tôi muốn thấy số thuế tự tính ngay cạnh ô nhập tay, để biết hóa đơn có lệch so với phần mềm hay không.
5. Là kế toán, tôi muốn có cảnh báo khi số thuế tôi gõ lệch nhiều so với số tự tính, để phát hiện nhập sai thuế suất hoặc sai tiền.
6. Là kế toán, tôi muốn ô thuế chung nằm cạnh khung "Hóa đơn GTGT", để mọi thông tin của hóa đơn nằm một chỗ.
7. Là kế toán, tôi muốn phiếu không có thuế (mã thuế để trống) vẫn lập được như cũ, để nhập hàng không có hóa đơn GTGT.
8. Là kế toán, tôi muốn khi đổi mã thuế của phiếu thì tiền thuế tự tính lại cho cả phiếu, để không phải sửa gì thêm.
9. Là kế toán, tôi muốn khi thêm hoặc xóa dòng hàng thì thuế và tổng phiếu tự cập nhật, để luôn thấy số đúng.
10. Là kế toán, tôi muốn khi nhập tiền theo kiểu "có thuế" (gõ tổng thanh toán rồi tách), phần mềm tách tiền hàng và thuế đúng theo thuế suất chung của phiếu, để tổng khớp hóa đơn.
11. Là kế toán, tôi muốn hóa đơn có hai thuế suất được hướng dẫn tách thành hai phiếu, để biết cách xử lý thay vì bị lỗi khó hiểu.
12. Là kế toán, tôi muốn mở lại phiếu đã lưu từ trước (thuế ghi theo từng dòng) vẫn xem và sửa được bình thường, để không mất dữ liệu cũ.
13. Là kế toán, tôi muốn phiếu cũ có các dòng cùng thuế suất hiện thành một thuế chung, để quen với cách mới ngay.
14. Là kế toán, tôi muốn phiếu cũ có nhiều thuế suất khác nhau được báo rõ là cần tách phiếu hoặc giữ nguyên, để không bị đổi số âm thầm.
15. Là kế toán, tôi muốn bảng kê mua vào, bảng kê bán ra và tờ khai GTGT vẫn ra đúng số thuế theo từng dòng hóa đơn, để kê khai không bị ảnh hưởng.
16. Là kế toán, tôi muốn tổng thuế trong định khoản bằng đúng thuế chung của phiếu, để sổ cái khớp với hóa đơn.
17. Là kế toán, tôi muốn thuế không được khấu trừ vẫn hạch toán đúng (vào chi phí hoặc giá trị hàng) khi dùng thuế chung, để không đổi cách hạch toán hiện tại.
18. Là kế toán, tôi muốn phiếu ngoại tệ vẫn tính thuế đúng theo tỷ giá, để không bị sai với hóa đơn ngoại tệ.
19. Là kế toán, tôi muốn xem tổng cộng (tiền hàng cộng thuế) của từng phiếu ngay ở danh sách, để không phải mở phiếu.
20. Là kế toán, tôi muốn danh sách phiếu có dòng tổng ở cuối với tổng tiền hàng, tổng thuế và tổng thanh toán, để đối chiếu nhanh cả kỳ với sổ sách.
21. Là kế toán, tôi muốn dòng tổng tính trên **tất cả** phiếu khớp bộ lọc chứ không chỉ phần đang hiện trên màn hình, để số tổng luôn đầy đủ.
22. Là kế toán, tôi muốn biết dòng tổng đang tính cho bao nhiêu phiếu khi danh sách chỉ hiện một phần (đang hiện 300/320), để không hiểu nhầm.
23. Là kế toán, tôi muốn dòng tổng đổi theo bộ lọc (kỳ, đối tượng, tài khoản, công trình, có thuế…), để tổng đúng phần tôi đang xem.
24. Là kế toán, tôi muốn dòng tổng hiện cả khi danh sách tất cả các loại phiếu lẫn khi xem riêng một loại, để dùng được ở mọi nơi.
25. Là kế toán, tôi muốn cột Tổng cộng căn phải, dùng cùng cách hiển thị số tiền với các cột khác, để dễ đọc và so sánh.
26. Là người dùng bàn phím, tôi muốn ô chọn thuế chung có nhãn rõ và dùng được bằng phím, để không phải dùng chuột.
27. Là người dùng trình đọc màn hình, tôi muốn nghe được "Thuế GTGT của phiếu" và số thuế tự tính, để biết thuế đang áp dụng thế nào.
28. Là kế toán, tôi muốn bản in phiếu vẫn ra đúng tiền hàng, thuế và tổng cộng, để chứng từ in không đổi.

## Implementation Decisions

- **Phạm vi:** phiếu nhập mua, hóa đơn bán hàng, hàng bán trả lại (ba loại phiếu hàng hóa). Phiếu chi, phiếu thu, báo nợ, báo có, phiếu kế toán tổng hợp và các loại phiếu hạch toán theo tài khoản giữ nguyên thuế theo từng dòng. Chi phí mua hàng (CP) giữ nguyên vì không phải phiếu hàng hóa theo cột vật tư.
- **Thuế chung của phiếu:** phiếu hàng hóa có một mã thuế duy nhất và một số tiền thuế duy nhất. Giao diện chỉ còn một ô chọn thuế (đặt trong khung "Hóa đơn GTGT") và một ô tiền thuế (tự tính, cho phép gõ đè theo hóa đơn, xóa trống thì quay lại tự tính).
- **Tính thuế một lần:** thuế = tổng tiền hàng của cả phiếu nhân thuế suất, làm tròn **một lần** (đồng cho VND, hai chữ số thập phân trước khi quy đổi cho ngoại tệ). Không còn làm tròn từng dòng.
- **Giữ nguyên mô hình dữ liệu theo dòng:** bảng kê mua vào, bảng kê bán ra, tờ khai GTGT, phụ lục giảm thuế, đối chiếu sổ cái vẫn đọc thuế theo từng dòng chứng từ. Vì vậy máy chủ **phân bổ số thuế chung của phiếu xuống các dòng** sao cho tổng thuế các dòng **bằng đúng** thuế chung (dòng cuối nhận phần lẻ chênh lệch). Không đổi cấu trúc cơ sở dữ liệu.
- **Hợp đồng API lập và sửa phiếu hàng hóa:** nhận mã thuế ở cấp phiếu và tùy chọn số tiền thuế ở cấp phiếu. Nếu client vẫn gửi mã thuế theo từng dòng thì máy chủ bỏ qua và dùng thuế cấp phiếu. Việc tính tiền thuế hoàn toàn do máy chủ (giữ nguyên nguyên tắc "không tin số tiền từ client").
- **Quy tắc đầu vào / đầu ra giữ nguyên:** phiếu nhập mua chỉ nhận mã thuế đầu vào; hóa đơn bán hàng chỉ nhận mã thuế đầu ra; hàng bán trả lại đảo thuế đầu ra như hiện tại. Thuế không được khấu trừ vẫn tính vào chi phí hoặc giá trị hàng như cũ.
- **Hạch toán thuế:** tài khoản thuế và tài khoản đối ứng của tiền thuế vẫn do máy chủ suy ra theo mã thuế và loại phiếu như hiện tại; thuế chung chỉ đổi cách tính số tiền.
- **Một thuế suất mỗi phiếu:** nếu tiền thuế nhập vào không phù hợp với một mã thuế duy nhất (ví dụ client gửi nhiều mã thuế khác nhau cho các dòng), máy chủ từ chối với thông báo rõ: phiếu chỉ có một thuế suất, hãy tách hóa đơn nhiều thuế suất thành nhiều phiếu.
- **Phiếu cũ đã lưu:** khi mở phiếu có các dòng cùng một mã thuế, giao diện hiện thành thuế chung của phiếu, số thuế là tổng thuế các dòng đang lưu (không tính lại làm đổi số đã ghi sổ). Phiếu cũ có nhiều mã thuế khác nhau được mở ở chế độ giữ nguyên thuế theo dòng (chỉ xem), kèm thông báo "phiếu này có nhiều thuế suất, bấm Sao chép để tách" — cụ thể cách trình bày để người triển khai chọn, miễn là không làm đổi âm thầm số thuế đã ghi sổ.
- **Kiểu nhập "có thuế" (gõ tổng thanh toán):** dùng thuế suất chung của phiếu để tách tiền hàng và thuế, không còn theo từng dòng.
- **Danh sách phiếu:** mỗi dòng danh sách có thêm cột **Tổng cộng** = tiền hàng + thuế GTGT của phiếu. Phản hồi của API danh sách có thêm **tổng thanh toán của toàn bộ phiếu khớp bộ lọc** (cạnh tổng tiền hàng và tổng thuế đã có), tính trên toàn bộ kết quả lọc, không chỉ trang hiện tại.
- **Dòng tổng ở cuối danh sách:** hiện tổng tiền hàng, tổng thuế, tổng thanh toán và số phiếu; khi danh sách chỉ hiện một phần (đang hiện N/M) thì dòng tổng ghi rõ là tính cho cả M phiếu. Dòng tổng cố định hoặc luôn nhìn thấy khi bảng dài; không bị cắt khi in.
- **Giao diện phiếu:** các tổng ở cuối phiếu (Tiền hàng, Thuế GTGT, Tổng cộng, bằng chữ) giữ nguyên và phải khớp với dòng tổng của danh sách cho cùng phiếu.
- **Cảnh báo lệch thuế:** giữ cảnh báo hiện có khi số thuế nhập tay lệch nhiều so với số tự tính, nay áp dụng ở cấp phiếu.

## Testing Decisions

- Điểm kiểm thử duy nhất (đã thống nhất với người dùng): **API lập/sửa phiếu và API danh sách phiếu**, chạy ứng dụng với cơ sở dữ liệu trong bộ nhớ và gọi bằng giả lập HTTP. Không kiểm thử tự động giao diện; phần giao diện được kiểm tra bằng tay.
- Một kiểm thử tốt chỉ kiểm tra **hành vi bên ngoài**: gửi một phiếu rồi đọc lại phiếu, sổ cái và danh sách; không kiểm tra hàm nội bộ hay cách phân bổ lẻ cụ thể.
- Các tình huống cần có:
  - Phiếu nhập mua nhiều dòng số lẻ: tổng thuế bằng đúng thuế tính một lần trên tổng tiền hàng; tổng thuế các dòng lưu trong cơ sở dữ liệu bằng thuế chung.
  - Số thuế gõ đè theo hóa đơn: tổng phiếu bằng đúng hóa đơn; xóa số gõ đè thì quay lại tự tính.
  - Phiếu không thuế vẫn lập được.
  - Từ chối khi mã thuế sai loại (mã đầu ra trên phiếu nhập mua) và khi gửi nhiều mã thuế khác nhau trong một phiếu.
  - Hóa đơn bán hàng và hàng bán trả lại: thuế đầu ra, đảo bút toán thuế cho hàng trả lại.
  - Thuế không được khấu trừ tính vào chi phí hoặc giá trị hàng như cũ.
  - Phiếu ngoại tệ.
  - Phiếu cũ (thuế theo dòng) mở lại và lưu lại không làm đổi số thuế đã ghi sổ.
  - Bảng kê mua vào và tờ khai GTGT cho cùng phiếu vẫn ra đúng số.
  - Danh sách phiếu: có tổng thanh toán từng phiếu; tổng toàn bộ khớp bộ lọc; tổng vẫn đúng khi giới hạn số dòng nhỏ hơn số phiếu khớp.
- Prior art: chưa có kiểm thử nào trong thư mục kho mã hiện tại (thư mục test không tồn tại). Tập lệnh tái hiện lỗi dùng giả lập HTTP với cơ sở dữ liệu trong bộ nhớ đã được dùng trong phiên làm việc trước và là mẫu cho các kiểm thử này; khung chạy kiểm thử khai báo trong dự án gồm trình chạy kiểm thử có sẵn của Node và vitest.

## Out of Scope

- Phiếu chi, phiếu thu, báo nợ, báo có, phiếu kế toán tổng hợp, phiếu bù trừ, chi phí mua hàng: giữ thuế theo từng dòng.
- Một phiếu nhiều thuế suất: không hỗ trợ; tách thành nhiều phiếu.
- Thay đổi bảng kê, tờ khai GTGT, mẫu in.
- Thay đổi cấu trúc cơ sở dữ liệu hoặc di chuyển dữ liệu phiếu cũ.
- Kiểm thử giao diện tự động.
- Phân trang hoặc cuộn vô hạn cho danh sách phiếu (đã có nút "Xem thêm").

## Further Notes

- Yêu cầu gốc của người dùng: "Thuế không cần chọn từng dòng, mặc định là chọn cho tất cả, để một chỗ thuế chung của phiếu thôi, vì nếu nhiều dòng số lẻ lẻ thì dễ lệch tổng", "mở phiếu ra có tổng nhưng màn hình tổng quan chưa có, thêm dòng tổng cho dễ xem".
- Yêu cầu "update thêm tổng tiền ở phiếu nhập mua" được hiểu là: màn hình danh sách phiếu thiếu tổng; phiếu mở ra đã có Tiền hàng, Thuế GTGT, Tổng cộng. Nếu người dùng còn muốn thêm một dòng tổng ngay dưới các cột của bảng hàng hóa (tổng số lượng, thành tiền, tiền thuế), đây là việc nhỏ có thể làm kèm.
- Giao diện hiện đã có khung "Hóa đơn GTGT" nhập một lần cho cả phiếu (số hóa đơn, ký hiệu, người bán, mã số thuế); ô thuế chung là phần mở rộng tự nhiên của khung này.
- Cần chọn cách trình bày cho phiếu cũ có nhiều thuế suất (xem phần Implementation Decisions); mục tiêu là không đổi số đã ghi sổ.
