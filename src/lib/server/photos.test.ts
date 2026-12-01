import { describe, expect, it } from 'vitest';
import { db } from './db';
import { clearPhoto, setPhoto, setStockPhoto } from './photos';
import { deleteDocument } from './documents';
import { addUser, addVehicle } from '../../test/fixtures';

function addDoc(vehicleId: number, mime: string): number {
	const r = db()
		.prepare(
			`INSERT INTO documents (vehicle_id, title, filename, stored_name, mime, size) VALUES (?, 'Doc', 'doc', ?, ?, 1)`
		)
		.run(vehicleId, `${crypto.randomUUID()}.bin`, mime);
	return Number(r.lastInsertRowid);
}

const photoOf = (vehicleId: number) =>
	(db().prepare('SELECT photo_document_id, stock_photo FROM vehicles WHERE id = ?').get(vehicleId) as { photo_document_id: number | null; stock_photo: number });

describe('vehicle photos', () => {
	it('uses a photo from the vehicle’s documents', () => {
		const v = addVehicle(addUser());
		const doc = addDoc(v, 'image/jpeg');
		expect(setPhoto(v, doc)).toBeNull();
		expect(photoOf(v).photo_document_id).toBe(doc);
		clearPhoto(v);
		expect(photoOf(v).photo_document_id).toBeNull();
	});

	it('refuses PDFs, HEIC and other vehicles’ documents', () => {
		const u = addUser();
		const v = addVehicle(u);
		const other = addVehicle(u, { registration: 'ZZ99ZZZ' });
		expect(setPhoto(v, addDoc(v, 'application/pdf'))).toMatch(/Only JPG/);
		expect(setPhoto(v, addDoc(v, 'image/heic'))).toMatch(/Only JPG/);
		expect(setPhoto(v, addDoc(other, 'image/jpeg'))).toMatch(/isn’t on this vehicle/);
		expect(photoOf(v).photo_document_id).toBeNull();
	});

	it('drops the photo when its document is deleted', async () => {
		const v = addVehicle(addUser());
		const doc = addDoc(v, 'image/png');
		setPhoto(v, doc);
		await deleteDocument(v, doc);
		expect(photoOf(v).photo_document_id).toBeNull();
	});

	it('turns the stock photo off and on', () => {
		const v = addVehicle(addUser());
		expect(photoOf(v).stock_photo).toBe(1);
		setStockPhoto(v, false);
		expect(photoOf(v).stock_photo).toBe(0);
		setStockPhoto(v, true);
		expect(photoOf(v).stock_photo).toBe(1);
	});
});
