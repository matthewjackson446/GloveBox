import Database from 'better-sqlite3';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { migrations } from './migrations';

/** Open the app's database in a new data directory, with a fresh copy of the db module. */
async function openIn(dir: string) {
	process.env.DATA_DIR = dir;
	vi.resetModules();
	const { db } = await import('./db');
	return db();
}

const newDir = () => mkdtempSync(join(tmpdir(), 'glovebox-migrate-'));
const log = vi.spyOn(console, 'log').mockImplementation(() => {});

afterEach(() => log.mockClear());

describe('migrations', () => {
	it('build a new database up to the latest version', async () => {
		const conn = await openIn(newDir());
		expect(conn.pragma('user_version', { simple: true })).toBe(migrations.length);
		const tables = (conn.prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`).all() as { name: string }[]).map((t) => t.name);
		expect(tables).toEqual(expect.arrayContaining(['users', 'vehicles', 'due_items', 'reminder_log', 'mot_advisories', 'drivers', 'driver_items', 'driver_reminder_log']));
		expect(conn.pragma('foreign_keys', { simple: true })).toBe(1);
		conn.close();
	});

	it('upgrade a database from every earlier version, keeping its data', async () => {
		for (let from = 1; from < migrations.length; from++) {
			const dir = newDir();
			const old = new Database(join(dir, 'glovebox.db'));
			for (let v = 0; v < from; v++) old.exec(migrations[v]);
			old.pragma(`user_version = ${from}`);
			old.prepare(`INSERT INTO users (email, name, password_hash) VALUES ('a@example.test', 'A', 'x')`).run();
			old.prepare(`INSERT INTO vehicles (registration) VALUES ('AB12CDE')`).run();
			old.close();

			const conn = await openIn(dir);
			expect(conn.pragma('user_version', { simple: true }), `from v${from}`).toBe(migrations.length);
			expect(conn.prepare('SELECT registration FROM vehicles').get()).toEqual({ registration: 'AB12CDE' });
			expect(conn.prepare('SELECT email FROM users').get()).toEqual({ email: 'a@example.test' });
			conn.close();
		}
	}, 30_000); // one fresh database per schema version: slower than the rest, especially alongside other test files

	it('refuse a database from a newer Glovebox', async () => {
		const dir = newDir();
		const future = new Database(join(dir, 'glovebox.db'));
		future.pragma(`user_version = ${migrations.length + 1}`);
		future.close();
		await expect(openIn(dir)).rejects.toThrow(/newer than this version of Glovebox/);
	});
});
