import { db } from './db';
import { getDocument, saveDocument } from './documents';

/** Browsers can show these; HEIC can be stored as a document but not used as the photo. */
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
export const PHOTO_ACCEPT = PHOTO_TYPES.join(',');

/** Use one of the vehicle's documents as its photo. */
export function setPhoto(vehicleId: number, docId: number): string | null {
	const doc = getDocument(vehicleId, docId);
	if (!doc) return 'That document isn’t on this vehicle.';
	if (!PHOTO_TYPES.includes(doc.mime)) return 'Only JPG, PNG, WebP and GIF photos can be the vehicle’s photo.';
	db().prepare(`UPDATE vehicles SET photo_document_id = ?, updated_at = datetime('now') WHERE id = ?`).run(doc.id, vehicleId);
	return null;
}

/** Upload a new photo (kept with the vehicle's documents) and use it. */
export async function uploadPhoto(vehicleId: number, userId: number, file: File): Promise<string | null> {
	const r = await saveDocument(vehicleId, userId, file, { title: 'Vehicle photo', itemId: null, recordId: null });
	if (r.error) return r.error;
	const err = setPhoto(vehicleId, r.id!);
	if (err) db().prepare('DELETE FROM documents WHERE id = ?').run(r.id); // e.g. a HEIC: don't keep it as a stray document
	return err;
}

/** Stop using a photo. The document itself is kept. */
export function clearPhoto(vehicleId: number) {
	db().prepare(`UPDATE vehicles SET photo_document_id = NULL, updated_at = datetime('now') WHERE id = ?`).run(vehicleId);
}

export function setStockPhoto(vehicleId: number, on: boolean) {
	db().prepare(`UPDATE vehicles SET stock_photo = ?, updated_at = datetime('now') WHERE id = ?`).run(on ? 1 : 0, vehicleId);
}
