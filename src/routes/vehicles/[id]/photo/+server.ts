import { error } from '@sveltejs/kit';
import { readFile } from 'node:fs/promises';
import { documentPath } from '#lib/server/documents.js';
import { getPhoto } from '#lib/server/photos.js';
import { requireVehicle } from '#lib/server/vehicles.js';
import type { RequestHandler } from './$types';

/**
 * One of the vehicle's gallery photos (?v=<photo id>; without it, the default), for anyone who can
 * view the vehicle. The browser keeps a copy but checks it each time: photo ids can be reused after
 * a delete, so the URL alone can't say it's the same photo. The ETag (its unique file name) can.
 */
export const GET: RequestHandler = async ({ params, locals, url, request }) => {
	const vehicle = requireVehicle(params.id, locals.user);
	const id = Number(url.searchParams.get('v') ?? vehicle.photo_document_id);
	const doc = id ? getPhoto(vehicle.id, id) : undefined;
	if (!doc) error(404, 'Photo not found');

	const etag = `"${doc.stored_name}"`;
	const cache = { ETag: etag, 'Cache-Control': 'private, no-cache' };
	if (request.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers: cache });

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
			...cache
		}
	});
};
