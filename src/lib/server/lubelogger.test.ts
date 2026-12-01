import { describe, expect, it } from 'vitest';
import { db } from './db';
import { applyImport, detectDateOrder, detectType, parseCsv, parseDate, parseDistance, parseMoney, planImport } from './lubelogger';
import { addUser, addVehicle } from '../../test/fixtures';

// Shaped like LubeLogger 1.7.5's exports: headers from ImportController, dates/costs in the server's locale.
const SERVICE_UK = `Date,Description,Cost,Notes,Odometer,Tags,extrafield_Garage
14/03/2025,Full service,£245.50,"Oil, filters
and plugs",41250,main-dealer annual,Smith's Autos
02/09/2025,Interim service,"£1,089.00",,46100,,
`;
const REPAIR_US = `Date,Description,Cost,Notes,Odometer,Tags
3/14/2025,Front brake pads,$180.00,,41300,
11/2/2025,"Wiper motor, ""passenger side""",$95.20,Under warranty?,47000,
`;
const ODOMETER = `Date,InitialOdometer,Odometer,Notes,Tags
01/01/2025,0,38000,,
20/06/2025,0,43500,Holiday,
`;
const TAX = `Date,Description,Cost,Notes,Tags
05/04/2025,VED,£190.00,,
`;
const GAS = `Date,Odometer,FuelConsumed,Cost,FuelEconomy,IsFillToFull,MissedFuelUp,Notes,Tags
14/03/2025 00:00:00,41250,45.2,72.10,48.3,True,False,,
`;

describe('parseCsv', () => {
	it('handles quotes, doubled quotes, newlines in fields, CRLF and a BOM', () => {
		expect(parseCsv('﻿a,b\r\n"x, y","say ""hi"""\r\n"line1\nline2",\r\n')).toEqual([
			['a', 'b'],
			['x, y', 'say "hi"'],
			['line1\nline2', '']
		]);
	});
	it('drops blank lines', () => {
		expect(parseCsv('a\n\n\nb\n')).toEqual([['a'], ['b']]);
	});
});

describe('detectType', () => {
	const t = (csv: string) => detectType(parseCsv(csv)[0]);
	it('recognises each export', () => {
		expect(t(SERVICE_UK)).toBe('generic');
		expect(t(TAX)).toBe('tax');
		expect(t(ODOMETER)).toBe('odometer');
		expect(t(GAS)).toBe('gas');
		expect(t('Date,PartNumber,PartSupplier,PartQuantity,Description,Notes,Cost,Tags')).toBe('supply');
		expect(t('DateCreated,DateModified,Description,Notes,Type,Priority,Progress,Cost')).toBe('plan');
		expect(t('Description,Notes,Tags,IsEquipped')).toBe('equipment');
		expect(t('Name,Email')).toBeNull();
	});
});

describe('dates', () => {
	it('works out which way round they are', () => {
		expect(detectDateOrder(['01/03/2025', '14/03/2025'])).toBe('dmy');
		expect(detectDateOrder(['3/1/2025', '3/14/2025'])).toBe('mdy');
		expect(detectDateOrder(['01/03/2025', '02/04/2025'])).toBeNull();
		expect(detectDateOrder(['2025-03-14'])).toBeNull();
	});
	it('reads them', () => {
		expect(parseDate('14/03/2025', 'dmy')).toBe('2025-03-14');
		expect(parseDate('3/14/2025', 'mdy')).toBe('2025-03-14');
		expect(parseDate('14.03.2025', 'dmy')).toBe('2025-03-14');
		expect(parseDate('2025-03-14', 'mdy')).toBe('2025-03-14');
		expect(parseDate('3/14/2025 9:30:00 AM', 'mdy')).toBe('2025-03-14');
		expect(parseDate('31/02/2025', 'dmy')).toBeNull();
		expect(parseDate('soon', 'dmy')).toBeNull();
	});
});

describe('values', () => {
	it('reads money in any locale', () => {
		expect(parseMoney('£245.50')).toBe(245.5);
		expect(parseMoney('$1,089.00')).toBe(1089);
		expect(parseMoney('1.089,50 €')).toBe(1089.5);
		expect(parseMoney('72.10')).toBe(72.1);
		expect(parseMoney('($12.00)')).toBe(-12);
		expect(parseMoney('')).toBeNull();
		expect(parseMoney('n/a')).toBeNull();
	});
	it('reads distances', () => {
		expect(parseDistance('41,250')).toBe(41250);
		expect(parseDistance('41250')).toBe(41250);
		expect(parseDistance('0')).toBeNull();
		expect(parseDistance('')).toBeNull();
	});
});

