// Default catalogs for a fresh company: TT200/2014/TT-BTC chart of accounts, taxes, currencies,
// voucher types and transaction types. Vietnamese + English names.

// code|Vietnamese|English  (parent is derived: longest existing prefix; level-1 = 3 digits)
const ACCOUNTS = `
111|Tiền mặt|Cash on hand
1111|Tiền Việt Nam|Vietnamese dong
1112|Ngoại tệ|Foreign currencies
1113|Vàng tiền tệ|Monetary gold
112|Tiền gửi Ngân hàng|Cash at bank
1121|Tiền Việt Nam|Vietnamese dong
1122|Ngoại tệ|Foreign currencies
1123|Vàng tiền tệ|Monetary gold
113|Tiền đang chuyển|Cash in transit
121|Chứng khoán kinh doanh|Trading securities
1211|Cổ phiếu|Shares
1212|Trái phiếu|Bonds
1218|Chứng khoán và công cụ tài chính khác|Other securities and financial instruments
128|Đầu tư nắm giữ đến ngày đáo hạn|Held-to-maturity investments
1281|Tiền gửi có kỳ hạn|Term deposits
1282|Trái phiếu|Bonds
1283|Cho vay|Loans
1288|Các khoản đầu tư khác nắm giữ đến ngày đáo hạn|Other held-to-maturity investments
131|Phải thu của khách hàng|Trade receivables
133|Thuế GTGT được khấu trừ|VAT deductible
1331|Thuế GTGT được khấu trừ của hàng hóa, dịch vụ|VAT deductible - goods and services
1332|Thuế GTGT được khấu trừ của TSCĐ|VAT deductible - fixed assets
136|Phải thu nội bộ|Internal receivables
1361|Vốn kinh doanh ở các đơn vị trực thuộc|Working capital at dependent units
1362|Phải thu nội bộ về chênh lệch tỷ giá|Internal receivable - exchange rate difference
1363|Phải thu nội bộ về chi phí đi vay đủ điều kiện được vốn hóa|Internal receivable - capitalised borrowing costs
1368|Phải thu nội bộ khác|Other internal receivables
138|Phải thu khác|Other receivables
1381|Tài sản thiếu chờ xử lý|Assets shortage pending resolution
1385|Phải thu về cổ phần hóa|Receivables from equitisation
1388|Phải thu khác|Other receivables
141|Tạm ứng|Advances
151|Hàng mua đang đi đường|Goods in transit
152|Nguyên liệu, vật liệu|Raw materials
153|Công cụ, dụng cụ|Tools and supplies
154|Chi phí sản xuất, kinh doanh dở dang|Work in progress
155|Thành phẩm|Finished goods
156|Hàng hóa|Merchandise
1561|Giá mua hàng hóa|Purchase price of goods
1562|Chi phí thu mua hàng hóa|Purchasing expenses
1567|Hàng hóa bất động sản|Real estate goods
157|Hàng gửi đi bán|Goods on consignment
158|Hàng hóa kho bảo thuế|Bonded warehouse goods
171|Giao dịch mua bán lại trái phiếu Chính phủ|Government bond repurchase transactions
211|Tài sản cố định hữu hình|Tangible fixed assets
2111|Nhà cửa, vật kiến trúc|Buildings and structures
2112|Máy móc, thiết bị|Machinery and equipment
2113|Phương tiện vận tải, truyền dẫn|Vehicles and transmission
2114|Thiết bị, dụng cụ quản lý|Management equipment
2115|Cây lâu năm, súc vật làm việc|Perennial plants and working animals
2118|TSCĐ khác|Other tangible fixed assets
212|Tài sản cố định thuê tài chính|Finance-leased fixed assets
213|Tài sản cố định vô hình|Intangible fixed assets
2131|Quyền sử dụng đất|Land use rights
2132|Quyền phát hành|Publishing rights
2133|Bản quyền, bằng sáng chế|Copyrights and patents
2134|Nhãn hiệu, tên thương mại|Trademarks and trade names
2135|Chương trình phần mềm|Software
2136|Giấy phép và giấy phép nhượng quyền|Licences and franchise licences
2138|TSCĐ vô hình khác|Other intangible fixed assets
214|Hao mòn tài sản cố định|Accumulated depreciation
2141|Hao mòn TSCĐ hữu hình|Depreciation of tangible fixed assets
2142|Hao mòn TSCĐ thuê tài chính|Depreciation of finance-leased assets
2143|Hao mòn TSCĐ vô hình|Amortisation of intangible assets
2147|Hao mòn bất động sản đầu tư|Depreciation of investment property
217|Bất động sản đầu tư|Investment property
221|Đầu tư vào công ty con|Investments in subsidiaries
222|Đầu tư vào công ty liên doanh, liên kết|Investments in joint ventures and associates
228|Đầu tư khác|Other investments
2281|Đầu tư góp vốn vào đơn vị khác|Capital contributions to other entities
2288|Đầu tư khác|Other investments
229|Dự phòng tổn thất tài sản|Provisions for asset losses
2291|Dự phòng giảm giá chứng khoán kinh doanh|Provision for trading securities
2292|Dự phòng tổn thất đầu tư vào đơn vị khác|Provision for investment losses
2293|Dự phòng phải thu khó đòi|Provision for doubtful debts
2294|Dự phòng giảm giá hàng tồn kho|Provision for inventory devaluation
241|Xây dựng cơ bản dở dang|Construction in progress
2411|Mua sắm TSCĐ|Fixed asset purchases
2412|Xây dựng cơ bản|Capital construction
2413|Sửa chữa lớn TSCĐ|Major repairs of fixed assets
242|Chi phí trả trước|Prepaid expenses
243|Tài sản thuế thu nhập hoãn lại|Deferred tax assets
244|Cầm cố, thế chấp, ký quỹ, ký cược|Collaterals, mortgages and deposits
331|Phải trả cho người bán|Trade payables
333|Thuế và các khoản phải nộp Nhà nước|Taxes and payables to the State
3331|Thuế giá trị gia tăng phải nộp|VAT payable
33311|Thuế GTGT đầu ra|Output VAT
33312|Thuế GTGT hàng nhập khẩu|VAT on imports
3332|Thuế tiêu thụ đặc biệt|Special consumption tax
3333|Thuế xuất, nhập khẩu|Import and export duties
3334|Thuế thu nhập doanh nghiệp|Corporate income tax
3335|Thuế thu nhập cá nhân|Personal income tax
3336|Thuế tài nguyên|Natural resource tax
3337|Thuế nhà đất, tiền thuê đất|Land and housing tax, land rent
3338|Thuế bảo vệ môi trường và các loại thuế khác|Environmental protection tax and other taxes
33381|Thuế bảo vệ môi trường|Environmental protection tax
33382|Các loại thuế khác|Other taxes
3339|Phí, lệ phí và các khoản phải nộp khác|Fees, charges and other payables
334|Phải trả người lao động|Payables to employees
3341|Phải trả công nhân viên|Payables to employees
3348|Phải trả người lao động khác|Payables to other employees
335|Chi phí phải trả|Accrued expenses
336|Phải trả nội bộ|Internal payables
3361|Phải trả nội bộ về vốn kinh doanh|Internal payables - business capital
3362|Phải trả nội bộ về chênh lệch tỷ giá|Internal payables - exchange rate difference
3363|Phải trả nội bộ về chi phí đi vay đủ điều kiện được vốn hóa|Internal payables - capitalised borrowing costs
3368|Phải trả nội bộ khác|Other internal payables
337|Thanh toán theo tiến độ kế hoạch hợp đồng xây dựng|Construction contract progress billing
338|Phải trả, phải nộp khác|Other payables
3381|Tài sản thừa chờ giải quyết|Surplus assets pending resolution
3382|Kinh phí công đoàn|Trade union fees
3383|Bảo hiểm xã hội|Social insurance
3384|Bảo hiểm y tế|Health insurance
3385|Phải trả về cổ phần hóa|Payables on equitization
3386|Nhận ký quỹ, ký cược|Deposits received
3387|Doanh thu chưa thực hiện|Unearned revenue
3388|Phải trả, phải nộp khác|Other payables
3389|Bảo hiểm thất nghiệp|Unemployment insurance
341|Vay và nợ thuê tài chính|Borrowings and finance lease liabilities
3411|Các khoản đi vay|Borrowings
3412|Nợ thuê tài chính|Finance lease liabilities
343|Trái phiếu phát hành|Bonds issued
344|Nhận ký quỹ, ký cược|Deposits received
347|Thuế thu nhập hoãn lại phải trả|Deferred tax liabilities
352|Dự phòng phải trả|Provisions for payables
353|Quỹ khen thưởng, phúc lợi|Bonus and welfare funds
356|Quỹ phát triển khoa học và công nghệ|Science and technology development fund
357|Quỹ bình ổn giá|Price stabilisation fund
411|Vốn đầu tư của chủ sở hữu|Owner's contributed capital
4111|Vốn góp của chủ sở hữu|Contributed capital
4112|Thặng dư vốn cổ phần|Share premium
4113|Quyền chọn chuyển đổi trái phiếu|Convertible bond option
4118|Vốn khác|Other capital
412|Chênh lệch đánh giá lại tài sản|Asset revaluation differences
413|Chênh lệch tỷ giá hối đoái|Foreign exchange differences
414|Quỹ đầu tư phát triển|Investment and development fund
417|Quỹ hỗ trợ sắp xếp doanh nghiệp|Enterprise restructuring support fund
418|Các quỹ khác thuộc vốn chủ sở hữu|Other equity funds
419|Cổ phiếu quỹ|Treasury shares
421|Lợi nhuận sau thuế chưa phân phối|Undistributed profit after tax
4211|Lợi nhuận sau thuế chưa phân phối năm trước|Undistributed profit - prior years
4212|Lợi nhuận sau thuế chưa phân phối năm nay|Undistributed profit - current year
441|Nguồn vốn đầu tư xây dựng cơ bản|Capital construction investment funds
461|Nguồn kinh phí sự nghiệp|Administrative funding
466|Nguồn kinh phí đã hình thành TSCĐ|Funding converted to fixed assets
511|Doanh thu bán hàng và cung cấp dịch vụ|Revenue from sales and services
5111|Doanh thu bán hàng hóa|Revenue from goods
5112|Doanh thu bán các thành phẩm|Revenue from finished goods
5113|Doanh thu cung cấp dịch vụ|Revenue from services
5114|Doanh thu trợ cấp, trợ giá|Subsidy revenue
5117|Doanh thu kinh doanh bất động sản đầu tư|Investment property revenue
5118|Doanh thu khác|Other revenue
515|Doanh thu hoạt động tài chính|Financial income
521|Các khoản giảm trừ doanh thu|Revenue deductions
5211|Chiết khấu thương mại|Trade discounts
5212|Hàng bán bị trả lại|Sales returns
5213|Giảm giá hàng bán|Sales allowances
611|Mua hàng|Purchases
621|Chi phí nguyên liệu, vật liệu trực tiếp|Direct material costs
622|Chi phí nhân công trực tiếp|Direct labour costs
623|Chi phí sử dụng máy thi công|Construction machinery costs
627|Chi phí sản xuất chung|Production overheads
631|Giá thành sản xuất|Production cost
632|Giá vốn hàng bán|Cost of goods sold
635|Chi phí tài chính|Financial expenses
6354|Chi phí lãi vay|Interest expenses
641|Chi phí bán hàng|Selling expenses
6411|Chi phí nhân viên|Staff costs
6412|Chi phí vật liệu, bao bì|Materials and packaging
6413|Chi phí dụng cụ, đồ dùng|Tools and supplies
6414|Chi phí khấu hao TSCĐ|Depreciation
6415|Chi phí bảo hành|Warranty costs
6417|Chi phí dịch vụ mua ngoài|Outsourced services
6418|Chi phí bằng tiền khác|Other cash expenses
642|Chi phí quản lý doanh nghiệp|General and administrative expenses
6421|Chi phí nhân viên quản lý|Management staff costs
6422|Chi phí vật liệu quản lý|Management materials
6423|Chi phí đồ dùng văn phòng|Office supplies
6424|Chi phí khấu hao TSCĐ|Depreciation
6425|Thuế, phí và lệ phí|Taxes, fees and charges
6426|Chi phí dự phòng|Provision expenses
6427|Chi phí dịch vụ mua ngoài|Outsourced services
6428|Chi phí bằng tiền khác|Other cash expenses
711|Thu nhập khác|Other income
811|Chi phí khác|Other expenses
821|Chi phí thuế thu nhập doanh nghiệp|Corporate income tax expense
8211|Chi phí thuế TNDN hiện hành|Current income tax expense
8212|Chi phí thuế TNDN hoãn lại|Deferred income tax expense
911|Xác định kết quả kinh doanh|Income summary
`.trim().split('\n').map(l => l.split('|'));

