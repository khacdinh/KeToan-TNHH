// XML for the annual returns in the HTKK layout (HSoThueDTu / HSoKhaiThue / TTinChung / CTieuTKhaiChinh / PLuc).
//
// !! NOT VERIFIED against HTKK. The element names below are a reconstruction: the Tổng cục Thuế schema is not public in this repository
// and no real HTKK export was available. The names live in the tables at the top of this file so they can be corrected in one place;
// run `node tools/htkk-xml-compare.mjs <file exported by HTKK> <file from this program>` to list every difference.
// From 01/7/2026 the form system changed (Thông tư 89/2026/TT-BTC), so form versions and element names may differ.

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const tag = (name, value = '') => `<${name}>${esc(value)}</${name}>`;
const dmy = iso => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

export const FORMS = {
  tndn: {
    maTKhai: '03', tenTKhai: 'TỜ KHAI QUYẾT TOÁN THUẾ THU NHẬP DOANH NGHIỆP (Mẫu số 03/TNDN)',
    moTaBMau: '(Ban hành kèm theo Thông tư số 80/2021/TT-BTC ngày 29 tháng 9 năm 2021 của Bộ trưởng Bộ Tài chính)',
    pbanTKhaiXML: '',                       // unknown: set the version exported by your HTKK
    // main-form indicators: tag name = indicator code
    chiTieu: ['A1', 'B1', 'B2', 'B3', 'B4', 'B5', 'B6', 'B7', 'B8', 'B9', 'B10', 'B11', 'B12', 'B13', 'B14', 'B15', 'C1', 'C2', 'C3', 'C3a', 'C3b', 'C4', 'C5', 'C6', 'C7', 'C8', 'C8a',
      'C9', 'C10', 'C11', 'C12', 'C13', 'C14', 'C15', 'C16', 'C17', 'E', 'E1', 'E5', 'G', 'G1', 'G2', 'H1', 'I', 'I1'],
    phuLuc031A: { element: 'PL03_1A_TNDN', prefix: 'ct', width: 2 },
    phuLuc032: { element: 'PL03_2_TNDN', row: 'ChuyenLo' },
  },
  tncn: {
    maTKhai: '05', tenTKhai: 'TỜ KHAI QUYẾT TOÁN THUẾ THU NHẬP CÁ NHÂN (Mẫu số 05/QTT-TNCN)',
    moTaBMau: '(Ban hành kèm theo Thông tư số 80/2021/TT-BTC ngày 29 tháng 9 năm 2021 của Bộ trưởng Bộ Tài chính)',
    pbanTKhaiXML: '',
    chiTieu: { prefix: 'ct' },
    phuLuc051: { element: 'PL05_1_BK_QTT_TNCN', row: 'NLD' },
  },
};

function header(kind, d, company, extra) {
  const f = FORMS[kind];
  const per = `${d.nam}`;
  const filer = !!d.so_lan;
  return `<TTinChung>
<TTinDVu>${tag('maDVu', 'HTKK')}${tag('tenDVu', 'HTKK')}${tag('pbanDVu', '')}${tag('ttinNhaCCapDVu', 'Tong cuc Thue')}</TTinDVu>
<TTinTKhaiThue>
<TKhaiThue>${tag('maTKhai', f.maTKhai)}${tag('tenTKhai', f.tenTKhai)}${tag('moTaBMau', f.moTaBMau)}${tag('pbanTKhaiXML', f.pbanTKhaiXML)}${tag('loaiTKhai', filer ? 'B' : 'C')}${tag('soLan', d.so_lan || 0)}
<KyKKhaiThue>${tag('kieuKy', 'Y')}${tag('kyKKhai', per)}${tag('kyKKhaiTuNgay', `01/01/${per}`)}${tag('kyKKhaiDenNgay', `31/12/${per}`)}${tag('kyKKhaiTuThang', `01/${per}`)}${tag('kyKKhaiDenThang', `12/${per}`)}</KyKKhaiThue>
${tag('maCQTNoiNop', extra.maCqt || company.ma_cqt || '')}${tag('tenCQTNoiNop', extra.tenCqt || company.ten_cqt || '')}${tag('ngayLapTKhai', new Date().toISOString().slice(0, 10))}${tag('nguoiKy', extra.nguoiKy || company.nguoi_dai_dien || '')}${tag('ngayKy', '')}${tag('nganhNgheKD', company.nganh_nghe || '')}
</TKhaiThue>
<NNT>${tag('mst', company.ma_thue || '')}${tag('tenNNT', company.ten_dvcs || '')}${tag('dchiNNT', company.dia_chi || '')}${tag('maHuyenNNT', '')}${tag('tenHuyenNNT', company.quan_vat || '')}${tag('maTinhNNT', '')}${tag('tenTinhNNT', company.tp_vat || '')}${tag('dthoaiNNT', company.tel || '')}${tag('faxNNT', company.fax || '')}${tag('emailNNT', company.email || '')}</NNT>
<DLyThue>${tag('tenDLyThue', company.dai_ly_thue || '')}${tag('mstDLyThue', company.mst_dai_ly || '')}</DLyThue>
</TTinTKhaiThue>
</TTinChung>`;
}

