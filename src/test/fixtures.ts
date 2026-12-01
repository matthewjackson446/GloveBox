import { db } from '#lib/server/db.js';

/** Small helpers for putting rows in the test database. */

let n = 0;

export function addUser(fields: { reminder_days?: string; remind_overdue?: 0 | 1 } = {}): number {
	n++;
	const r = db()
		.prepare(
			`INSERT INTO users (email, name, password_hash, reminder_days, remind_overdue)
			 VALUES (?, ?, 'x', ?, ?)`
		)
		.run(`user${n}@example.test`, `User ${n}`, fields.reminder_days ?? '30,14,7,1', fields.remind_overdue ?? 1);
	return Number(r.lastInsertRowid);
}

export function addVehicle(
	userId: number,
	fields: { registration?: string; mileage?: number | null; archived?: 0 | 1; make?: string | null } = {}
): number {
	const conn = db();
	const r = conn
		.prepare('INSERT INTO vehicles (registration, mileage, archived, make) VALUES (?, ?, ?, ?)')
		.run(fields.registration ?? 'AB12CDE', fields.mileage ?? null, fields.archived ?? 0, fields.make ?? null);
	const id = Number(r.lastInsertRowid);
	conn.prepare(`INSERT INTO vehicle_users (vehicle_id, user_id, role) VALUES (?, ?, 'owner')`).run(id, userId);
	return id;
}

export function addItem(
	vehicleId: number,
	type: string,
	fields: { due_date?: string | null; due_mileage?: number | null } = {}
): number {
	const r = db()
		.prepare('INSERT INTO due_items (vehicle_id, type, due_date, due_mileage) VALUES (?, ?, ?, ?)')
		.run(vehicleId, type, fields.due_date ?? null, fields.due_mileage ?? null);
	return Number(r.lastInsertRowid);
}

export function addDriverItem(userId: number, name: string, type: string, due_date: string): number {
	const conn = db();
	const d = conn.prepare('INSERT INTO drivers (user_id, name) VALUES (?, ?)').run(userId, name);
	const r = conn
		.prepare('INSERT INTO driver_items (driver_id, type, due_date) VALUES (?, ?, ?)')
		.run(d.lastInsertRowid, type, due_date);
	return Number(r.lastInsertRowid);
}

export function addChannel(userId: number): number {
	const r = db()
		.prepare(`INSERT INTO notification_channels (user_id, type, name, config) VALUES (?, 'ntfy', 'Phone', '{}')`)
		.run(userId);
	return Number(r.lastInsertRowid);
}