const FOREIGN = new Set(['111', '112', '113', '131', '138', '331', '341', '121', '128']);
// only accounts that are really tracked per counterparty (tax, insurance and fund sub-accounts of 333/338 are not)
const BY_OBJECT = new Set(['131', '136', '138', '141', '244', '331', '334', '336', '3388', '344', '341']);

export function chartOfAccounts() {
  const codes = new Set(ACCOUNTS.map(a => a[0]));
  return ACCOUNTS.map(([tk, ten, eng]) => {
    let me = '';
    for (let n = tk.length - 1; n >= 3; n--) if (codes.has(tk.slice(0, n))) { me = tk.slice(0, n); break; }
    const root = tk.slice(0, 3);
    const first = tk[0];
    return {
      tk, ten_tk: ten, ten_tk_eng: eng, tk_me: me,
      tk_nt: FOREIGN.has(root) ? 'C' : 'K',
      tk_dt: BY_OBJECT.has(tk) || (tk.length === 3 && BY_OBJECT.has(root)) ? 'C' : 'K',
      tk_gt: first === '6' && root !== '635' && root !== '641' && root !== '642' ? 'C' : 'K',
      tk_km: ['6', '8'].includes(first) || root === '711' ? 'C' : 'K',
      tk_bp: ['6', '8'].includes(first) ? 'C' : 'K',
      tk_sc: tk.length === 3 ? 'C' : 'K',
    };
  });
}

