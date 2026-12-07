// Cài / gỡ trợ lý AI: thêm MCP server "ke-toan-tnhh" vào cấu hình Claude Desktop (Cai-Tro-Ly-AI.bat gọi file này).
//   node src/mcp/cai-dat.js [--chi-doc] [--nguoi-dung <ten>] [--go-bo] [--thu-muc <thư mục cấu hình>]
// Claude Desktop bản thường đọc %APPDATA%\Claude\claude_desktop_config.json; bản Microsoft Store cũ đọc bản sao trong
// %LOCALAPPDATA%\Packages\Claude_*\LocalCache\Roaming\Claude, bản Store mới đọc %LOCALAPPDATA%\Claude-Data\claude_*.
// File nào đang có thì cập nhật file đó (sao lưu trước); chỉ đổi mục mcpServers, các thiết lập khác giữ nguyên.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const TEN = 'ke-toan-tnhh';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const serverJs = path.join(root, 'src', 'mcp-server.js');
const dbFile = path.resolve(process.env.TNHH_DB || path.join(root, 'data', 'tnhh.db'));

const args = process.argv.slice(2);
const lay = flag => { const i = args.indexOf(flag); return i >= 0 ? args[i + 1] : undefined; };
const goBo = args.includes('--go-bo');
const chiDoc = args.includes('--chi-doc');
const nguoiDung = lay('--nguoi-dung');
const thuMucRieng = lay('--thu-muc');

const thoat = (msg, code = 1) => { console.log(`\n[LỖI] ${msg}\n`); process.exit(code); };

/** Các thư mục cấu hình Claude Desktop đang có trên máy. */
function thuMucCauHinh() {
  if (thuMucRieng) { fs.mkdirSync(path.resolve(thuMucRieng), { recursive: true }); return [path.resolve(thuMucRieng)]; }
  const ds = [];
  if (process.env.APPDATA) ds.push(path.join(process.env.APPDATA, 'Claude'));
  const local = process.env.LOCALAPPDATA || '';
  const con = (dir, re, ...tail) => {
    try { for (const n of fs.readdirSync(dir)) if (re.test(n)) ds.push(path.join(dir, n, ...tail)); } catch { /* không có */ }
  };
  // bản Store cũ: bản sao ảo hoá trong gói; bản Store mới: dữ liệu chuyển sang %LOCALAPPDATA%\Claude-Data\claude_<mã gói>
  con(path.join(local, 'Packages'), /^Claude_/i, 'LocalCache', 'Roaming', 'Claude');
  con(path.join(local, 'Claude-Data'), /^claude_/i);
  const seen = new Set();
  return ds.filter(d => {
    if (!fs.existsSync(d)) return false;
    const real = fs.realpathSync(d).toLowerCase();
    if (seen.has(real)) return false;
    seen.add(real);
    return true;
  });
}

/** Chạy thử MCP server: bắt tay và đếm số công cụ. */
function chayThu() {
  return new Promise((resolve, reject) => {
    const env = { ...process.env, TNHH_DB: dbFile, ...(nguoiDung ? { TNHH_MCP_USER: nguoiDung } : {}), ...(chiDoc ? { TNHH_MCP_CHI_DOC: '1' } : {}) };
    const child = spawn(process.execPath, [serverJs], { env, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = ''; let err = '';
    const timer = setTimeout(() => { child.kill(); reject(new Error(`không trả lời sau 30 giây. ${err}`)); }, 30000);
    child.stderr.on('data', d => { err += d; });
    child.stdout.on('data', d => {
      out += d;
      const lines = out.split('\n').filter(Boolean);
      if (lines.length >= 2) {
        clearTimeout(timer);
        child.stdin.end();
        try {
          const [init, list] = lines.map(l => JSON.parse(l));
          resolve({ ten: init.result.serverInfo.title, soCongCu: list.result.tools.length });
        } catch (e) { reject(e); }
      }
    });
    child.on('exit', code => {
      if (code && out.split('\n').filter(Boolean).length < 2) { clearTimeout(timer); reject(new Error(err.trim().split('\n').pop() || `thoát mã ${code}`)); }
    });
    child.on('error', e => { clearTimeout(timer); reject(e); });
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'cai-dat', version: '1' } } })}\n`);
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' })}\n`);
  });
}

