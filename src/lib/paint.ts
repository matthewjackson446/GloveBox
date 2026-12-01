/** Paint colours for the vehicle outline shown when there's no photo. */

const words = (s: string) => s.toLowerCase().split(/[^a-z]+/).filter(Boolean);

/** DVLA's colour names → paint. */
const PAINT: Record<string, string> = {
	black: '#1f2125',
	white: '#f4f4f5',
	silver: '#c3c7cc',
	grey: '#7b818a',
	gray: '#7b818a',
	blue: '#2f5fb3',
	red: '#c62828',
	green: '#2e7d4f',
	yellow: '#f2c230',
	orange: '#e8772e',
	brown: '#6d4c35',
	beige: '#d8c8a8',
	gold: '#c9a54a',
	bronze: '#9c6b3c',
	cream: '#efe6cc',
	maroon: '#7a1f2b',
	purple: '#6a3d9a',
	pink: '#e07aa4',
	turquoise: '#2aa6a6'
};
const NEUTRAL = '#a1a1aa';

/** The paint for a colour like "Dark Blue" or "BLUE"; a neutral grey when unknown or multi-coloured. */
export function paint(colour: string | null): string {
	if (!colour) return NEUTRAL;
	const ws = words(colour);
	for (let i = ws.length - 1; i >= 0; i--) if (PAINT[ws[i]]) return PAINT[ws[i]];
	return NEUTRAL;
}