export const TAXES = [
  // ma_thue, ten, loai_thue (1 input / 2 output), khau_tru, gia_co_thue, thue_suat, tk_thue, nhom (chiu | khong_chiu | khong_tinh)
  ['I00', 'Thuế GTGT đầu vào 0%', 1, 1, 0, 0, '1331', 'chiu'],
  ['I05', 'Thuế GTGT đầu vào 5%', 1, 1, 0, 5, '1331', 'chiu'],
  ['I08', 'Thuế GTGT đầu vào 8%', 1, 1, 0, 8, '1331', 'chiu'],
  ['I10', 'Thuế GTGT đầu vào 10%', 1, 1, 0, 10, '1331', 'chiu'],
  ['IKT', 'Thuế GTGT đầu vào không được khấu trừ', 1, 0, 0, 10, '', 'chiu'],
  ['O00', 'Thuế GTGT đầu ra 0%', 2, 1, 0, 0, '33311', 'chiu'],
  ['O05', 'Thuế GTGT đầu ra 5%', 2, 1, 0, 5, '33311', 'chiu'],
  ['O08', 'Thuế GTGT đầu ra 8%', 2, 1, 0, 8, '33311', 'chiu'],
  ['O10', 'Thuế GTGT đầu ra 10%', 2, 1, 0, 10, '33311', 'chiu'],
  ['OKC', 'Hàng hóa, dịch vụ không chịu thuế GTGT (đầu ra)', 2, 1, 0, 0, '33311', 'khong_chiu'],
  ['OKT', 'Hàng hóa, dịch vụ không tính thuế GTGT (đầu ra)', 2, 1, 0, 0, '33311', 'khong_tinh'],
  ['IKC', 'Hàng hóa, dịch vụ không chịu thuế GTGT (đầu vào)', 1, 1, 0, 0, '1331', 'khong_chiu'],
  ['IKN', 'Hàng hóa, dịch vụ không tính thuế GTGT (đầu vào)', 1, 1, 0, 0, '1331', 'khong_tinh'],
];

