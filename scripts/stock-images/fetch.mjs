#!/usr/bin/env node
/**
 * Fetches a freely licensed stock photo for each vehicle in models.json and saves it in the repo,
 * so Glovebox can show a picture of a vehicle's model without calling anything at runtime.
 *
 * For each entry: take the lead image of its English Wikipedia article, look it up on Wikimedia
 * Commons, and keep it only if it's a photo under a licence that allows reuse with credit
 * (CC0, public domain, CC BY, CC BY-SA). Images held only on Wikipedia under fair use are skipped.
 *
 * Writes:
 *   static/stock/<slug>.jpg|png    480px wide
 *   src/lib/stock-images.json     matching rules plus each photo's author, licence and source
 *
 *   docs/stock-photo-credits.md   the same credits, readable
 *
 * Usage: npm run stock-images [-- --force]   (--force re-downloads photos that are already saved)
 *        npm run stock-images -- --credits   (only rebuild the credits page)
 */
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const outDir = join(root, 'static', 'stock');
const indexFile = join(root, 'src', 'lib', 'stock-images.json');
const { vehicles } = JSON.parse(readFileSync(join(root, 'scripts', 'stock-images', 'models.json'), 'utf8'));
const force = process.argv.includes('--force');

const WIDTH = 480;
// Wikimedia asks automated clients to identify themselves.
const HEADERS = { 'User-Agent': 'glovebox-stock-images/1.0 (self-hosted vehicle tracker; build-time image fetch)' };
const FREE = /^(cc0|cc-zero|public domain|pd\b|pd-|cc by(-sa)? \d(\.\d)?)/i;
const NOT_FREE = /\b(nc|nd)\b/i;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const slug = (s) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

async function api(host, params) {
	const url = `https://${host}/w/api.php?${new URLSearchParams({ format: 'json', formatversion: '2', ...params })}`;
	let status = 0;
	for (let attempt = 0; attempt < 6; attempt++) {
		const res = await fetch(url, { headers: HEADERS });
		if (res.ok) return res.json();
		status = res.status;
		if (status !== 429 && status < 500) throw new Error(`${host} HTTP ${status}`);
		// Rate limited: wait as long as asked, or back off 5s, 10s, 20s…
		const asked = Number(res.headers.get('retry-after'));
		await sleep(Number.isFinite(asked) && asked > 0 ? asked * 1000 : 5000 * 2 ** attempt);
	}
	throw new Error(`${host} kept failing (HTTP ${status})`);
}

