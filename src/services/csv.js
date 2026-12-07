const cell = v => {
  if (v == null) return '';
  let s = typeof v === 'number' ? String(v) : String(v);
  // spreadsheet formula injection: neutralise text that would be evaluated on open
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function toCsv(rows, columns) {
  const head = columns.map(c => cell(c.label)).join(',');
  const body = rows.map(r => columns.map(c => cell(r[c.key])).join(','));
  return '﻿' + [head, ...body].join('\r\n') + '\r\n';
}

export const REPORT_COLUMNS = {
  'trial-balance': [
    { key: 'tk', label: 'Tài khoản' }, { key: 'ten_tk', label: 'Tên tài khoản' },
    { key: 'dau_no', label: 'Dư đầu Nợ' }, { key: 'dau_co', label: 'Dư đầu Có' },
    { key: 'ps_no', label: 'Phát sinh Nợ' }, { key: 'ps_co', label: 'Phát sinh Có' },
    { key: 'cuoi_no', label: 'Dư cuối Nợ' }, { key: 'cuoi_co', label: 'Dư cuối Có' },
  ],
  ledger: [
    { key: 'ngay_ct', label: 'Ngày' }, { key: 'ma_ct', label: 'Loại CT' }, { key: 'so_ct', label: 'Số CT' },
    { key: 'dien_giai', label: 'Diễn giải' }, { key: 'ma_dt', label: 'Đối tượng' }, { key: 'tk_du', label: 'TK đối ứng' },
    { key: 'ps_no', label: 'Phát sinh Nợ' }, { key: 'ps_co', label: 'Phát sinh Có' },
    { key: 'du_no', label: 'Dư Nợ' }, { key: 'du_co', label: 'Dư Có' },
  ],
  'debt-summary': [
    { key: 'ma_dt', label: 'Mã đối tượng' }, { key: 'ten_dt', label: 'Tên đối tượng' },
    { key: 'dau_no', label: 'Dư đầu Nợ' }, { key: 'dau_co', label: 'Dư đầu Có' },
    { key: 'ps_no', label: 'Phát sinh Nợ' }, { key: 'ps_co', label: 'Phát sinh Có' },
    { key: 'cuoi_no', label: 'Dư cuối Nợ' }, { key: 'cuoi_co', label: 'Dư cuối Có' },
  ],
  'balance-sheet': [
    { key: 'chi_tieu', label: 'Chỉ tiêu' }, { key: 'ma_so', label: 'Mã số' }, { key: 'thuyet_minh', label: 'Thuyết minh' },
    { key: 'cuoi_ky', label: 'Số cuối kỳ' }, { key: 'dau_nam', label: 'Số đầu năm' },
  ],
  'vat-list': [
    { key: 'stt', label: 'STT' }, { key: 'ky_hieu', label: 'Ký hiệu HĐ' }, { key: 'so_hd', label: 'Số HĐ' }, { key: 'ngay_hd', label: 'Ngày lập' },
    { key: 'ben_kia', label: 'Tên người bán/mua' }, { key: 'mst', label: 'Mã số thuế' }, { key: 'mat_hang', label: 'Mặt hàng' },
    { key: 'gia_tri', label: 'Giá trị chưa thuế' }, { key: 'thue_suat', label: 'Thuế suất (%)' }, { key: 'tien_thue', label: 'Thuế GTGT' }, { key: 'status', label: 'Trạng thái' },
  ],
  'phan-tich': [{ key: 'ma', label: 'Mã' }, { key: 'ten', label: 'Tên' }, { key: 'no', label: 'Phát sinh Nợ' }, { key: 'co', label: 'Phát sinh Có' }, { key: 'chenh_lech', label: 'Có - Nợ' }],
  'tuoi-no': [{ key: 'ma_dt', label: 'Mã đối tượng' }, { key: 'ten_dt', label: 'Tên đối tượng' }, { key: 'chua_den_han', label: 'Chưa đến hạn' }, { key: 'd1_30', label: '1-30 ngày' }, { key: 'd31_60', label: '31-60 ngày' }, { key: 'd61_90', label: '61-90 ngày' }, { key: 'd91', label: 'Trên 90 ngày' }, { key: 'tra_truoc', label: 'Trả trước' }, { key: 'tong', label: 'Tổng nợ' }],
  'ke-hoach': [{ key: 'tk', label: 'Tài khoản' }, { key: 'ten_tk', label: 'Tên tài khoản' }, { key: 'loai', label: 'Loại' }, { key: 'ke_hoach', label: 'Kế hoạch' }, { key: 'thuc_te', label: 'Thực tế' }, { key: 'chenh_lech', label: 'Chênh lệch' }, { key: 'ty_le', label: 'Tỷ lệ (%)' }],
  'tncn-thang': [{ key: 'ma_nv', label: 'Mã NV' }, { key: 'ten_nv', label: 'Họ tên' }, { key: 'ma_so_thue', label: 'MST' }, { key: 'thu_nhap', label: 'Thu nhập' }, { key: 'bao_hiem', label: 'Bảo hiểm' }, { key: 'giam_tru', label: 'Giảm trừ' }, { key: 'tinh_thue', label: 'Thu nhập tính thuế' }, { key: 'thue', label: 'Thuế khấu trừ' }],
  'tncn-quyet-toan': [{ key: 'ma_nv', label: 'Mã NV' }, { key: 'ten_nv', label: 'Họ tên' }, { key: 'ma_so_thue', label: 'MST' }, { key: 'so_thang', label: 'Số tháng' }, { key: 'thu_nhap', label: 'Thu nhập' }, { key: 'tinh_thue', label: 'Thu nhập tính thuế' }, { key: 'thue_phai_nop', label: 'Thuế phải nộp' }, { key: 'thue_da_khau_tru', label: 'Đã khấu trừ' }, { key: 'con_phai_nop', label: 'Còn phải nộp' }],
  'general-journal': [
    { key: 'ngay_ct', label: 'Ngày ghi sổ' }, { key: 'ma_ct', label: 'Loại CT' }, { key: 'so_ct', label: 'Số CT' }, { key: 'dien_giai', label: 'Diễn giải' },
    { key: 'tk_no', label: 'TK Nợ' }, { key: 'tk_co', label: 'TK Có' }, { key: 'tien', label: 'Số tiền' },
  ],
  'cash-flow': [{ key: 'chi_tieu', label: 'Chỉ tiêu' }, { key: 'ma_so', label: 'Mã số' }, { key: 'gia_tri', label: 'Giá trị' }],
  'cit-provisional': [
    { key: 'quy', label: 'Quý' }, { key: 'loi_nhuan_ke_toan', label: 'Lợi nhuận kế toán lũy kế' }, { key: 'thu_nhap_chiu_thue', label: 'Thu nhập chịu thuế' },
    { key: 'thue_suat', label: 'Thuế suất (%)' }, { key: 'thue_phai_nop_luy_ke', label: 'Thuế phải nộp lũy kế' }, { key: 'thue_da_nop_luy_ke', label: 'Thuế đã nộp lũy kế' }, { key: 'thue_con_phai_nop', label: 'Còn phải nộp' },
  ],
  'bang-khau-hao': [
    { key: 'ma_ts', label: 'Mã TS' }, { key: 'ten_ts', label: 'Tên tài sản' }, { key: 'nguyen_gia', label: 'Nguyên giá' }, { key: 'hm_dau', label: 'Hao mòn đầu kỳ' },
    { key: 'khau_hao', label: 'Khấu hao kỳ' }, { key: 'hm_cuoi', label: 'Hao mòn cuối kỳ' }, { key: 'con_lai', label: 'Giá trị còn lại' },
  ],
  'bang-phan-bo': [
    { key: 'ma_cc', label: 'Mã CC' }, { key: 'ten_cc', label: 'Tên công cụ' }, { key: 'gia_tri', label: 'Giá trị' }, { key: 'da_pb_dau', label: 'Đã PB đầu kỳ' },
    { key: 'phan_bo', label: 'Phân bổ kỳ' }, { key: 'da_pb_cuoi', label: 'Đã PB cuối kỳ' }, { key: 'con_lai', label: 'Còn lại' },
  ],
  'bang-luong': [
    { key: 'ma_nv', label: 'Mã NV' }, { key: 'ten_nv', label: 'Họ tên' }, { key: 'tong_thu_nhap', label: 'Tổng thu nhập' }, { key: 'bhxh', label: 'BHXH' }, { key: 'bhyt', label: 'BHYT' },
    { key: 'bhtn', label: 'BHTN' }, { key: 'thue_tncn', label: 'Thuế TNCN' }, { key: 'khau_tru_khac', label: 'Khấu trừ khác' }, { key: 'thuc_linh', label: 'Thực lĩnh' },
  ],
  'stock-summary': [
    { key: 'ma_vt', label: 'Mã vật tư' }, { key: 'ten_vt', label: 'Tên vật tư' }, { key: 'dvt', label: 'ĐVT' },
    { key: 'dau_sl', label: 'Tồn đầu SL' }, { key: 'dau_tien', label: 'Tồn đầu giá trị' }, { key: 'nhap_sl', label: 'Nhập SL' }, { key: 'nhap_tien', label: 'Nhập giá trị' },
    { key: 'xuat_sl', label: 'Xuất SL' }, { key: 'xuat_tien', label: 'Xuất giá trị' }, { key: 'cuoi_sl', label: 'Tồn cuối SL' }, { key: 'cuoi_tien', label: 'Tồn cuối giá trị' },
  ],
  'stock-card': [
    { key: 'ngay_ct', label: 'Ngày' }, { key: 'ma_ct', label: 'Loại CT' }, { key: 'so_ct', label: 'Số CT' }, { key: 'ma_kho', label: 'Kho' },
    { key: 'nhap_sl', label: 'Nhập SL' }, { key: 'nhap_tien', label: 'Nhập giá trị' }, { key: 'xuat_sl', label: 'Xuất SL' }, { key: 'xuat_tien', label: 'Xuất giá trị' },
    { key: 'ton_sl', label: 'Tồn SL' }, { key: 'ton_tien', label: 'Tồn giá trị' },
  ],
  'income-statement': [
    { key: 'chi_tieu', label: 'Chỉ tiêu' }, { key: 'ma_so', label: 'Mã số' }, { key: 'thuyet_minh', label: 'Thuyết minh' },
    { key: 'ky_nay', label: 'Kỳ này' }, { key: 'ky_truoc', label: 'Kỳ trước' },
  ],
};
