/**
 * Import from LubeLogger's CSV exports (one file per vehicle per record type).
 *
 * LubeLogger writes dates and money in its server's locale ("01/12/2026" or "12/1/2026",
 * "£123.45" or "$123.45"), so both are worked out from the data. Its service, repair and
 * upgrade exports have identical headers, so the user says which each file is.
 * Formats checked against hargata/lubelog 1.7.5 (Controllers/Vehicle/ImportController.cs).
 */
import { todayISO } from '#lib/status.js';
import { db } from './db';
import type { RecordInput } from './history';

/* ---------- CSV ---------- */

/** RFC 4180: quoted fields, doubled quotes, newlines inside quotes, CRLF or LF, optional BOM. */
export function parseCsv(text: string): string[][] {
	const rows: string[][] = [];
	let row: string[] = [];
	let field = '';
	let quoted = false;
	const s = text.replace(/^﻿/, '');
	for (let i = 0; i < s.length; i++) {
		const c = s[i];
		if (quoted) {
			if (c === '"' && s[i + 1] === '"') (field += '"'), i++;
			else if (c === '"') quoted = false;
			else field += c;
		} else if (c === '"' && field === '') quoted = true;
		else if (c === ',') row.push(field), (field = '');
		else if (c === '\n' || c === '\r') {
			if (c === '\r' && s[i + 1] === '\n') i++;
			row.push(field), rows.push(row), (row = []), (field = '');
		} else field += c;
	}
	if (field !== '' || row.length) row.push(field), rows.push(row);
	return rows.filter((r) => r.some((f) => f.trim() !== ''));
}

/* ---------- file types ---------- */

export type FileType = 'generic' | 'tax' | 'odometer' | 'gas' | 'supply' | 'plan' | 'equipment';

/** LubeLogger's service, repair and upgrade files look the same; the user picks. */
export type GenericKind = 'service' | 'repair' | 'upgrade';

const SKIPPED: Partial<Record<FileType, string>> = {
	gas: 'Fuel records aren’t imported: Glovebox doesn’t track fuel yet.',
	supply: 'Supplies aren’t imported: Glovebox doesn’t track parts stock.',
	plan: 'Planner items aren’t imported. Add upcoming work under Renewals & due dates.',
	equipment: 'Equipment isn’t imported.'
};

export function detectType(header: string[]): FileType | null {
	const h = new Set(header.map((x) => x.trim().toLowerCase()));
	if (h.has('fuelconsumed')) return 'gas';
	if (h.has('initialodometer')) return 'odometer';
	if (h.has('partnumber')) return 'supply';
	if (h.has('datecreated') && h.has('priority')) return 'plan';
	if (h.has('isequipped')) return 'equipment';
	if (h.has('date') && h.has('description') && h.has('cost')) return h.has('odometer') ? 'generic' : 'tax';
	return null;
}

/* ---------- values ---------- */

export type DateOrder = 'dmy' | 'mdy';

/** "01/12/2026", "1.12.2026", "2026-12-01", "12/1/2026 9:00:00 AM" → its three numbers, year last or first. */
function dateParts(s: string): { a: number; b: number; c: number; iso: boolean } | null {
	const m = s.trim().split(/[ T]/)[0].match(/^(\d{1,4})[/.-](\d{1,2})[/.-](\d{1,4})$/);
	if (!m) return null;
	const [a, b, c] = [Number(m[1]), Number(m[2]), Number(m[3])];
	return { a, b, c, iso: m[1].length === 4 };
}

/**
 * Which way round a file's dates are: day-first if any first number is over 12, month-first if any
 * second number is. `null` when every date could be either (e.g. all on or before the 12th).
 */
export function detectDateOrder(values: string[]): DateOrder | null {
	let dmy = false;
	let mdy = false;
	for (const v of values) {
		const p = dateParts(v);
		if (!p || p.iso) continue;
		if (p.a > 12) dmy = true;
		if (p.b > 12) mdy = true;
	}
	return dmy === mdy ? null : dmy ? 'dmy' : 'mdy';
}

