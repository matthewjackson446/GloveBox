import { describe, expect, it } from 'vitest';
import { addMonths, nextService } from './nextService';

describe('addMonths', () => {
	it('keeps the day, or uses the month’s last day', () => {
		expect(addMonths('2026-03-14', 12)).toBe('2027-03-14');
		expect(addMonths('2026-01-31', 1)).toBe('2026-02-28');
		expect(addMonths('2028-01-31', 1)).toBe('2028-02-29');
		expect(addMonths('2026-11-30', 6)).toBe('2027-05-30');
	});
});

describe('nextService', () => {
	it('keeps the interval the vehicle was on, by date and mileage', () => {
		const n = nextService({ due_date: '2026-12-01', due_mileage: 40_000 }, { date: '2025-12-01', mileage: 30_000 }, '2026-11-20', 39_400);
		expect(n).toEqual({ due_date: '2027-11-20', due_mileage: 49_400, months: 12, miles: 10_000 });
	});

	it('works with six-monthly interim services', () => {
		const n = nextService({ due_date: '2026-12-01', due_mileage: null }, { date: '2026-06-01', mileage: null }, '2026-11-28', null);
		expect(n).toMatchObject({ due_date: '2027-05-28', months: 6, due_mileage: null });
	});

	it('rounds odd mileage intervals to the nearest 500', () => {
		const n = nextService({ due_date: null, due_mileage: 22_830 }, { date: '2025-01-01', mileage: 12_900 }, '2026-01-01', 22_000);
		expect(n).toMatchObject({ miles: 10_000, due_mileage: 32_000, due_date: null, months: null });
	});

	it('falls back to 12 months and leaves the mileage when there’s no earlier service', () => {
		const n = nextService({ due_date: '2026-12-01', due_mileage: 40_000 }, null, '2026-11-20', 39_400);
		expect(n).toEqual({ due_date: '2027-11-20', due_mileage: null, months: 12, miles: null });
	});

	it('ignores a last service that’s after the due date', () => {
		const n = nextService({ due_date: '2026-06-01', due_mileage: null }, { date: '2026-07-01', mileage: null }, '2026-11-20', null);
		expect(n.months).toBe(12);
	});

	it('needs a current mileage to set the next one', () => {
		const n = nextService({ due_date: null, due_mileage: 40_000 }, { date: '2025-12-01', mileage: 30_000 }, '2026-11-20', null);
		expect(n).toMatchObject({ miles: 10_000, due_mileage: null });
	});
});
