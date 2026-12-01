import { describe, expect, it } from 'vitest';
import { addYears, driverItemTitle, DRIVER_ITEM_ORDER, DRIVER_ITEM_TYPES } from './drivers';
import { addYear } from './server/history';
import { milesPerYear, projectMileageDate } from './history';
import { intervalProgress } from './progress';
import { itemTitle, ITEM_TYPE_ORDER, ITEM_TYPES, isRenewable } from './items';

describe('rolling renewals on', () => {
	it('keeps the same day', () => {
		expect(addYear('2026-03-14')).toBe('2027-03-14');
		expect(addYears('2026-03-14', 10)).toBe('2036-03-14');
	});

	it('moves 29 February to 28 February', () => {
		expect(addYear('2024-02-29')).toBe('2025-02-28');
		expect(addYears('2024-02-29', 5)).toBe('2029-02-28');
	});

	it('keeps 29 February when the target year is a leap year', () => {
		expect(addYears('2024-02-29', 4)).toBe('2028-02-29');
	});

	it('uses the usual period for each driver renewal', () => {
		expect(DRIVER_ITEM_TYPES.photocard.years).toBe(10);
		expect(DRIVER_ITEM_TYPES.licence70.years).toBe(3);
		expect(DRIVER_ITEM_TYPES.cpc.years).toBe(5);
		expect(DRIVER_ITEM_TYPES.tacho.years).toBe(5);
	});
});

describe('item types', () => {
	it('lists every type once, in order', () => {
		expect([...ITEM_TYPE_ORDER].sort()).toEqual(Object.keys(ITEM_TYPES).sort());
		expect([...DRIVER_ITEM_ORDER].sort()).toEqual(Object.keys(DRIVER_ITEM_TYPES).sort());
	});

	it('names "other" items by their label', () => {
		expect(itemTitle({ type: 'insurance', label: null })).toBe('Insurance');
		expect(itemTitle({ type: 'other', label: 'Parking permit' })).toBe('Parking permit');
		expect(itemTitle({ type: 'other', label: null })).toBe('Other');
		expect(driverItemTitle({ type: 'other', label: 'Taxi badge' })).toBe('Taxi badge');
		expect(driverItemTitle({ type: 'cpc', label: null })).toBe('Driver CPC');
	});

	it('only renews yearly items; MOTs and services go in history', () => {
		expect(isRenewable('insurance')).toBe(true);
		expect(isRenewable('tax')).toBe(true);
		expect(isRenewable('mot')).toBe(false);
		expect(isRenewable('service')).toBe(false);
	});
});

describe('milesPerYear', () => {
	it('averages between the first and last readings', () => {
		const readings = [
			{ date: '2025-01-01', mileage: 10_000 },
			{ date: '2025-07-02', mileage: 99_999 }, // a typo in the middle is ignored
			{ date: '2026-01-01', mileage: 18_000 }
		] as never;
		expect(milesPerYear(readings)).toBe(8005); // 8,000 miles over 365 days, scaled to 365.25
	});

	it('needs at least two months of readings, going up', () => {
		expect(milesPerYear([{ date: '2026-01-01', mileage: 1 }] as never)).toBeNull();
		expect(
			milesPerYear([
				{ date: '2026-01-01', mileage: 1000 },
				{ date: '2026-02-01', mileage: 2000 }
			] as never)
		).toBeNull();
		expect(
			milesPerYear([
				{ date: '2025-01-01', mileage: 2000 },
				{ date: '2026-01-01', mileage: 1000 }
			] as never)
		).toBeNull();
	});
});

describe('projectMileageDate', () => {
	it('projects when a mileage will be reached', () => {
		expect(projectMileageDate(15_000, 10_000, '2026-01-01', 10_000)).toBe('2026-07-03'); // half of 365.25 days
	});
	it('gives nothing when it can’t say', () => {
		expect(projectMileageDate(15_000, null, '2026-01-01', 10_000)).toBeNull();
		expect(projectMileageDate(15_000, 10_000, '2026-01-01', null)).toBeNull();
		expect(projectMileageDate(9_000, 10_000, '2026-01-01', 10_000)).toBeNull();
	});
});

describe('intervalProgress', () => {
	const base = { start_date: null, due_mileage: null };

	it('runs MOT and tax for a year before the due date', () => {
		const p = intervalProgress({ ...base, type: 'mot', due_date: '2027-01-01' }, null, null, '2026-07-02');
		expect(p?.basis).toBe('date');
		expect(p?.from).toBe('2026-01-01');
		expect(p?.fraction).toBeCloseTo(0.5, 2);
	});

	it('starts a service interval at the last service', () => {
		const p = intervalProgress(
			{ ...base, type: 'service', due_date: '2026-12-01' },
			null,
			{ date: '2026-06-01', mileage: null },
			'2026-09-01'
		);
		expect(p?.from).toBe('2026-06-01');
		expect(p?.fraction).toBeCloseTo(92 / 183, 3);
	});

	it('uses whichever of date and mileage is further along', () => {
		const p = intervalProgress(
			{ ...base, type: 'service', due_date: '2027-06-01', due_mileage: 20_000 },
			19_000,
			{ date: '2026-06-01', mileage: 10_000 },
			'2026-07-01'
		);
		expect(p?.basis).toBe('miles');
		expect(p?.fraction).toBeCloseTo(0.9);
	});

	it('stops at 0 and 1', () => {
		expect(intervalProgress({ ...base, type: 'tax', due_date: '2026-01-01' }, null, null, '2026-06-01')?.fraction).toBe(1);
		expect(
			intervalProgress({ ...base, type: 'insurance', start_date: '2026-09-01', due_date: '2027-09-01' }, null, null, '2026-06-01')?.fraction
		).toBe(0);
	});

	it('has nothing to show for finance with no start date', () => {
		expect(intervalProgress({ ...base, type: 'finance', due_date: '2028-01-01' }, null, null, '2026-06-01')).toBeNull();
	});
});
