import { describe, expect, it, vi } from 'vitest';

vi.mock('./stock-images.json', () => ({
	default: {
		photos: [
			{ make: 'Volkswagen', models: ['Golf'], pattern: null, wiki: 'Volkswagen Golf', file: 'volkswagen-golf.jpg', author: 'A', licence: 'CC BY-SA 4.0', licenceUrl: 'https://l', source: 'https://s' },
			{ make: 'Land Rover', models: ['Range Rover'], pattern: null, wiki: 'Range Rover', file: 'range-rover.jpg', author: 'B', licence: 'CC BY 2.0', licenceUrl: null, source: 'https://s' },
			{ make: 'Land Rover', models: ['Range Rover Sport'], pattern: null, wiki: 'Range Rover Sport', file: 'range-rover-sport.jpg', author: 'C', licence: 'CC0', licenceUrl: null, source: 'https://s' },
			{ make: 'BMW', models: ['3 Series'], pattern: '^3\\d\\d', wiki: 'BMW 3 Series', file: 'bmw-3-series.jpg', author: 'D', licence: 'CC BY-SA 3.0', licenceUrl: null, source: 'https://s' },
			{ make: 'Citroen', models: ['C3'], pattern: null, wiki: 'Citroën C3', file: 'citroen-c3.jpg', author: 'E', licence: 'CC BY-SA 4.0', licenceUrl: null, source: 'https://s' },
			{ make: 'Mercedes-Benz', models: ['A-Class'], pattern: '^A ?\\d{3}', wiki: 'Mercedes-Benz A-Class', file: 'mercedes-benz-a-class.jpg', author: 'F', licence: 'CC BY-SA 4.0', licenceUrl: null, source: 'https://s' }
		]
	}
}));

const { stockPhotoFor, vehiclePicture } = await import('./pictures');
const { paint } = await import('./paint');

const wiki = (make: string | null, model: string | null) => stockPhotoFor(make, model)?.wiki ?? null;

describe('stockPhotoFor', () => {
	it('matches on make and the start of the model, ignoring case', () => {
		expect(wiki('VOLKSWAGEN', 'GOLF GTI')).toBe('Volkswagen Golf');
		expect(wiki('Volkswagen', 'Golf')).toBe('Volkswagen Golf');
	});

	it('matches whole words only', () => {
		expect(wiki('Volkswagen', 'Golfer')).toBeNull();
		expect(wiki('Citroen', 'C3 Aircross')).toBe('Citroën C3');
		expect(wiki('Citroen', 'C30')).toBeNull();
	});

	it('prefers the longest match', () => {
		expect(wiki('Land Rover', 'Range Rover Sport HSE')).toBe('Range Rover Sport');
		expect(wiki('LAND ROVER', 'RANGE ROVER VOGUE')).toBe('Range Rover');
	});

	it('ignores punctuation and accents in the make', () => {
		expect(wiki('MERCEDES-BENZ', 'A-Class')).toBe('Mercedes-Benz A-Class');
		expect(wiki('Mercedes Benz', 'A 180 SPORT')).toBe('Mercedes-Benz A-Class');
		expect(wiki('Citroën', 'C3')).toBe('Citroën C3');
	});

	it('uses patterns for names like "320D M SPORT"', () => {
		expect(wiki('BMW', '320D M SPORT')).toBe('BMW 3 Series');
		expect(wiki('BMW', '3 Series')).toBe('BMW 3 Series');
		expect(wiki('BMW', 'X5')).toBeNull();
	});

	it('needs both a make and a model', () => {
		expect(wiki('Volkswagen', null)).toBeNull();
		expect(wiki(null, 'Golf')).toBeNull();
		expect(wiki('Ford', 'Golf')).toBeNull();
	});
});

describe('vehiclePicture', () => {
	const v = { id: 7, make: 'Volkswagen', model: 'Golf', photo_document_id: null, stock_photo: 1 };

	it('prefers your own photo', () => {
		expect(vehiclePicture({ ...v, photo_document_id: 12 })).toEqual({ kind: 'photo', src: '/vehicles/7/photo?v=12' });
	});

	it('falls back to a credited stock photo', () => {
		expect(vehiclePicture(v)).toEqual({
			kind: 'stock',
			src: '/stock/volkswagen-golf.jpg',
			model: 'Volkswagen Golf',
			credit: { author: 'A', licence: 'CC BY-SA 4.0', licenceUrl: 'https://l', source: 'https://s' }
		});
	});

	it('shows the outline when the stock photo is turned off or there isn’t one', () => {
		expect(vehiclePicture({ ...v, stock_photo: 0 })).toEqual({ kind: 'outline' });
		expect(vehiclePicture({ ...v, model: 'Beetle' })).toEqual({ kind: 'outline' });
	});
});

describe('paint', () => {
	it('maps DVLA colours, including shades', () => {
		expect(paint('BLUE')).toBe('#2f5fb3');
		expect(paint('Dark Blue')).toBe('#2f5fb3');
		expect(paint('silver')).toBe('#c3c7cc');
		expect(paint('GREY')).toBe(paint('Gray'));
	});

	it('uses a neutral grey when it doesn’t know', () => {
		expect(paint(null)).toBe('#a1a1aa');
		expect(paint('MULTI-COLOUR')).toBe('#a1a1aa');
		expect(paint('Unicorn')).toBe('#a1a1aa');
	});
});
