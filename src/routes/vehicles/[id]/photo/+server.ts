import { error } from '@sveltejs/kit';
import { readFile } from 'node:fs/promises';
import { documentPath, getDocument } from '#lib/server/documents.js';
import { requireVehicle } from '#lib/server/vehicles.js';
import type { RequestHandler } from './$types';

/**
 * The vehicle's photo, for anyone who can view the vehicle. The URL carries the document id
 * (?v=12), so it can be cached by this browser: a new photo gets a new URL.
 */
export const GET: RequestHandler = async ({ params, locals }) => {
	const vehicle = requireVehicle(params.id, locals.user);
	const doc = vehicle.photo_document_id ? getDocument(vehicle.id, vehicle.photo_document_id) : undefined;
	if (!doc) error(404, 'This vehicle has no photo');

	let body: Buffer;
	try {
		body = await readFile(documentPath(doc));
	} catch {
		error(404, 'The photo is missing from the server.');
	}
	return new Response(new Uint8Array(body), {
		headers: {
			'Content-Type': doc.mime,
			'Content-Length': String(body.length),
			'Cache-Control': 'private, max-age=86400'
		}
	});
};
