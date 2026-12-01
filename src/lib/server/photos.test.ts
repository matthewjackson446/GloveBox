import { describe, expect, it } from 'vitest';
import { db } from './db';
import { addPhotos, deletePhoto, listPhotos, moveToPhotos, setDefaultPhoto, setStockPhoto } from './photos';
import { listDocuments } from './documents';
import { migrations } from './migrations';
import { addItem, addUser, addVehicle } from '../../test/fixtures';

const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0]);
const PDF = new TextEncoder().encode('%PDF-1.4 fake pdf body');
const jpeg = (name = 'car.jpg') => new File([JPEG], name, { type: 'image/jpeg' });

const vehicleRow = (id: number) =>
	db().prepare('SELECT photo_document_id, stock_photo FROM vehicles WHERE id = ?').get(id) as { photo_document_id: number | null; stock_photo: number };

function addDoc(vehicleId: number, mime: string, fields: { itemId?: number } = {}): number {
	const r = db()
		.prepare(`INSERT INTO documents (vehicle_id, item_id, title, filename, stored_name, mime, size) VALUES (?, ?, 'Doc', 'doc', ?, ?, 1)`)
		.run(vehicleId, fields.itemId ?? null, `${crypto.randomUUID()}.bin`, mime);
	return Number(r.lastInsertRowid);
}

describe('photo gallery', () => {
	it('adds photos, makes the first the default, and keeps them out of the documents', async () => {
		const v = addVehicle(addUser());
		expect(await addPhotos(v, 1, [jpeg('a.jpg'), jpeg('b.jpg')])).toEqual({ added: 2, errors: [] });
		const photos = listPhotos(v);
		expect(photos).toHaveLength(2);
		expect(vehicleRow(v).photo_document_id).toBe(photos[0].id); // the default comes first
		expect(listDocuments(v)).toEqual([]);
		expect(listDocuments(v, { photos: true })).toHaveLength(2);
	});

	it('refuses PDFs, whatever they’re called', async () => {
		const v = addVehicle(addUser());
		const r = await addPhotos(v, 1, [new File([PDF], 'sneaky.jpg', { type: 'image/jpeg' })]);
		expect(r.added).toBe(0);
		expect(r.errors[0]).toMatch(/only JPG, PNG, WebP and GIF/);
		expect(db().prepare('SELECT count(*) AS n FROM documents WHERE vehicle_id = ?').get(v)).toEqual({ n: 0 });
	});

	it('changes the default, and only to this vehicle’s photos', async () => {
		const u = addUser();
		const v = addVehicle(u);
		const other = addVehicle(u, { registration: 'ZZ99ZZZ' });
		await addPhotos(v, 1, [jpeg(), jpeg()]);
		await addPhotos(other, 1, [jpeg()]);
		const [first, second] = listPhotos(v);
		expect(setDefaultPhoto(v, second.id)).toBe(true);
		expect(vehicleRow(v).photo_document_id).toBe(second.id);
		expect(listPhotos(v)[0].id).toBe(second.id);
		expect(setDefaultPhoto(v, listPhotos(other)[0].id)).toBe(false);
		expect(setDefaultPhoto(v, first.id)).toBe(true);
	});

	it('deleting the default hands over to the newest other photo, then to none', async () => {
		const v = addVehicle(addUser());
		await addPhotos(v, 1, [jpeg('old.jpg')]);
		await addPhotos(v, 1, [jpeg('new.jpg')]);
		const [def, newer] = listPhotos(v);
		await deletePhoto(v, def.id);
		expect(vehicleRow(v).photo_document_id).toBe(newer.id);
		await deletePhoto(v, newer.id);
		expect(vehicleRow(v).photo_document_id).toBeNull();
		expect(listPhotos(v)).toEqual([]);
	});

	it('moves a loose photo from the documents, but not receipts or PDFs', () => {
		const v = addVehicle(addUser());
		const loose = addDoc(v, 'image/png');
		const receipt = addDoc(v, 'image/jpeg', { itemId: addItem(v, 'insurance') });
		expect(moveToPhotos(v, addDoc(v, 'application/pdf'))).toMatch(/Only JPG/);
		expect(moveToPhotos(v, receipt)).toMatch(/attached to a renewal or a job/);
		expect(moveToPhotos(v, loose)).toBeNull();
		expect(vehicleRow(v).photo_document_id).toBe(loose);
		expect(listPhotos(v).map((p) => p.id)).toEqual([loose]);
	});

	it('turns the stock photo off and on', () => {
		const v = addVehicle(addUser());
		setStockPhoto(v, false);
		expect(vehicleRow(v).stock_photo).toBe(0);
		setStockPhoto(v, true);
		expect(vehicleRow(v).stock_photo).toBe(1);
	});
});

describe('migration 12', () => {
	it('moves photos in use, and loose "Vehicle photo" uploads, into the gallery', () => {
		const sql = migrations[11];
		expect(sql).toMatch(/ADD COLUMN gallery/);
		// The migration already ran on this database; check what it would select on fresh rows.
		const v = addVehicle(addUser());
		const inUse = addDoc(v, 'image/jpeg');
		db().prepare('UPDATE vehicles SET photo_document_id = ? WHERE id = ?').run(inUse, v);
		const named = addDoc(v, 'image/png');
		db().prepare(`UPDATE documents SET title = 'Vehicle photo' WHERE id = ?`).run(named);
		const receipt = addDoc(v, 'image/jpeg');
		db().exec(sql.replace(/ALTER TABLE documents ADD COLUMN gallery INTEGER NOT NULL DEFAULT 0;/, ''));
		const gallery = (id: number) => (db().prepare('SELECT gallery FROM documents WHERE id = ?').get(id) as { gallery: number }).gallery;
		expect([gallery(inUse), gallery(named), gallery(receipt)]).toEqual([1, 1, 0]);
	});
});