export const CURRENCIES = [
  ['VND', 'Đồng Việt Nam', 1],
  ['USD', 'Đô la Mỹ', 25000],
  ['EUR', 'Euro', 27000],
];

// Voucher types from help topic 6.1. chieu: T = header account debited, C = header account credited, K = free
// kind: cash (money vouchers) | journal (free double entry) | goods (inventory / purchase / sales)
export const VOUCHER_TYPES = [
  ['PT', 'Phiếu thu tiền mặt', 'Cash receipt', '1111', 'T', 1, 'cash'],
  ['PC', 'Phiếu chi tiền mặt', 'Cash payment', '1111', 'C', 1, 'cash'],
  ['BC', 'Báo có tiền gửi ngân hàng', 'Bank credit advice', '1121', 'T', 1, 'cash'],
  ['BN', 'Báo nợ tiền gửi ngân hàng', 'Bank debit advice', '1121', 'C', 1, 'cash'],
  ['PK', 'Phiếu kế toán tổng hợp', 'General journal voucher', '', 'K', 1, 'journal'],
  ['BT', 'Phiếu bù trừ công nợ', 'Debt clearing', '', 'K', 1, 'journal'],
  ['TD', 'Chứng từ tự động', 'Automatic voucher', '', 'K', 1, 'journal'],
  ['NM', 'Phiếu nhập mua', 'Purchase receipt', '331', 'C', 1, 'goods'],
  ['CP', 'Chi phí mua hàng', 'Purchasing expenses', '331', 'C', 1, 'goods'],
  ['PN', 'Phiếu nhập kho', 'Goods receipt', '', 'K', 1, 'goods'],
  ['TP', 'Phiếu nhập thành phẩm', 'Finished goods receipt', '', 'K', 1, 'goods'],
  ['PX', 'Phiếu xuất kho', 'Goods issue', '', 'K', 1, 'goods'],
  ['HD', 'Hóa đơn bán hàng', 'Sales invoice', '131', 'T', 1, 'goods'],
  ['TL', 'Hàng bán trả lại', 'Sales return', '131', 'C', 1, 'goods'],
];

