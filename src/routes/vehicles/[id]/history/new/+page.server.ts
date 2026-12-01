import { fail, redirect } from '@sveltejs/kit';
import { date, int, values } from '#lib/server/form.js';
import { ACCEPT, saveDocument } from '#lib/server/documents.js';
import { createRecord, lastServices, readRecordForm, rollServiceOn } from '#lib/server/history.js';
import { listItems, requireVehicle } from '#lib/server/vehicles.js';
import { db } from '#lib/server/db.js';
import { todayISO } from '#lib/status.js';
import type { DueItem } from '#lib/types.js';
import type { Actions, PageServerLoad } from './$types';

/** The vehicle's service item named by ?service=, if it is one. */
function serviceItem(vehicleId: number, id: string | null): DueItem | null {
	const n = Number(id);
	return (id && listItems([vehicleId]).find((i) => i.id === n && i.type === 'service')) || null;
}

export const load: PageServerLoad = ({ params, locals, url }) => {
	const vehicle = requireVehicle(params.id, locals.user, 'editor');
	const item = serviceItem(vehicle.id, url.searchParams.get('service'));
	return {
		vehicle,
		accept: ACCEPT,
		// "Log it" on a due service: fill in what we know, and offer to move the service on.
		service: item ? { item, last: lastServices([vehicle.id])[vehicle.id] ?? null } : null,
		prefill: item
			? {
					kind: 'service',
					date: todayISO(),
					title: item.label || 'Service',
					mileage: vehicle.mileage != null ? String(vehicle.mileage) : '',
					garage: item.provider ?? '',
					cost: item.cost != null ? String(item.cost) : '',
					roll_on: '1'
				}
			: null
	};
};

export const actions: Actions = {
	default: async ({ params, locals, request }) => {
		const vehicle = requireVehicle(params.id, locals.user, 'editor');
		const fd = await request.formData();
		const { data, error } = readRecordForm(fd);
		if (error) return fail(400, { error, values: values(fd) });

		// Moving the service on: check the new due date/mileage before saving anything.
		const item = serviceItem(vehicle.id, fd.get('service_item') as string | null);
		const rollOn = item && fd.get('roll_on') === '1';
		const next = { due_date: date(fd, 'next_due_date'), due_mileage: int(fd, 'next_due_mileage'), garage: data.garage };
		if (rollOn) {
			if (!next.due_date && next.due_mileage == null)
				return fail(400, { error: 'Enter when the next service is due, or untick “Move the next service on”.', values: values(fd) });
			if (next.due_date && next.due_date <= data.date)
				return fail(400, { error: 'The next service must be after this one.', values: values(fd) });
			if (next.due_mileage != null && data.mileage != null && next.due_mileage <= data.mileage)
				return fail(400, { error: 'The next service’s mileage must be more than this one’s.', values: values(fd) });
		}

		const file = fd.get('file');
		const hasFile = file instanceof File && file.size > 0;
		const recordId = db().transaction(() => {
			const id = createRecord(vehicle.id, locals.user!.id, data);
			if (rollOn) rollServiceOn(vehicle.id, item.id, next);
			return id;
		})();
		if (hasFile) {
			const saved = await saveDocument(vehicle.id, locals.user!.id, file, {
				title: `${data.title} receipt`,
				itemId: null,
				recordId
			});
			// The record is saved either way; send them to it so they can retry the upload.
			if (saved.error) redirect(303, `/vehicles/${vehicle.id}/history/${recordId}?uploadError=${encodeURIComponent(saved.error)}`);
		}
		redirect(303, `/vehicles/${vehicle.id}${rollOn ? '#renewals' : '#history'}`);
	}
};
