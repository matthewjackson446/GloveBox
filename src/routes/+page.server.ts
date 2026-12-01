import { archivedCount, listItems, listVehicles } from '#lib/server/vehicles.js';
import { lastServices } from '#lib/server/history.js';
import { openAdvisories } from '#lib/server/advisories.js';
import { listDrivers } from '#lib/server/drivers.js';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	const vehicles = listVehicles(locals.user!.id);
	const ids = vehicles.map((v) => v.id);
	return {
		vehicles,
		items: listItems(ids),
		lastServices: lastServices(ids),
		advisories: openAdvisories(ids),
		drivers: listDrivers(locals.user!.id),
		archived: archivedCount(locals.user!.id)
	};
};