const dau = () => new Date().toISOString().replace(/[-:]/g, '').replace('T', '-').slice(0, 15);

function capNhat(dir) {
  const f = path.join(dir, 'claude_desktop_config.json');
  let cfg = {};
  if (fs.existsSync(f)) {
    const raw = fs.readFileSync(f, 'utf8').replace(/^﻿/, '');
    if (raw.trim()) {
      try { cfg = JSON.parse(raw); } catch (e) { throw new Error(`file cấu hình hỏng, không sửa: ${f} (${e.message})`); }
    }
    // never overwrite an earlier backup (two runs in the same second would otherwise lose the original)
    const base = `${f}.truoc-${TEN}-${dau()}`;
    for (let n = 0; ; n++) {
      try { fs.copyFileSync(f, `${base}${n ? `-${n}` : ''}.bak`, fs.constants.COPYFILE_EXCL); break; } catch (e) { if (e.code !== 'EEXIST') throw e; }
    }
  }
  if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) throw new Error(`file cấu hình không đúng dạng: ${f}`);
  cfg.mcpServers = cfg.mcpServers && typeof cfg.mcpServers === 'object' ? cfg.mcpServers : {};
  if (goBo) {
    if (!cfg.mcpServers[TEN]) return { f, thayDoi: false };
    delete cfg.mcpServers[TEN];
  } else {
    const env = { TNHH_DB: dbFile };
    if (nguoiDung) env.TNHH_MCP_USER = nguoiDung;
    if (chiDoc) env.TNHH_MCP_CHI_DOC = '1';
    cfg.mcpServers[TEN] = { command: process.execPath, args: [serverJs], env };   // các MCP khác giữ nguyên
  }
  const tmp = `${f}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(cfg, null, 2)}\n`);
  fs.renameSync(tmp, f);
  return { f, thayDoi: true };
}

const dirs = thuMucCauHinh();
if (!dirs.length) {
  thoat('Chưa thấy Claude Desktop trên máy này. Cài Claude Desktop (https://claude.ai/download), mở và đăng nhập một lần, tắt đi rồi chạy lại file này.', 2);
}

if (!goBo) {
  console.log('Đang chạy thử kết nối với số liệu kế toán...');
  try {
    const r = await chayThu();
    console.log(`  OK: ${r.ten}, ${r.soCongCu} công cụ${chiDoc ? ' (chỉ đọc)' : ''}.`);
  } catch (e) {
    thoat(`Không chạy được trợ lý: ${e.message}`);
  }
}

let loi = 0;
for (const d of dirs) {
  try {
    const { f, thayDoi } = capNhat(d);
    console.log(`  ${goBo ? (thayDoi ? 'Đã gỡ khỏi' : 'Không có trong') : 'Đã thêm vào'}: ${f}`);
  } catch (e) {
    loi++;
    console.log(`  [LỖI] ${e.message}`);
  }
}
if (loi === dirs.length) process.exit(1);

console.log(goBo
  ? '\nĐã gỡ trợ lý AI. Tắt hẳn Claude Desktop rồi mở lại để áp dụng.'
  : [
    '',
    'ĐÃ CÀI XONG TRỢ LÝ AI KẾ TOÁN.',
    `  Số liệu: ${dbFile}`,
    `  Quyền:   ${chiDoc ? 'chỉ xem số liệu' : 'xem số liệu + thêm / sửa / xoá chứng từ, danh mục (luôn cho xem trước, chỉ làm khi bạn đồng ý)'}`,
    '',
    'Bước tiếp theo:',
    '  1. Tắt hẳn Claude Desktop: bấm chuột phải biểu tượng Claude ở khay hệ thống (góc phải thanh tác vụ) > Quit.',
    '  2. Mở lại Claude Desktop, mở cuộc trò chuyện mới và hỏi, ví dụ:',
    '       "Tổng hợp công nợ phải trả nhà cung cấp năm nay"',
    '       "Lập phiếu chi 1.100.000 đ mua văn phòng phẩm, thuế 10%"',
  ].join('\n'));
