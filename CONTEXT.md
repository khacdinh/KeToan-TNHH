# Kế toán TNHH

Phần mềm kế toán cho doanh nghiệp TNHH theo Thông tư 200: chứng từ, sổ sách, báo cáo và tờ khai thuế.

## Language

**Danh mục** (catalog):
Một danh sách hồ sơ gốc dùng chung khi lập chứng từ: đối tượng, vật tư, tài khoản, kho, khoản mục phí, hợp đồng, sản phẩm/công trình, bộ phận, nhóm vật tư, nhóm đối tượng.
_Avoid_: dữ liệu gốc, master data

**Mã danh mục** (catalog code):
Mã ngắn, duy nhất của một hồ sơ trong danh mục (mã đối tượng, mã vật tư, số tài khoản, mã kho…), là thứ người dùng gõ khi nhập liệu.
_Avoid_: "mã" trơn khi có thể nhầm với **mã chứng từ** (loại phiếu: PT, PC, NM…) hoặc **số chứng từ**

**Tạo nhanh mã** (quick create):
Tạo một hồ sơ danh mục ngay tại ô đang nhập, khi mã vừa gõ chưa tồn tại, không phải rời trang đang làm.
_Avoid_: thêm mới danh mục (là việc làm ở chính trang danh mục)

**Đối tượng** (counterparty):
Người hoặc đơn vị mà công ty có giao dịch hoặc công nợ: khách hàng, nhà cung cấp, chủ đầu tư, cá nhân tạm ứng.
_Avoid_: khách hàng (chỉ là một loại đối tượng)

**Tài khoản mẹ** / **Tài khoản chi tiết** (parent / leaf account):
Tài khoản có tài khoản con là tài khoản mẹ, chỉ để cộng gộp; chỉ tài khoản chi tiết (không có con) mới được hạch toán.
_Avoid_: tài khoản tổng hợp khi nói về việc hạch toán

## Relationships

- Một **Chứng từ** dẫn chiếu nhiều **Mã danh mục** (đối tượng ở đầu phiếu, vật tư / tài khoản / khoản mục / công trình ở từng dòng)
- Một **Tài khoản chi tiết** thuộc đúng một **Tài khoản mẹ** (hoặc là tài khoản cấp 1)
- **Tạo nhanh mã** tài khoản chỉ dành cho quản trị viên; các danh mục khác ai đăng nhập cũng tạo được

## Example dialogue

> **Kế toán:** "Tôi gõ 64281 vào ô Tk nợ mà chưa có tài khoản đó."
> **Phần mềm:** "Chưa có mã 64281 · Thêm mới — đề xuất **tài khoản mẹ** 6428; 6428 đã có phát sinh nên số dư cũ vẫn nằm ở 6428."

## Flagged ambiguities

- "mã" được dùng cho cả **mã danh mục** lẫn **mã chứng từ** (loại phiếu): khi nói về việc tạo mới, luôn là **mã danh mục**.