export const TRANSACTION_TYPES = [
  ['PT01', 'Thu tiền khách hàng', 'K', 1, 'C', '131'],
  ['PT02', 'Thu tạm ứng / hoàn ứng', 'K', 1, 'C', '141'],
  ['PT03', 'Thu khác', 'K', 1, 'C', '711'],
  ['PC01', 'Chi trả nhà cung cấp', 'K', 2, 'C', '331'],
  ['PC02', 'Chi tạm ứng', 'K', 2, 'C', '141'],
  ['PC03', 'Chi phí bằng tiền', 'K', 2, 'C', '642'],
  ['PK01', 'Bút toán tổng hợp', 'K', 3, 'C', ''],
  ['PK02', 'Kết chuyển cuối kỳ', 'K', 3, 'C', '911'],
  ['NM01', 'Mua hàng trong nước', 'V', 2, 'C', '331'],
  ['NM02', 'Mua hàng nhập khẩu', 'V', 2, 'C', '331'],
  ['NM03', 'Mua hàng không có hóa đơn', 'V', 2, 'C', '331'],
  ['CP01', 'Chi phí mua hàng (vận chuyển, bốc xếp)', 'V', 2, 'C', '331'],
  ['PN01', 'Nhập kho kiểm kê thừa', 'V', 1, 'C', '711'],
  ['PN02', 'Nhập kho hàng gia công, nhận ký gửi', 'V', 1, 'C', ''],
  ['TP01', 'Nhập kho thành phẩm', 'V', 1, 'C', '154'],
  ['PX01', 'Xuất kho dùng cho sản xuất', 'V', 2, 'C', '621'],
  ['PX02', 'Xuất kho dùng cho bán hàng, quản lý', 'V', 2, 'C', '642'],
  ['PX03', 'Xuất kho kiểm kê thiếu, hao hụt', 'V', 2, 'C', '1381'],
  ['HD01', 'Bán hàng trong nước', 'V', 1, 'C', '131'],
  ['HD02', 'Bán hàng xuất khẩu (thuế suất 0%)', 'V', 1, 'C', '131'],
  ['HD03', 'Bán hàng thu tiền ngay', 'V', 1, 'C', '131'],
  ['TL01', 'Hàng bán bị trả lại', 'V', 2, 'C', '131'],
  ['TD01', 'Khấu hao, phân bổ chi phí', 'K', 3, 'C', ''],
  ['TD02', 'Hạch toán lương và các khoản trích theo lương', 'K', 3, 'C', '334'],
];

// Loại hóa đơn / ký hiệu mẫu số theo Nghị định 123/2020/NĐ-CP và Thông tư 78/2021/TT-BTC
export const INVOICE_TYPES = [
  ['1', 'Hóa đơn giá trị gia tăng', '1'],
  ['2', 'Hóa đơn bán hàng', '2'],
  ['3', 'Hóa đơn bán tài sản công', '3'],
  ['4', 'Hóa đơn bán hàng dự trữ quốc gia', '4'],
  ['5', 'Tem, vé, thẻ (hóa đơn điện tử)', '5'],
  ['6', 'Phiếu xuất kho kiêm vận chuyển nội bộ, phiếu xuất kho hàng gửi bán đại lý', '6'],
  ['TN', 'Chứng từ khấu trừ thuế TNCN', ''],
  ['BK', 'Bảng kê thu mua hàng hóa, dịch vụ mua vào không có hóa đơn', ''],
  ['KHD', 'Không có hóa đơn', ''],
];