describe('planImport', () => {
	const opts = { dateOrder: 'dmy' as const, units: 'miles' as const };

	it('turns service files into history, keeping notes, the garage, extra fields and tags', () => {
		const plan = planImport([{ name: 'service.csv', text: SERVICE_UK, kind: 'service' }], opts, '2026-12-01');
		expect(plan.files[0]).toMatchObject({ type: 'generic', kind: 'service', rows: 2, imported: 2, dateOrder: 'dmy', dateGuessed: false, problems: [] });
		expect(plan.records[0]).toEqual({
			date: '2025-03-14',
			kind: 'service',
			title: 'Full service',
			mileage: 41250,
			garage: "Smith's Autos",
			cost: 245.5,
			notes: 'Oil, filters\nand plugs\nTags: main-dealer annual'
		});
		const other = planImport([{ name: 's.csv', text: 'Date,Description,Cost,Notes,Odometer,Tags,extrafield_Warranty\n01/02/2025,Oil,£40,,1000,,Yes\n' }], opts, '2026-12-01');
		expect(other.records[0]).toMatchObject({ garage: null, notes: 'Warranty: Yes' });
		expect(plan.records[1]).toMatchObject({ date: '2025-09-02', cost: 1089, notes: null });
	});

	it('reads US dates and files the kind the user picked', () => {
		const plan = planImport([{ name: 'r.csv', text: REPAIR_US, kind: 'repair' }], opts, '2026-12-01');
		expect(plan.files[0].dateOrder).toBe('mdy');
		expect(plan.records.map((r) => [r.date, r.kind, r.title])).toEqual([
			['2025-03-14', 'repair', 'Front brake pads'],
			['2025-11-02', 'repair', 'Wiper motor, "passenger side"']
		]);
		const upgrades = planImport([{ name: 'u.csv', text: REPAIR_US, kind: 'upgrade' }], opts, '2026-12-01');
		expect(upgrades.records[0].kind).toBe('parts');
	});

	it('imports odometer readings, converting kilometres', () => {
		expect(planImport([{ name: 'o.csv', text: ODOMETER }], opts, '2026-12-01').readings).toEqual([
			{ date: '2025-01-01', mileage: 38000 },
			{ date: '2025-06-20', mileage: 43500 }
		]);
		expect(planImport([{ name: 'o.csv', text: ODOMETER }], { ...opts, units: 'km' }, '2026-12-01').readings[0].mileage).toBe(23612);
	});

	it('files tax payments as road tax', () => {
		expect(planImport([{ name: 't.csv', text: TAX }], opts, '2026-12-01').records[0]).toMatchObject({ kind: 'tax', title: 'VED', cost: 190, mileage: null });
	});

	it('uses the chosen order when every date could be read either way', () => {
		const csv = 'Date,Description,Cost,Notes,Odometer,Tags\n01/03/2025,Oil,£40,,1000,\n';
		const dmy = planImport([{ name: 'a.csv', text: csv }], opts, '2026-12-01');
		expect(dmy.files[0]).toMatchObject({ dateOrder: 'dmy', dateGuessed: true });
		expect(dmy.records[0].date).toBe('2025-03-01');
		expect(planImport([{ name: 'a.csv', text: csv }], { ...opts, dateOrder: 'mdy' }, '2026-12-01').records[0].date).toBe('2025-01-03');
	});

	it('explains what it skips', () => {
		const plan = planImport(
			[
				{ name: 'fuel.csv', text: GAS },
				{ name: 'contacts.csv', text: 'Name,Email\na,b\n' },
				{ name: 'bad.csv', text: 'Date,Description,Cost,Notes,Odometer,Tags\nsoon,Oil,£40,,1000,\n01/01/2030,Future,£1,,1,\n' }
			],
			opts,
			'2026-12-01'
		);
		expect(plan.files[0].skipped).toMatch(/fuel/);
		expect(plan.files[1].skipped).toMatch(/doesn’t look like a LubeLogger export/);
		expect(plan.files[2].problems).toEqual(['Row 2: couldn’t read the date “soon”.', 'Row 3: 2030-01-01 is in the future, so it was left out.']);
		expect(plan.records).toEqual([]);
	});
});

describe('applyImport', () => {
	it('saves records and readings, moves the mileage up, and skips what’s already there', () => {
		const v = addVehicle(addUser(), { mileage: 40_000 });
		const plan = planImport(
			[
				{ name: 's.csv', text: SERVICE_UK, kind: 'service' },
				{ name: 'o.csv', text: ODOMETER }
			],
			{ dateOrder: 'dmy', units: 'miles' },
			'2026-12-01'
		);
		expect(applyImport(v, 1, plan)).toEqual({ records: 2, readings: 2, duplicates: 0 });
		expect(db().prepare('SELECT mileage FROM vehicles WHERE id = ?').get(v)).toEqual({ mileage: 46_100 });
		expect(applyImport(v, 1, plan)).toEqual({ records: 0, readings: 0, duplicates: 4 });
		expect(db().prepare('SELECT count(*) AS n FROM service_records WHERE vehicle_id = ?').get(v)).toEqual({ n: 2 });
	});
});
