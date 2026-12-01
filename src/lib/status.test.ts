import { describe, expect, it } from 'vitest';
import { compareStates, daysBetween, describeState, itemState, todayISO, worst } from './status';

const TODAY = '2026-06-15';

describe('daysBetween', () => {
	it('counts calendar days', () => {
		expect(daysBetween('2026-06-15', '2026-06-16')).toBe(1);
		expect(daysBetween('2026-06-15', '2026-06-14')).toBe(-1);
		expect(daysBetween('2024-02-28', '2024-03-01')).toBe(2); // leap year
	});

	it('is not thrown off by the clocks changing', () => {
		expect(daysBetween('2026-03-28', '2026-03-30')).toBe(2); // BST starts 29 March
		expect(daysBetween('2026-10-24', '2026-10-26')).toBe(2); // and ends 25 October
	});
});

describe('todayISO', () => {
	it('uses local time, zero-padded', () => {
		expect(todayISO(new Date(2026, 0, 5, 23, 30))).toBe('2026-01-05');
	});
});

describe('itemState by date', () => {
	const at = (due_date: string) => itemState({ due_date, due_mileage: null }, null, TODAY);

	it('is ok more than 30 days out', () => {
		expect(at('2026-07-16')).toEqual({ status: 'ok', days: 31, milesLeft: null });
	});
	it('is due soon at 30 days', () => {
		expect(at('2026-07-15').status).toBe('soon');
	});
	it('is due soon (not overdue) on the day', () => {
		expect(at(TODAY)).toMatchObject({ status: 'soon', days: 0 });
	});
	it('is overdue the day after', () => {
		expect(at('2026-06-14')).toMatchObject({ status: 'overdue', days: -1 });
	});
	it('has no status without a date', () => {
		expect(itemState({ due_date: null, due_mileage: null }, null, TODAY).status).toBe('none');
	});
});

describe('itemState by mileage', () => {
	const at = (due_mileage: number, mileage: number | null) =>
		itemState({ due_date: null, due_mileage }, mileage, TODAY);

	it('is ok with more than 1,000 miles left', () => {
		expect(at(20_000, 18_999)).toMatchObject({ status: 'ok', milesLeft: 1001 });
	});
	it('is due soon within 1,000 miles', () => {
		expect(at(20_000, 19_000).status).toBe('soon');
	});
	it('is overdue on reaching the mileage', () => {
		expect(at(20_000, 20_000).status).toBe('overdue');
	});
	it('ignores mileage when the vehicle mileage is unknown', () => {
		expect(at(20_000, null)).toMatchObject({ status: 'none', milesLeft: null });
	});
});

describe('itemState with a date and a mileage', () => {
	it('takes whichever is worse', () => {
		const s = itemState({ due_date: '2027-01-01', due_mileage: 20_000 }, 20_100, TODAY);
		expect(s.status).toBe('overdue');
		const t = itemState({ due_date: '2026-06-20', due_mileage: 50_000 }, 10_000, TODAY);
		expect(t.status).toBe('soon');
	});
});

describe('worst and compareStates', () => {
	it('ranks overdue above soon above ok above none', () => {
		expect(worst([])).toBe('none');
		expect(worst(['ok', 'soon'])).toBe('soon');
		expect(worst(['soon', 'overdue', 'ok'])).toBe('overdue');
	});

	it('sorts by status, then by days left', () => {
		const states = [
			{ status: 'ok' as const, days: 100, milesLeft: null },
			{ status: 'soon' as const, days: 20, milesLeft: null },
			{ status: 'soon' as const, days: 3, milesLeft: null },
			{ status: 'overdue' as const, days: null, milesLeft: -5 },
			{ status: 'none' as const, days: null, milesLeft: null }
		];
		expect([...states].sort(compareStates).map((s) => `${s.status}:${s.days}`)).toEqual([
			'overdue:null',
			'soon:3',
			'soon:20',
			'ok:100',
			'none:null'
		]);
	});
});

describe('describeState', () => {
	const d = (days: number | null, milesLeft: number | null = null) =>
		describeState({ status: 'ok', days, milesLeft });

	it('reads naturally', () => {
		expect(d(-1)).toBe('1 day overdue');
		expect(d(-3)).toBe('3 days overdue');
		expect(d(0)).toBe('Due today');
		expect(d(1)).toBe('Due tomorrow');
		expect(d(45)).toBe('In 45 days');
		expect(d(365)).toBe('In 12 months');
		expect(d(null, 1500)).toBe('1,500 miles left');
		expect(d(null, -20)).toBe('20 miles overdue');
		expect(d(10, 500)).toBe('In 10 days · 500 miles left');
		expect(d(null)).toBe('No date set');
	});
});