const wrap = (inner) => `<?xml version="1.0" encoding="UTF-8"?>
<!-- Tạo bởi tnhh-clone. CHƯA kiểm chứng với HTKK: tên phần tử dựa trên cấu trúc dự kiến, hãy so với file HTKK xuất ra trước khi dùng. -->
<HSoThueDTu xmlns="http://kekhaithue.gdt.gov.vn/TKhaiThue">
<HSoKhaiThue id="ID_1">
${inner}
</HSoKhaiThue>
</HSoThueDTu>
`;

export function toHtkkXmlTndn(d, company = {}, extra = {}) {
  const f = FORMS.tndn;
  const ct = d.chi_tieu;
  const main = f.chiTieu.map(k => tag(k, ct[k] ?? 0)).join('\n');
  const pl1 = d.phu_luc_03_1a.map(r => tag(`${f.phuLuc031A.prefix}${String(r.so).padStart(f.phuLuc031A.width, '0')}`, r.gia_tri)).join('\n');
  const pl2 = d.bang_03_2.map(r => `<${f.phuLuc032.row}>${tag('namPhatSinhLo', r.nam_lo)}${tag('soLo', r.so_lo)}${tag('daChuyenCacNamTruoc', r.da_chuyen_truoc)}${tag('chuyenKyNay', r.chuyen_ky_nay)}${tag('conDuocChuyen', r.con_lai)}</${f.phuLuc032.row}>`).join('\n');
  return wrap(`${header('tndn', d, company, extra)}
<CTieuTKhaiChinh>
${main}
</CTieuTKhaiChinh>
<PLuc>
<${f.phuLuc031A.element}>
${pl1}
</${f.phuLuc031A.element}>
<${f.phuLuc032.element}>
${pl2}
</${f.phuLuc032.element}>
</PLuc>`);
}

export function toHtkkXmlTncn(d, company = {}, extra = {}) {
  const f = FORMS.tncn;
  const main = d.chi_tieu.map(r => tag(`${f.chiTieu.prefix}${r.so}`, r.gia_tri)).join('\n');
  const rows = d.bang_ke_05_1.map(r => `<${f.phuLuc051.row}>${tag('ct06', r.stt)}${tag('ct07', r.ho_ten)}${tag('ct08', r.mst)}${tag('ct09', r.cmnd)}${tag('ct10', r.uy_quyen ? 1 : 0)}${tag('ct12', r.c12)}${tag('ct13', r.c13)}${tag('ct14', r.c14)}${tag('ct15', r.c15)}${tag('ct16', r.c16)}${tag('ct17', r.c17)}${tag('ct18', r.c18)}${tag('ct19', r.c19)}${tag('ct20', r.c20)}${tag('ct21', r.c21)}${tag('ct22', r.c22)}${tag('ct23', r.c23)}${tag('ct24', r.c24)}${tag('ct25', r.c25)}${tag('ct26', r.c26)}${tag('ct27', r.c27 ? 1 : 0)}</${f.phuLuc051.row}>`).join('\n');
  return wrap(`${header('tncn', d, company, extra)}
<CTieuTKhaiChinh>
${main}
</CTieuTKhaiChinh>
<PLuc>
<${f.phuLuc051.element}>
${rows}
</${f.phuLuc051.element}>
</PLuc>`);
}

export { dmy };