export function parseDate(s: string, order: DateOrder): string | null {
	const p = dateParts(s);
	if (!p) return null;
	let [y, m, d] = p.iso ? [p.a, p.b, p.c] : order === 'dmy' ? [p.c, p.b, p.a] : [p.c, p.a, p.b];
	if (y < 100) y += 2000;
	const dt = new Date(Date.UTC(y, m - 1, d));
	if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
	return dt.toISOString().slice(0, 10);
}

/** "£1,234.50", "$123.45", "1.234,50 €", "(12.00)" → a number. Blank or zero-ish text → null. */
export function parseMoney(s: string): number | null {
	let t = s.trim();
	if (!t) return null;
	const negative = /^\(.*\)$/.test(t) || t.includes('-');
	t = t.replace(/[^\d.,]/g, '');
	if (!/\d/.test(t)) return null;
	const lastDot = t.lastIndexOf('.');
	const lastComma = t.lastIndexOf(',');
	if (lastComma > lastDot && /,\d{1,2}$/.test(t)) t = t.replace(/\./g, '').replace(',', '.'); // 1.234,50
	else t = t.replace(/,/g, ''); // 1,234.50
	const n = Number(t);
	if (!Number.isFinite(n)) return null;
	return Math.round((negative ? -n : n) * 100) / 100;
}

/** "45,000", "45000", "45 000" → 45000. */
export function parseDistance(s: string): number | null {
	const t = s.replace(/[^\d.]/g, '');
	if (!t) return null;
	const n = Math.round(Number(t));
	return Number.isFinite(n) && n > 0 ? n : null;
}

/* ---------- a whole import ---------- */

export interface InputFile {
	name: string;
	text: string;
	/** For service/repair/upgrade files. */
	kind?: GenericKind;
}

export interface ImportOptions {
	/** Used where a file's dates could be read either way. */
	dateOrder: DateOrder;
	units: 'miles' | 'km';
}

export interface FileSummary {
	name: string;
	type: FileType | null;
	kind?: GenericKind;
	rows: number;
	imported: number;
	/** How dates were read, and whether that was a guess. */
	dateOrder?: DateOrder;
	dateGuessed?: boolean;
	skipped?: string;
	problems: string[];
}

export interface ImportPlan {
	records: RecordInput[];
	readings: { date: string; mileage: number }[];
	files: FileSummary[];
}

/** Extra fields that are really "who did the work". */
const GARAGE = /^(garage|shop|workshop|mechanic|vendor|dealer|service ?(centre|center|provider))$/i;

const KIND: Record<GenericKind, string> = { service: 'service', repair: 'repair', upgrade: 'parts' };
const KIND_TITLE: Record<GenericKind, string> = { service: 'Service', repair: 'Repair', upgrade: 'Upgrade' };

