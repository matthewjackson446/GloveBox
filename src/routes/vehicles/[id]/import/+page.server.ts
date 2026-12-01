import { fail, redirect } from '@sveltejs/kit';
import { applyImport, planImport, type DateOrder, type GenericKind, type InputFile } from '#lib/server/lubelogger.js';
import { requireVehicle } from '#lib/server/vehicles.js';
import type { Actions, PageServerLoad } from './$types';

const MAX_BYTES = 5 * 1024 * 1024;
const KINDS: GenericKind[] = ['service', 'repair', 'upgrade'];

export const load: PageServerLoad = ({ params, locals }) => ({
	vehicle: requireVehicle(params.id, locals.user, 'editor')
});

/** The uploaded CSVs and the choices made on the preview. */
async function read(request: Request) {
	const fd = await request.formData();
	const uploads = fd.getAll('files').filter((f): f is File => f instanceof File && f.size > 0);
	if (!uploads.length) return { error: 'Choose one or more CSV files exported from LubeLogger.' };
	if (uploads.reduce((n, f) => n + f.size, 0) > MAX_BYTES) return { error: 'That’s more than 5 MB of CSV. Import a few files at a time.' };
	const files: InputFile[] = await Promise.all(
		uploads.map(async (f, i) => ({
			name: f.name.slice(0, 120),
			text: await f.text(),
			kind: KINDS.find((k) => k === fd.get(`kind_${i}`)) ?? 'service'
		}))
	);
	const dateOrder: DateOrder = fd.get('dateOrder') === 'mdy' ? 'mdy' : 'dmy';
	const units = fd.get('units') === 'km' ? ('km' as const) : ('miles' as const);
	return { files, opts: { dateOrder, units } };
}

export const actions: Actions = {
	preview: async ({ params, locals, request }) => {
		requireVehicle(params.id, locals.user, 'editor');
		const input = await read(request);
		if (input.error) return fail(400, { error: input.error });
		const plan = planImport(input.files!, input.opts!);
		return {
			preview: {
				files: plan.files,
				records: plan.records.length,
				readings: plan.readings.length,
				sample: [...plan.records].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6)
			}
		};
	},

	import: async ({ params, locals, request }) => {
		const vehicle = requireVehicle(params.id, locals.user, 'editor');
		const input = await read(request);
		if (input.error) return fail(400, { error: input.error });
		const plan = planImport(input.files!, input.opts!);
		if (!plan.records.length && !plan.readings.length) return fail(400, { error: 'There’s nothing in these files that Glovebox can import.' });
		const r = applyImport(vehicle.id, locals.user!.id, plan);
		redirect(303, `/vehicles/${vehicle.id}?imported=${r.records}.${r.readings}.${r.duplicates}#history`);
	}
};
