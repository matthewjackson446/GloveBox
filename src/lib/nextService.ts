import { daysBetween } from './status';
import type { LastService } from './progress';

/** Same day `months` later, pulled back to the month's last day if needed (31 Jan + 1 → 28/29 Feb). */
export function addMonths(iso: string, months: number): string {
	const [y, m, d] = iso.split('-').map(Number);
	const next = new Date(Date.UTC(y, m - 1 + months, d));
	if (next.getUTCDate() !== d) next.setUTCDate(0);
	return next.toISOString().slice(0, 10);
}

export interface NextService {
	/** When the next service falls due, or null if this service item isn't tracked by date. */
	due_date: string | null;
	/** The mileage it falls due at, or null if not tracked by mileage or the interval is unknown. */
	due_mileage: number | null;
	/** The interval used, for the form's hint. */
	months: number | null;
	miles: number | null;
}

/**
 * Where to move a service item on to after logging a service on `date` at `mileage`.
 * The interval is the one this vehicle was already on: from the last service to the current due
 * date/mileage. Without a previous service it's 12 months, and the mileage is left for you to fill in.
 */
export function nextService(
	item: { due_date: string | null; due_mileage: number | null },
	last: LastService | null,
	date: string,
	mileage: number | null
): NextService {
	let months: number | null = null;
	if (item.due_date) {
		const gap = last?.date && last.date < item.due_date ? daysBetween(last.date, item.due_date) / 30.44 : 12;
		months = Math.min(36, Math.max(1, Math.round(gap)));
	}

	let miles: number | null = null;
	if (item.due_mileage != null && last?.mileage != null && item.due_mileage > last.mileage) {
		miles = Math.max(500, Math.round((item.due_mileage - last.mileage) / 500) * 500);
	}

	return {
		due_date: months ? addMonths(date, months) : null,
		due_mileage: miles && mileage != null ? mileage + miles : null,
		months,
		miles
	};
}
