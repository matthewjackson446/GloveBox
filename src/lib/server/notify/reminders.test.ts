import { beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../db';
import { addChannel, addDriverItem, addItem, addUser, addVehicle } from '../../../test/fixtures';

// Don't send anything: each test decides whether delivery works.
const deliver = vi.fn();
vi.mock('./channels', async (importOriginal) => ({
	...(await importOriginal<typeof import('./channels')>()),
	deliver: (...args: unknown[]) => deliver(...args)
}));

const { buildMessage, parseDays, pendingReminders, runReminders } = await import('./reminders');

const TODAY = '2026-06-15';

function user(id: number) {
	return db().prepare('SELECT id, name, reminders_enabled, reminder_days, remind_overdue FROM users WHERE id = ?').get(id) as Parameters<typeof pendingReminders>[0];
}

beforeEach(() => {
	deliver.mockReset();
	deliver.mockResolvedValue({ ok: true });
	// Start every test with nobody else's rows in the way.
	db().exec('DELETE FROM users; DELETE FROM vehicles;');
});

describe('parseDays', () => {
	it('keeps sensible, unique lead times in order', () => {
		expect(parseDays('30,14,7,1')).toEqual([1, 7, 14, 30]);
		expect(parseDays('7,7,abc,0,-3,400,60')).toEqual([7, 60]);
		expect(parseDays('')).toEqual([]);
	});
});

describe('pendingReminders', () => {
	it('sends only the tightest lead time crossed, not a burst', () => {
		const u = addUser();
		const v = addVehicle(u);
		addItem(v, 'insurance', { due_date: '2026-06-20' }); // 5 days
		const p = pendingReminders(user(u), TODAY);
		expect(p).toHaveLength(1);
		expect(p[0]).toMatchObject({ threshold: '7', dueKey: 'd:2026-06-20', kind: 'date', source: 'vehicle' });
	});

	it('says nothing outside the lead times', () => {
		const u = addUser();
		addItem(addVehicle(u), 'insurance', { due_date: '2026-08-01' }); // 47 days
		expect(pendingReminders(user(u), TODAY)).toEqual([]);
	});

	it('reminds about overdue items only if the user wants that', () => {
		const keen = addUser();
		addItem(addVehicle(keen), 'mot', { due_date: '2026-06-01' });
		expect(pendingReminders(user(keen), TODAY).map((p) => p.threshold)).toEqual(['overdue']);

		const quiet = addUser({ remind_overdue: 0 });
		addItem(addVehicle(quiet), 'mot', { due_date: '2026-06-01' });
		expect(pendingReminders(user(quiet), TODAY)).toEqual([]);
	});

	it('reminds by mileage', () => {
		const u = addUser();
		const v = addVehicle(u, { mileage: 19_500 });
		addItem(v, 'service', { due_mileage: 20_000 });
		expect(pendingReminders(user(u), TODAY)[0]).toMatchObject({ threshold: 'miles-soon', dueKey: 'm:20000', kind: 'miles' });
	});

	it('leaves out archived vehicles and other people’s vehicles', () => {
		const u = addUser();
		addItem(addVehicle(u, { archived: 1 }), 'tax', { due_date: '2026-06-16' });
		addItem(addVehicle(addUser()), 'tax', { due_date: '2026-06-16' });
		expect(pendingReminders(user(u), TODAY)).toEqual([]);
	});

	it('includes driver renewals under the person’s name', () => {
		const u = addUser();
		addDriverItem(u, 'Sam', 'photocard', '2026-06-29'); // 14 days
		const p = pendingReminders(user(u), TODAY);
		expect(p).toHaveLength(1);
		expect(p[0]).toMatchObject({ source: 'driver', threshold: '14' });
		expect(p[0].item.registration).toBe('Sam');
		expect(p[0].item.label).toBe('Licence photocard');
	});

	it('lists open MOT advisories with the MOT reminder', () => {
		const u = addUser();
		const v = addVehicle(u);
		addItem(v, 'mot', { due_date: '2026-06-20' });
		db().prepare('INSERT INTO mot_advisories (vehicle_id, text) VALUES (?, ?)').run(v, 'Tyre worn close to legal limit');
		expect(pendingReminders(user(u), TODAY)[0].advisories).toEqual(['Tyre worn close to legal limit']);
	});

	it('puts the most urgent first', () => {
		const u = addUser();
		const v = addVehicle(u);
		addItem(v, 'insurance', { due_date: '2026-06-29' });
		addItem(v, 'tax', { due_date: '2026-06-10' });
		addItem(v, 'mot', { due_date: '2026-06-16' });
		expect(pendingReminders(user(u), TODAY).map((p) => p.item.type)).toEqual(['tax', 'mot', 'insurance']);
	});
});

describe('runReminders', () => {
	it('sends once, then not again for the same threshold', async () => {
		const u = addUser();
		addChannel(u);
		addItem(addVehicle(u), 'insurance', { due_date: '2026-06-20' });
		addDriverItem(u, 'Sam', 'cpc', '2026-06-20');

		expect(await runReminders(TODAY)).toMatchObject({ users: 1, reminders: 2, delivered: 1, failed: 0 });
		expect(await runReminders(TODAY)).toMatchObject({ users: 0, reminders: 0 });
		expect(deliver).toHaveBeenCalledTimes(1);
	});

	it('sends again at the next threshold', async () => {
		const u = addUser();
		addChannel(u);
		addItem(addVehicle(u), 'insurance', { due_date: '2026-06-20' });
		await runReminders(TODAY); // 7 days
		expect(pendingReminders(user(u), '2026-06-19').map((p) => p.threshold)).toEqual(['1']);
	});

	it('starts afresh when the due date moves (e.g. after renewing)', async () => {
		const u = addUser();
		addChannel(u);
		const item = addItem(addVehicle(u), 'insurance', { due_date: '2026-06-20' });
		await runReminders(TODAY);
		db().prepare('UPDATE due_items SET due_date = ? WHERE id = ?').run('2026-06-21', item);
		expect(pendingReminders(user(u), TODAY)).toHaveLength(1);
	});

	it('retries next time if every channel failed', async () => {
		deliver.mockResolvedValue({ ok: false, error: 'down' });
		const u = addUser();
		addChannel(u);
		addItem(addVehicle(u), 'tax', { due_date: '2026-06-16' });
		expect(await runReminders(TODAY)).toMatchObject({ delivered: 0, failed: 1 });
		expect(pendingReminders(user(u), TODAY)).toHaveLength(1);
	});

	it('keeps reminders for later if the user has no channels yet', async () => {
		const u = addUser();
		addItem(addVehicle(u), 'tax', { due_date: '2026-06-16' });
		await runReminders(TODAY);
		expect(deliver).not.toHaveBeenCalled();
		expect(pendingReminders(user(u), TODAY)).toHaveLength(1);
	});

	it('skips users who turned reminders off', async () => {
		const u = addUser();
		addChannel(u);
		addItem(addVehicle(u), 'tax', { due_date: '2026-06-16' });
		db().prepare('UPDATE users SET reminders_enabled = 0 WHERE id = ?').run(u);
		expect(await runReminders(TODAY)).toMatchObject({ users: 0 });
	});
});

describe('buildMessage', () => {
	it('titles a single reminder by registration', () => {
		const u = addUser();
		addItem(addVehicle(u, { registration: 'AB12CDE' }), 'mot', { due_date: '2026-06-16' });
		const m = buildMessage(pendingReminders(user(u), TODAY), 'https://glovebox.example/');
		expect(m.title).toBe('AB12CDE: MOT due in 1 day');
		expect(m.url).toBe('https://glovebox.example/');
		expect(m.urgent).toBe(true);
		expect(m.text).toContain('AB12CDE: MOT, due');
	});

	it('counts several, and escapes what people typed', () => {
		const u = addUser();
		const v = addVehicle(u, { registration: '<b>X</b>' });
		addItem(v, 'tax', { due_date: '2026-07-10' });
		addItem(v, 'insurance', { due_date: '2026-07-12' });
		const m = buildMessage(pendingReminders(user(u), TODAY), null);
		expect(m.title).toBe('Glovebox: 2 things need attention');
		expect(m.urgent).toBe(false);
		expect(m.html).not.toContain('<b>X</b>');
		expect(m.html).toContain('&lt;b&gt;X&lt;/b&gt;');
		expect(m.url).toBeNull();
	});
});
