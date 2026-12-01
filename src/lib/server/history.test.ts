import { describe, expect, it } from 'vitest';
import { db } from './db';
import { rollServiceOn } from './history';
import { addItem, addUser, addVehicle } from '../../test/fixtures';

const item = (id: number) =>
	db().prepare('SELECT due_date, due_mileage, provider FROM due_items WHERE id = ?').get(id) as {
		due_date: string | null;
		due_mileage: number | null;
		provider: string | null;
	};

describe('rollServiceOn', () => {
	it('moves a service on and records the garage', () => {
		const v = addVehicle(addUser());
		const s = addItem(v, 'service', { due_date: '2026-12-01', due_mileage: 40_000 });
		expect(rollServiceOn(v, s, { due_date: '2027-11-20', due_mileage: 49_400, garage: 'Smith’s Autos' })).toBe(true);
		expect(item(s)).toEqual({ due_date: '2027-11-20', due_mileage: 49_400, provider: 'Smith’s Autos' });
	});

	it('keeps the usual garage when none was given', () => {
		const v = addVehicle(addUser());
		const s = addItem(v, 'service', { due_date: '2026-12-01' });
		db().prepare(`UPDATE due_items SET provider = 'Main dealer' WHERE id = ?`).run(s);
		rollServiceOn(v, s, { due_date: '2027-12-01', due_mileage: null, garage: null });
		expect(item(s).provider).toBe('Main dealer');
	});

	it('only touches service items on that vehicle', () => {
		const u = addUser();
		const v = addVehicle(u);
		const other = addVehicle(u, { registration: 'ZZ99ZZZ' });
		const mot = addItem(v, 'mot', { due_date: '2026-12-01' });
		const elsewhere = addItem(other, 'service', { due_date: '2026-12-01' });
		expect(rollServiceOn(v, mot, { due_date: '2027-12-01', due_mileage: null, garage: null })).toBe(false);
		expect(rollServiceOn(v, elsewhere, { due_date: '2027-12-01', due_mileage: null, garage: null })).toBe(false);
		expect(item(mot).due_date).toBe('2026-12-01');
		expect(item(elsewhere).due_date).toBe('2026-12-01');
	});
});
