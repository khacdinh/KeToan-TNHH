# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Vietnamese accounting software for TNHH companies ("Phần mềm Kế toán TNHH", a local rebuild of Master Business 2013). Fastify + built-in `node:sqlite` backend, plain ES-module browser frontend (no build step, no framework). UI text, identifiers, error messages and DB columns are in Vietnamese (e.g. `ct` = chứng từ/voucher, `dm_*` = danh mục/catalog, `so_cai` = sổ cái/general ledger, `tk` = tài khoản/account, `dt` = đối tượng/counterparty, `sp` = sản phẩm/công trình). Chart of accounts follows Thông tư 200 (TT99/2025 not yet supported). See `HUONG-DAN.txt` for end-user setup/workflow.

## Commands

Requires Node ≥ 22.13 (`node:sqlite`; Node 24 LTS recommended).

- `npm start` — run server (`src/server.js`) on `http://127.0.0.1:3000`; `npm run dev` for `--watch`.
- `Chay-Ke-Toan.bat` — end-user launcher (checks Node, runs `npm install --omit=dev`, opens browser).
- Env vars: `PORT`, `HOST`, `LOG_LEVEL`, `TNHH_DB` (db path; `:memory:` allowed), `TNHH_ADMIN_USER` / `TNHH_ADMIN_PASSWORD` (seed admin, default `admin`/`admin`).
- Tests: `npm test` (`node --test test/`) runs the API tests in `test/` (voucher VAT and list totals, month-end step status, previews that must not delete vouchers; it boots the app with `openDb(':memory:')` and calls it with `app.inject`, which is the pattern to copy). `npm run test:backend` (vitest), `npm run test:e2e` (playwright) and the `tools/` scripts (`gen:sample`, `package`) are declared in `package.json` but their folders do not exist in this checkout. Single file: `node --test test/<file>`.
- No lint/build step. Git remote `origin` = github.com/khacdinh/KeToan-TNHH; `/data/` (company data), `/node_modules/` and `/dist/` are git-ignored and must never be committed.

## Architecture

**Backend (`src/`)**
- `server.js` opens the DB and starts `buildApp(db)` from `app.js`. Default DB file is `data/tnhh.db` (WAL mode); all user data lives in `data/` (backups in `data/backups`).
- `app.js` is one big route table: session-cookie auth (`onRequest` hook; public routes only `/api/login|health|public-info`), `adminOnly(req)` guard for privileged routes, and thin handlers that delegate to `src/services/*`. Services take `db` as first argument and return plain objects; errors are thrown as `HttpError(status, message)` (from `services/vouchers.js`), which the global error handler turns into `{error}`.
- `db.js`: `openDb` runs `schema.sql` (idempotent), then `migrate()` (adds columns listed in `NEW_COLUMNS`, upgrades master data for old DBs), then `seedIfEmpty` (chart of accounts, taxes, voucher types, report templates from `src/data/bc_mau.json`, admin user). **Schema changes to existing tables must be added to `NEW_COLUMNS`** so databases from earlier versions upgrade. `tx(db, fn)` is the transaction helper; it joins an already-open transaction.
- `seed-data.js` holds the default master data; `catalogs.js` + `services/catalog.js` define the generic CRUD catalogs served at `/api/cat/:name` (columns, validation, delete-reference checks).
- **Voucher core** (`services/vouchers.js`): all postings go through `createVoucher/updateVoucher/deleteVoucher`, which recompute every amount server-side (never trust client totals), write header `ct`, lines `ct_ct`, and the ledger `so_cai`. Respects the lock date `M_Khoa_So_Den` (`assertUnlocked`, HTTP 423). Voucher types (PT, PC, BC, BN, PK, NM, CP, PN, PX, TP, HD, TL, BT, TD…) are fixed in `seed-data.js`.
- **Automatic vouchers** (`services/tonghop.js`, `taisan.js`, `luong.js`, `giathanh.js`, `inventory.js`, `congtrinh.js`): period-end runs create vouchers tagged by `ct.nguon` and are idempotent — a rerun deletes and recreates the vouchers with the same `nguon` (`removeAutoVouchers`). Clients may not set `nguon` via the API. `chayCuoiThang` orchestrates the month-end steps (costing, depreciation, tool allocation, payroll, cost-of-production, VAT offset, closing); `trangThaiCuoiThang` (`GET /api/tong-hop/trang-thai`) reports each step's state for one month (xong / can_chay_lai / chua / khong_can / tu_dong) from those `nguon` vouchers. **A `preview` must never change the books**: the period-end functions remove the period's previous voucher to compute their figures, so their preview path runs under `dryRun(db, fn)` (db.js, a savepoint that is always rolled back).
- Reports (`reports.js`, `reports2.js`, `misc.js`, `tax.js`) are registered in the `REPORTS` map in `app.js` and exposed as JSON/CSV/XLSX via `/api/reports/:name` (`csv.js`/`xlsx.js` column specs in `REPORT_COLUMNS`). Tax returns: `tokhai.js` (01/GTGT + HTKK XML via `htkk-xml.js`), `quyettoan.js` (03/TNDN, 05/QTT-TNCN). `einvoice.js` imports e-invoice XML/JSON; `excel-import.js`, `opening.js`, `reset.js`, `restore.js` handle imports, opening balances, data reset and backup/restore.

