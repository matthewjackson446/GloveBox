/**
 * What picture to show for a vehicle: your own photo, else a stock photo of the model
 * (bundled with the app, see scripts/stock-images), else an outline in the vehicle's colour.
 */
import stock from './stock-images.json';
import type { Vehicle } from './types';

export interface StockCredit {
	author: string;
	licence: string;
	licenceUrl: string | null;
	source: string;
}

export type Picture =
	| { kind: 'photo'; src: string }
	| { kind: 'stock'; src: string; model: string; credit: StockCredit }
	| { kind: 'outline' };

interface StockPhoto extends StockCredit {
	make: string;
	models: string[];
	pattern: string | null;
	wiki: string;
	file: string;
}

const PHOTOS = (stock as { photos: StockPhoto[] }).photos;

/** "MERCEDES-BENZ" → "mercedesbenz", "Citroën" → "citroen". */
const key = (s: string) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const words = (s: string) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().split(/[^a-z0-9.+!]+/).filter(Boolean);

/** Model names match on whole words: "Golf GTI" matches "Golf", "Golfer" doesn't; "Range Rover Sport" beats "Range Rover". */
function modelScore(model: string, candidate: string): number {
	const have = words(model);
	const want = words(candidate);
	if (!want.length || want.length > have.length) return 0;
	return want.every((w, i) => w === have[i]) ? want.length : 0;
}

/** The best stock photo for a make and model, or null. */
export function stockPhotoFor(make: string | null, model: string | null): StockPhoto | null {
	if (!make || !model) return null;
	const m = key(make);
	let best: StockPhoto | null = null;
	let bestScore = 0;
	for (const p of PHOTOS) {
		if (key(p.make) !== m) continue;
		let score = Math.max(0, ...p.models.map((c) => modelScore(model, c)));
		if (!score && p.pattern && new RegExp(p.pattern, 'i').test(model.trim())) score = 0.5;
		if (score > bestScore) [best, bestScore] = [p, score];
	}
	return best;
}

export function vehiclePicture(v: Pick<Vehicle, 'id' | 'make' | 'model' | 'photo_document_id' | 'stock_photo'>): Picture {
	if (v.photo_document_id) return { kind: 'photo', src: `/vehicles/${v.id}/photo?v=${v.photo_document_id}` };
	const s = v.stock_photo ? stockPhotoFor(v.make, v.model) : null;
	if (s) {
		const { author, licence, licenceUrl, source } = s;
		return { kind: 'stock', src: `/stock/${s.file}`, model: `${s.make} ${s.models[0]}`, credit: { author, licence, licenceUrl, source } };
	}
	return { kind: 'outline' };
}