/** Turn LubeLogger CSV files into Glovebox history records and mileage readings. Nothing is saved. */
export function planImport(files: InputFile[], opts: ImportOptions, today = todayISO()): ImportPlan {
	const plan: ImportPlan = { records: [], readings: [], files: [] };
	const toMiles = (n: number | null) => (n == null ? null : opts.units === 'km' ? Math.round(n * 0.621371) : n);

	for (const f of files) {
		const rows = parseCsv(f.text);
		const header = rows[0]?.map((h) => h.trim()) ?? [];
		const type = detectType(header);
		const summary: FileSummary = { name: f.name, type, rows: Math.max(0, rows.length - 1), imported: 0, problems: [] };
		plan.files.push(summary);
		if (!type) {
			summary.skipped = 'This doesn’t look like a LubeLogger export.';
			continue;
		}
		if (SKIPPED[type]) {
			summary.skipped = SKIPPED[type];
			continue;
		}

		const col = (name: string) => header.findIndex((h) => h.toLowerCase() === name);
		const get = (r: string[], name: string) => (col(name) >= 0 ? (r[col(name)] ?? '').trim() : '');
		const extras = header.map((h, i) => [h, i] as const).filter(([h]) => /^extrafield_/i.test(h));
		const body = rows.slice(1);

		const detected = detectDateOrder(body.map((r) => get(r, 'date')));
		const order = detected ?? opts.dateOrder;
		summary.dateOrder = order;
		summary.dateGuessed = !detected && body.some((r) => !dateParts(get(r, 'date'))?.iso);

		body.forEach((r, i) => {
			const line = i + 2;
			const date = parseDate(get(r, 'date'), order);
			if (!date) return summary.problems.push(`Row ${line}: couldn’t read the date “${get(r, 'date')}”.`);
			if (date > today) return summary.problems.push(`Row ${line}: ${date} is in the future, so it was left out.`);

			if (type === 'odometer') {
				const mileage = toMiles(parseDistance(get(r, 'odometer')));
				if (mileage == null) return summary.problems.push(`Row ${line}: no odometer reading.`);
				plan.readings.push({ date, mileage });
				summary.imported++;
				return;
			}

			const kind = type === 'tax' ? 'tax' : KIND[f.kind ?? 'service'];
			// LubeLogger has no garage field, so people often add one as an extra field.
			const garageCol = extras.find(([h, idx]) => GARAGE.test(h.replace(/^extrafield_/i, '')) && (r[idx] ?? '').trim());
			const notes = [
				get(r, 'notes'),
				...extras
					.filter((e) => e !== garageCol)
					.map(([h, idx]) => ((r[idx] ?? '').trim() ? `${h.replace(/^extrafield_/i, '')}: ${r[idx].trim()}` : '')),
				get(r, 'tags') ? `Tags: ${get(r, 'tags')}` : ''
			].filter(Boolean);
			plan.records.push({
				date,
				kind,
				title: (get(r, 'description') || (type === 'tax' ? 'Road tax' : KIND_TITLE[f.kind ?? 'service'])).slice(0, 120),
				mileage: type === 'tax' ? null : toMiles(parseDistance(get(r, 'odometer'))),
				garage: garageCol ? r[garageCol[1]].trim().slice(0, 120) : null,
				cost: parseMoney(get(r, 'cost')),
				notes: notes.length ? notes.join('\n').slice(0, 5000) : null
			});
			summary.imported++;
		});
		if (type === 'generic') summary.kind = f.kind ?? 'service';
	}
	return plan;
}

export interface ImportResult {
	records: number;
	readings: number;
	duplicates: number;
}

/**
 * Save a plan to a vehicle in one go. Records and readings already there (same date, kind, title,
 * mileage and cost; or same date and reading) are skipped, so importing a file twice is harmless.
 */
export function applyImport(vehicleId: number, userId: number, plan: ImportPlan): ImportResult {
	const conn = db();
	const result: ImportResult = { records: 0, readings: 0, duplicates: 0 };
	const recordExists = conn.prepare(
		`SELECT 1 FROM service_records WHERE vehicle_id = ? AND date = ? AND kind = ? AND title = ?
		 AND mileage IS ? AND cost IS ? LIMIT 1`
	);
	const insertRecord = conn.prepare(
		`INSERT INTO service_records (vehicle_id, date, kind, title, mileage, garage, cost, notes, created_by)
		 VALUES (@vehicle_id, @date, @kind, @title, @mileage, @garage, @cost, @notes, @created_by)`
	);
	const readingExists = conn.prepare('SELECT 1 FROM mileage_log WHERE vehicle_id = ? AND date = ? AND mileage = ? LIMIT 1');
	const insertReading = conn.prepare('INSERT INTO mileage_log (vehicle_id, date, mileage) VALUES (?, ?, ?)');

	conn.transaction(() => {
		let highest = 0;
		for (const r of plan.records) {
			if (recordExists.get(vehicleId, r.date, r.kind, r.title, r.mileage, r.cost)) {
				result.duplicates++;
				continue;
			}
			insertRecord.run({ ...r, vehicle_id: vehicleId, created_by: userId });
			result.records++;
			if (r.mileage) highest = Math.max(highest, r.mileage);
		}
		for (const m of plan.readings) {
			if (readingExists.get(vehicleId, m.date, m.mileage)) {
				result.duplicates++;
				continue;
			}
			insertReading.run(vehicleId, m.date, m.mileage);
			result.readings++;
			highest = Math.max(highest, m.mileage);
		}
		// Move the vehicle's mileage up to the highest imported reading (never down).
		if (highest)
			conn
				.prepare(`UPDATE vehicles SET mileage = ?, updated_at = datetime('now') WHERE id = ? AND (mileage IS NULL OR mileage < ?)`)
				.run(highest, vehicleId, highest);
	})();
	return result;
}