**Frontend (`public/`)**: single-page app served statically. `js/main.js` defines the `MODULES` sidebar menu and hash-based routes (`#/vouchers/PT`, `#/rep/<report>`, `#/cat/<catalog>`…) dispatching to `js/pages/*.js`; `js/api.js` wraps fetch (401 → login), `js/ui.js` has the `h()` DOM helper/toasts/formatters, `js/period.js` the working-year/period selector, `js/print.js` printable report layouts. When adding a feature, wire the API route in `app.js`, a service function, and a menu entry/route in `main.js`.

**MCP server (`src/mcp-server.js`, `npm run mcp`)**: stdio MCP for AI assistants, hand-rolled JSON-RPC (`src/mcp/rpc.js`, no SDK dependency). `src/mcp/tools.js` opens the same DB, builds the app and calls the real routes with `app.inject` under a real user (`TNHH_MCP_USER`, default first active admin; a session row is created directly), so auth, validation, lock date and audit log apply. Read tools wrap existing routes. Every change is two-step: a `xem_truoc_*` tool (create / edit / delete voucher, add / edit / delete catalog row) runs the real route inside a savepoint that is always rolled back (tool calls are serialised so nothing interleaves across the awaits) and returns a single-use `ma_xac_nhan` (30 min); `xac_nhan_thay_doi` replays exactly that request. Voucher edits merge the sent fields into the stored voucher (`noiDungSua`; omitted `lines` keep the stored lines). `TNHH_MCP_CHI_DOC=1` drops the writing tools. `openDb` sets `busy_timeout` because the web server and the MCP process share the file. stdout is reserved for JSON-RPC. `.mcp.json` registers it for Claude Code; tests in `test/mcp.test.js`.

**Claude skills (`skills/`)**: `bao-cao-tai-chinh` and `can-doi-ke-toan` are Claude Desktop skills (uploaded as zips, one folder per zip) that check and explain the TT200 reports through the MCP tools. `references/chi-tieu-b01-b02.md` in both is generated from `src/data/bc_mau.json`; when the template changes, regenerate it or edit both copies.

## Notes

- Money amounts are rounded server-side (`r0`/`r2`/`r4` helpers in services); dates are `YYYY-MM-DD` strings validated by round-trip.
- VAT on every voucher type except the journal ones (PK, BT, TD) — i.e. NM, HD, TL, CP, PT, PC, BC, BN — is ONE tax code + ONE amount per voucher (`normaliseVoucher`: computed once on the total, then shared out over the lines by amount so line VAT adds up exactly; bảng kê / tờ khai still read VAT per line). PK keeps a tax code per line (it mixes input and output VAT and negative adjustment lines). A client may send `ma_thue` and optional `tien_thue` at voucher level; several different codes on the lines, or some lines coded and others not, are refused.
- Tax codes already used on vouchers cannot change rate/type/deduction flag (create a new code instead).
- Tax return figures and HTKK XML are documented as not yet verified against HTKK.

## Agent skills

### Issue tracker

Issues and specs are local markdown files under `.scratch/<feature>/`. See `docs/agents/issue-tracker.md`.

### Domain docs

Single-context: one `CONTEXT.md` + `docs/adr/` at the repo root. See `docs/agents/domain.md`.
