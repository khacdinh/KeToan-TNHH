// MCP server (stdio) cho trợ lý AI (Claude Desktop, Claude Code…): `npm run mcp` hoặc `node src/mcp-server.js`.
// stdout chỉ dành cho JSON-RPC; mọi thông báo khác ghi ra stderr.
// Biến môi trường: TNHH_DB (đường dẫn CSDL, mặc định data/tnhh.db), TNHH_MCP_USER (tên đăng nhập AI dùng,
// mặc định quản trị viên đầu tiên), TNHH_MCP_CHI_DOC=1 (chỉ đọc: tắt công cụ lập chứng từ).
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { fileURLToPath } from 'node:url';
import { openDb } from './db.js';
import { taoCongCu } from './mcp/tools.js';
import { taoBoXuLy } from './mcp/rpc.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const version = JSON.parse(fs.readFileSync(path.join(here, '..', 'package.json'), 'utf8')).version;
const log = (...a) => process.stderr.write(`[ke-toan-tnhh mcp] ${a.join(' ')}\n`);

const db = openDb(process.env.TNHH_DB || undefined);
const chiDoc = ['1', 'true', 'yes'].includes(String(process.env.TNHH_MCP_CHI_DOC || '').toLowerCase());
const bo = taoCongCu(db, { nguoiDung: process.env.TNHH_MCP_USER || undefined, chiDoc });
const xuLy = taoBoXuLy(bo, { version, ghiLoi: err => log(err.stack || err.message) });
log(`sẵn sàng — người dùng ${bo.user.name}${chiDoc ? ', chỉ đọc' : ''}`);

const gui = obj => process.stdout.write(`${JSON.stringify(obj)}\n`);
const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
const dangChay = new Set();
rl.on('line', line => {
  if (!line.trim()) return;
  let msg;
  try { msg = JSON.parse(line); } catch { gui({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }); return; }
  const p = (async () => {
    const list = Array.isArray(msg) ? msg : [msg];
    const out = (await Promise.all(list.map(xuLy))).filter(Boolean);
    if (out.length) gui(Array.isArray(msg) ? out : out[0]);
  })().catch(err => log(err.stack || err.message));
  dangChay.add(p);
  p.finally(() => dangChay.delete(p));
});

let dongRoi = false;
const dong = async () => {
  if (dongRoi) return;
  dongRoi = true;
  await Promise.allSettled([...dangChay]);
  try { await bo.dong(); db.close(); } catch (err) { log(err.message); }
  process.exit(0);
};
rl.on('close', dong);
process.on('SIGINT', dong);
process.on('SIGTERM', dong);