/** Commons' metadata is HTML: "<a href=…>Jane Doe</a>" → "Jane Doe". */
function plain(html) {
	return (html ?? '')
		.replace(/<[^>]*>/g, ' ')
		.replace(/&amp;/g, '&')
		.replace(/&quot;/g, '"')
		.replace(/&#0?39;/g, "'")
		.replace(/&nbsp;/g, ' ')
		.replace(/&[a-z]+;/g, '')
		.replace(/\s+/g, ' ')
		.trim()
		.slice(0, 120);
}

async function photoFor(article) {
	const page = (await api('en.wikipedia.org', { action: 'query', prop: 'pageimages', piprop: 'name', redirects: '1', titles: article })).query?.pages?.[0];
	if (!page || page.missing) return { skip: 'no such article' };
	if (!page.pageimage) return { skip: 'article has no lead image' };

	const file = (
		await api('commons.wikimedia.org', {
			action: 'query',
			prop: 'imageinfo',
			iiprop: 'url|extmetadata|mime|size',
			iiurlwidth: String(WIDTH),
			titles: `File:${page.pageimage}`
		})
	).query?.pages?.[0];
	const info = file?.imageinfo?.[0];
	if (!info) return { skip: `lead image ${page.pageimage} isn't on Commons (probably fair use)` };
	if (!/^image\/(jpeg|png)$/.test(info.mime)) return { skip: `lead image is ${info.mime}, not a photo` };
	if (info.width < info.height) return { skip: 'lead image is portrait' };

	const meta = info.extmetadata ?? {};
	const licence = plain(meta.LicenseShortName?.value);
	if (!FREE.test(licence) || NOT_FREE.test(licence)) return { skip: `licence "${licence}" isn't free enough` };

	return {
		thumb: info.thumburl,
		ext: info.thumburl.toLowerCase().endsWith('.png') ? 'png' : 'jpg',
		credit: {
			author: plain(meta.Artist?.value) || 'Unknown author',
			licence,
			licenceUrl: meta.LicenseUrl?.value ?? null,
			source: info.descriptionurl
		}
	};
}

const isImage = (b) => (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) || b.subarray(1, 4).toString('latin1') === 'PNG';

if (process.argv.includes('--credits')) {
	// Only rebuild docs/stock-photo-credits.md from the saved index.
	writeCredits(JSON.parse(readFileSync(indexFile, 'utf8')).photos);
	process.exit(0);
}

mkdirSync(outDir, { recursive: true });
const previous = existsSync(indexFile) ? JSON.parse(readFileSync(indexFile, 'utf8')) : { photos: [] };
const photos = [];
const skipped = [];

for (const v of vehicles) {
	const name = slug(v.wiki);
	try {
		const old = previous.photos.find((p) => p.wiki === v.wiki);
		if (old && !force && existsSync(join(outDir, old.file))) {
			photos.push({ ...old, make: v.make, models: v.models, pattern: v.pattern ?? null });
			continue;
		}
		const found = await photoFor(v.wiki);
		if (found.skip) {
			skipped.push(`${v.wiki}: ${found.skip}`);
			continue;
		}
		const res = await fetch(found.thumb, { headers: HEADERS });
		const bytes = Buffer.from(await res.arrayBuffer());
		if (!res.ok || !isImage(bytes)) {
			skipped.push(`${v.wiki}: download failed (HTTP ${res.status})`);
			continue;
		}
		const fileName = `${name}.${found.ext}`;
		writeFileSync(join(outDir, fileName), bytes);
		photos.push({ make: v.make, models: v.models, pattern: v.pattern ?? null, wiki: v.wiki, file: fileName, ...found.credit });
		console.log(`✓ ${v.wiki} (${Math.round(bytes.length / 1024)} KB, ${found.credit.licence})`);
	} catch (e) {
		skipped.push(`${v.wiki}: ${e.message}`);
	}
	await sleep(1000); // be gentle with the APIs
}

// Remove photos that are no longer listed.
for (const p of previous.photos) {
	if (!photos.some((q) => q.file === p.file) && existsSync(join(outDir, p.file))) unlinkSync(join(outDir, p.file));
}

writeFileSync(
	indexFile,
	JSON.stringify({ $comment: 'Generated by scripts/stock-images/fetch.mjs. Do not edit by hand.', photos }, null, '\t') + '\n'
);
writeCredits(photos);
console.log(`\n${photos.length} photos saved, ${skipped.length} skipped`);
for (const s of skipped) console.log(`  – ${s}`);

/** A readable list of every photo's author and licence, kept in the repo alongside the images. */
function writeCredits(list) {
	const esc = (s) => String(s).replace(/\|/g, '\\|');
	const rows = [...list]
		.sort((a, b) => a.wiki.localeCompare(b.wiki))
		.map((p) => `| ${esc(p.wiki)} | \`static/stock/${p.file}\` | ${esc(p.author)} | ${p.licenceUrl ? `[${esc(p.licence)}](${p.licenceUrl})` : esc(p.licence)} | [Commons](${p.source}) |`);
	writeFileSync(
		join(root, 'docs', 'stock-photo-credits.md'),
		[
			'# Stock photo credits',
			'',
			'Glovebox shows these photos for a vehicle\'s model when you haven\'t added a photo of your own. They come from Wikimedia Commons and are used under the licences below; each one is credited in the app wherever it\'s shown. They have been resized to 480px wide. This list is generated by `npm run stock-images`.',
			'',
			'| Model | File | Author | Licence | Source |',
			'| --- | --- | --- | --- | --- |',
			...rows,
			''
		].join('\n')
	);
}
