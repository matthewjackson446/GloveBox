/**
 * Each vehicle's photo gallery. Photos are stored like documents (same folder, same table) but
 * flagged `gallery = 1` and listed apart. One of them is the default, `vehicles.photo_document_id`,
 * shown on the dashboard, the vehicle page and the sale pack cover. With no photos the vehicle shows
 * a stock photo of its model, or an outline.
 */
import type { DocumentRow } from '#lib/types.js';
import { db } from './db';
import { deleteDocument, getDocument, saveDocument } from './documents';

/** Browsers can show these. HEIC can be kept as a document but not as a photo. */
export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
export const PHOTO_ACCEPT = PHOTO_TYPES.join(',');
export const MAX_PHOTOS = 50;

export function listPhotos(vehicleId: number): DocumentRow[] {
	return db()
		.prepare(
			`SELECT d.id, d.vehicle_id, d.item_id, d.record_id, d.title, d.filename, d.mime, d.size, d.gallery, d.created_at
			 FROM documents d JOIN vehicles v ON v.id = d.vehicle_id
			 WHERE d.vehicle_id = ? AND d.gallery = 1
			 ORDER BY d.id = v.photo_document_id DESC, d.created_at DESC, d.id DESC`
		)
		.all(vehicleId) as DocumentRow[];
}

/** A gallery photo of this vehicle, or undefined. */
export function getPhoto(vehicleId: number, docId: number) {
	const doc = getDocument(vehicleId, docId);
	return doc && (doc as DocumentRow).gallery === 1 ? doc : undefined;
}

const defaultId = (vehicleId: number) =>
	(db().prepare('SELECT photo_document_id FROM vehicles WHERE id = ?').get(vehicleId) as { photo_document_id: number | null } | undefined)
		?.photo_document_id ?? null;

function setDefaultId(vehicleId: number, docId: number | null) {
	db().prepare(`UPDATE vehicles SET photo_document_id = ?, updated_at = datetime('now') WHERE id = ?`).run(docId, vehicleId);
}

/** Add photos to the gallery. The first becomes the default if there isn't one yet. */
export async function addPhotos(vehicleId: number, userId: number, files: File[]): Promise<{ added: number; errors: string[] }> {
	const room = MAX_PHOTOS - listPhotos(vehicleId).length;
	const errors: string[] = [];
	if (files.length > room) errors.push(`A vehicle can have up to ${MAX_PHOTOS} photos, so only ${Math.max(0, room)} were added.`);
	let added = 0;
	for (const file of files.slice(0, Math.max(0, room))) {
		if (!PHOTO_TYPES.includes(file.type) && !/\.(jpe?g|png|webp|gif)$/i.test(file.name)) {
			errors.push(`${file.name}: only JPG, PNG, WebP and GIF photos can go in the gallery.`);
			continue;
		}
		const r = await saveDocument(vehicleId, userId, file, { title: 'Vehicle photo', itemId: null, recordId: null });
		if (r.error) {
			errors.push(`${file.name}: ${r.error}`);
			continue;
		}
		const doc = getDocument(vehicleId, r.id!)!;
		if (!PHOTO_TYPES.includes(doc.mime)) {
			// e.g. a HEIC renamed .jpg: the bytes decide.
			await deleteDocument(vehicleId, doc.id);
			errors.push(`${file.name}: only JPG, PNG, WebP and GIF photos can go in the gallery.`);
			continue;
		}
		db().prepare('UPDATE documents SET gallery = 1 WHERE id = ?').run(doc.id);
		if (defaultId(vehicleId) === null) setDefaultId(vehicleId, doc.id);
		added++;
	}
	return { added, errors };
}

/** Make a gallery photo the one shown everywhere. */
export function setDefaultPhoto(vehicleId: number, docId: number): boolean {
	if (!getPhoto(vehicleId, docId)) return false;
	setDefaultId(vehicleId, docId);
	return true;
}

/** Delete a photo for good. If it was the default, the newest remaining photo takes over. */
export async function deletePhoto(vehicleId: number, docId: number) {
	if (!getPhoto(vehicleId, docId)) return;
	const wasDefault = defaultId(vehicleId) === docId;
	await deleteDocument(vehicleId, docId); // ON DELETE SET NULL clears the default
	if (wasDefault) setDefaultId(vehicleId, listPhotos(vehicleId)[0]?.id ?? null);
}

/** Move an image from the vehicle's documents into its gallery (for photos uploaded before there was one). */
export function moveToPhotos(vehicleId: number, docId: number): string | null {
	const doc = getDocument(vehicleId, docId);
	if (!doc) return 'That document isn’t on this vehicle.';
	if (!PHOTO_TYPES.includes(doc.mime)) return 'Only JPG, PNG, WebP and GIF photos can go in the gallery.';
	if (doc.item_id || doc.record_id) return 'That photo is attached to a renewal or a job, so it stays in the documents.';
	db().prepare('UPDATE documents SET gallery = 1 WHERE id = ?').run(doc.id);
	if (defaultId(vehicleId) === null) setDefaultId(vehicleId, doc.id);
	return null;
}

export function setStockPhoto(vehicleId: number, on: boolean) {
	db().prepare(`UPDATE vehicles SET stock_photo = ?, updated_at = datetime('now') WHERE id = ?`).run(on ? 1 : 0, vehicleId);
}