export const PARAMS = [
  ['M_Ma_DvCs', 'A01', 'Mã đơn vị cơ sở'],
  ['M_Ma_TTe0', 'VND', 'Tiền tệ hạch toán'],
  ['M_Ngay_Bd_Nam', '01-01', 'Ngày bắt đầu năm tài chính (MM-DD)'],
  ['M_Lam_Tron_Tien', '0', 'Làm tròn đơn giá x số lượng và thành tiền thực tế'],
  ['M_Lam_Tron_Ck', '0', 'Làm tròn tiền chiết khấu'],
  ['M_Lam_Tron_Thue', '1', 'Làm tròn tiền thuế'],
  ['M_Phan_Loai', '0', 'Số trường phân loại'],
  ['M_English', '0', 'Ngôn ngữ giao diện (0 Việt, 1 Anh)'],
  ['M_Khoa_So_Den', '', 'Khóa số liệu đến ngày (YYYY-MM-DD, để trống nếu không khóa)'],
  ['M_Khau_Hao_Theo_Ngay', '1', 'Khấu hao tháng đầu và tháng giảm tài sản theo số ngày thực tế (1 = theo ngày, 0 = tròn tháng)'],
  ['M_Chan_Xuat_Am', '0', 'Chặn lưu chứng từ làm tồn kho âm (1 = chặn, 0 = chỉ cảnh báo)'],
  ['M_Thue_Suat_TNDN', '20', 'Thuế suất thuế TNDN (%)'],
  ['M_Dieu_Chinh_TNDN', '0', 'Điều chỉnh tăng/giảm thu nhập chịu thuế TNDN lũy kế'],
];

// Payroll defaults (editable under Hệ thống > Tham số). Check them against the regulations in force before running payroll.
export const PAYROLL_PARAMS = [
  ['M_Ngay_Chuan', '26', 'Số ngày công chuẩn / tháng'],
  ['M_He_So_OT', '1.5', 'Hệ số tiền làm thêm giờ'],
  ['M_BHXH_NV', '8', 'BHXH người lao động (%)'], ['M_BHYT_NV', '1.5', 'BHYT người lao động (%)'], ['M_BHTN_NV', '1', 'BHTN người lao động (%)'],
  ['M_BHXH_DN', '17.5', 'BHXH doanh nghiệp (%)'], ['M_BHYT_DN', '3', 'BHYT doanh nghiệp (%)'], ['M_BHTN_DN', '1', 'BHTN doanh nghiệp (%)'], ['M_KPCD_DN', '2', 'Kinh phí công đoàn (%)'],
  ['M_Tran_BH', '46800000', 'Mức lương tối đa đóng BHXH, BHYT'], ['M_Tran_BHTN', '99200000', 'Mức lương tối đa đóng BHTN'],
  ['M_Giam_Tru_Ban_Than', '11000000', 'Giảm trừ gia cảnh bản thân / tháng'], ['M_Giam_Tru_Phu_Thuoc', '4400000', 'Giảm trừ mỗi người phụ thuộc / tháng'],
  ['M_Hieu_Luc_Luong', "[{\"tu\":\"2024-07\",\"tran_bh\":46800000,\"tran_bhtn\":99200000,\"giam_tru_ban_than\":11000000,\"giam_tru_phu_thuoc\":4400000,\"bieu_thue\":[[5000000,0.05],[10000000,0.1],[18000000,0.15],[32000000,0.2],[52000000,0.25],[80000000,0.3],[null,0.35]]},{\"tu\":\"2026-01\",\"tran_bh\":46800000,\"tran_bhtn\":106200000,\"giam_tru_ban_than\":15500000,\"giam_tru_phu_thuoc\":6200000,\"bieu_thue\":[[10000000,0.05],[30000000,0.1],[60000000,0.2],[100000000,0.3],[null,0.35]]},{\"tu\":\"2026-07\",\"tran_bh\":50600000,\"tran_bhtn\":106200000,\"giam_tru_ban_than\":15500000,\"giam_tru_phu_thuoc\":6200000,\"bieu_thue\":[[10000000,0.05],[30000000,0.1],[60000000,0.2],[100000000,0.3],[null,0.35]]}]", 'Tham số lương, bảo hiểm, TNCN theo kỳ hiệu lực (JSON; kỳ YYYY-MM trở đi). Từ kỳ đầu tiên trong danh sách, các tham số lẻ bên dưới không còn được dùng'],
  ['M_Bieu_Thue_TNCN', '[[5000000,0.05],[10000000,0.1],[18000000,0.15],[32000000,0.2],[52000000,0.25],[80000000,0.3],[null,0.35]]', 'Biểu thuế TNCN lũy tiến [[giới hạn trên, thuế suất], ...]'],
];
