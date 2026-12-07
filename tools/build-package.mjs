// Builds the zip handed to end users: dist/KeToan-TNHH-<date>.zip
//   npm run package
// Only what the program needs to run goes in: src/, public/, the launcher, the guide, a trimmed package.json
// and the production part of package-lock.json. Libraries are NOT shipped (Chay-Ke-Toan.bat installs them
// on the first run), and neither is data/: that folder holds this machine's company books.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const TOP = 'KeToan-TNHH';
const SKIP_DIRS = new Set(['public/fonts']); // the system font is used; the old Inter/Archivo files are not referenced
const SKIP_FILE = /(^|\/)(Thumbs\.db|\.DS_Store)$|\.(bak|orig|log|tmp)$|~$/i;

const files = []; // { name, data, mtime }

function addFile(rel, data, mtime) {
  if (/\.(bat|cmd|txt)$/i.test(rel)) data = Buffer.from(data.toString('utf8').replace(/\r?\n/g, '\r\n')); // Notepad and cmd
  files.push({ name: `${TOP}/${rel}`, data, mtime });
}

function addDir(rel) {
  if (SKIP_DIRS.has(rel)) return;
  for (const e of fs.readdirSync(path.join(root, rel), { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const r = `${rel}/${e.name}`;
    if (e.isDirectory()) addDir(r);
    else if (e.isFile() && !SKIP_FILE.test(r)) {
      const p = path.join(root, r);
      addFile(r, fs.readFileSync(p), fs.statSync(p).mtime);
    }
  }
}

const now = new Date();
for (const f of ['Chay-Ke-Toan.bat', 'Cai-Tro-Ly-AI.bat', 'HUONG-DAN.txt']) {
  const p = path.join(root, f);
  addFile(f, fs.readFileSync(p), fs.statSync(p).mtime);
}
addDir('src');
addDir('public');

// package.json: what npm needs to install and start the program, nothing for development
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const shipPkg = {
  name: pkg.name, version: pkg.version, private: true, type: pkg.type,
  engines: { node: '>=22.13' },
  scripts: { start: pkg.scripts.start, mcp: pkg.scripts.mcp },
  dependencies: pkg.dependencies,
};
addFile('package.json', Buffer.from(JSON.stringify(shipPkg, null, 2) + '\n'), now);

// package-lock.json without the development-only packages, so the first run installs the tested versions
const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
const pkgs = {};
for (const [k, v] of Object.entries(lock.packages)) {
  if (k === '') {
    const { devDependencies, ...rest } = v;
    pkgs[k] = { ...rest, name: shipPkg.name, version: shipPkg.version, engines: shipPkg.engines };
  } else if (!v.dev) pkgs[k] = v;
}
addFile('package-lock.json', Buffer.from(JSON.stringify({ ...lock, name: shipPkg.name, version: shipPkg.version, packages: pkgs }, null, 2) + '\n'), now);

// ---- a plain zip writer (deflate, UTF-8 names), so packaging needs no extra library
const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = zlib.crc32 ?? (buf => {
  let c = 0xFFFFFFFF;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
});
const dosTime = d => (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
const dosDate = d => ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();

const parts = [];
const central = [];
let offset = 0;
for (const f of files) {
  const name = Buffer.from(f.name, 'utf8');
  const deflated = zlib.deflateRawSync(f.data, { level: 9 });
  const stored = deflated.length >= f.data.length;
  const body = stored ? f.data : deflated;
  const crc = crc32(f.data) >>> 0;
  const head = Buffer.alloc(30);
  head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(0x0800, 6);
  head.writeUInt16LE(stored ? 0 : 8, 8); head.writeUInt16LE(dosTime(f.mtime), 10); head.writeUInt16LE(dosDate(f.mtime), 12);
  head.writeUInt32LE(crc, 14); head.writeUInt32LE(body.length, 18); head.writeUInt32LE(f.data.length, 22);
  head.writeUInt16LE(name.length, 26); head.writeUInt16LE(0, 28);
  const cen = Buffer.alloc(46);
  cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(20, 4); cen.writeUInt16LE(20, 6); cen.writeUInt16LE(0x0800, 8);
  cen.writeUInt16LE(stored ? 0 : 8, 10); cen.writeUInt16LE(dosTime(f.mtime), 12); cen.writeUInt16LE(dosDate(f.mtime), 14);
  cen.writeUInt32LE(crc, 16); cen.writeUInt32LE(body.length, 20); cen.writeUInt32LE(f.data.length, 24);
  cen.writeUInt16LE(name.length, 28); cen.writeUInt32LE(offset, 42);
  parts.push(head, name, body);
  central.push(cen, name);
  offset += head.length + name.length + body.length;
}
const cenSize = central.reduce((s, b) => s + b.length, 0);
const end = Buffer.alloc(22);
end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
end.writeUInt32LE(cenSize, 12); end.writeUInt32LE(offset, 16);

const pad = n => String(n).padStart(2, '0');
const out = path.join(root, 'dist', `${TOP}-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}.zip`);
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, Buffer.concat([...parts, ...central, end]));
const raw = files.reduce((s, f) => s + f.data.length, 0);
console.log(`${path.relative(root, out)}: ${files.length} files, ${(raw / 1024).toFixed(0)} KB -> ${(fs.statSync(out).size / 1024).toFixed(0)} KB`);
