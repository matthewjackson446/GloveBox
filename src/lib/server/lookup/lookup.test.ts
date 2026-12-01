import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { db } from '../db';
import { setSettings } from '../settings';
import { listAdvisories } from '../advisories';
import { addItem, addUser, addVehicle } from '../../../test/fixtures';
import { LookupError, dvlaLookup, dvsaLookup, vrm } from './clients';
import { lookupRegistration, syncVehicle } from './sync';

/* Shapes seen from the live services (see the project notes): DVLA sends `motExpiryDate`,
   DVSA defect types are ADVISORY/MAJOR/MINOR and completedDate is a full timestamp. */

const DVLA = {
	registrationNumber: 'AB12CDE',
	make: 'VOLKSWAGEN',
	colour: 'BLUE',
	fuelType: 'PETROL',
	engineCapacity: 1395,
	yearOfManufacture: 2015,
	monthOfFirstRegistration: '2015-03',
	taxStatus: 'Taxed',
	taxDueDate: '2027-02-01',
	motStatus: 'Valid',
	motExpiryDate: '2027-03-10',
	co2Emissions: 119,
	typeApproval: 'M1'
};

const DVSA = {
	registration: 'AB12CDE',
	make: 'VOLKSWAGEN',
	model: 'GOLF GTI',
	motTests: [
		{
			completedDate: '2026-03-11T10:15:00.000Z',
			testResult: 'PASSED',
			expiryDate: '2027-03-10',
			odometerValue: '52000',
			odometerUnit: 'MI',
			odometerResultType: 'READ',
			motTestNumber: '300',
			defects: [
				{ type: 'ADVISORY', text: 'Nearside front tyre worn close to legal limit' },
				{ type: 'ADVISORY', text: 'Brake pipe corroded' }
			]
		},
		{
			completedDate: '2026-03-04T09:00:00.000Z',
			testResult: 'FAILED',
			odometerValue: '51990',
			odometerUnit: 'MI',
			odometerResultType: 'READ',
			motTestNumber: '200',
			defects: [{ type: 'MAJOR', text: 'Headlamp aim too high' }]
		},
		{
			completedDate: '2025-03-01T09:00:00.000Z',
			testResult: 'PASSED',
			expiryDate: '2026-03-10',
			odometerValue: '64000',
			odometerUnit: 'KM',
			odometerResultType: 'READ',
			motTestNumber: '100',
			defects: [{ type: 'ADVISORY', text: 'Brake pipe corroded' }]
		}
	]
};

const json = (body: unknown, status = 200) =>
	new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** A fake DVLA, DVSA token service and DVSA API. */
function fakeGovernment(over: { dvla?: () => Response; dvsa?: () => Response } = {}) {
	const fetchMock = vi.fn(async (input: string | URL | Request, _init?: RequestInit) => {
		const url = String(input);
		if (url.includes('driver-vehicle-licensing')) return over.dvla?.() ?? json(DVLA);
		if (url.includes('token.example')) return json({ access_token: 'tok', expires_in: 3600 });
		if (url.includes('history.mot.api')) return over.dvsa?.() ?? json(DVSA);
		throw new Error(`unexpected fetch ${url}`);
	});
	vi.stubGlobal('fetch', fetchMock);
	return fetchMock;
}

beforeEach(() => {
	setSettings({
		dvla_api_key: 'dvla-key',
		dvsa_client_id: 'id',
		dvsa_client_secret: 'secret',
		dvsa_api_key: 'dvsa-key',
		dvsa_token_url: 'https://token.example/oauth2/token'
	});
});

afterEach(() => vi.unstubAllGlobals());

describe('clients', () => {
	it('send registrations without spaces, in capitals', () => {
		expect(vrm(' ab12 cde ')).toBe('AB12CDE');
	});

	it('read the MOT expiry from the field DVLA actually sends', async () => {
		const f = fakeGovernment();
		const v = await dvlaLookup('ab12 cde');
		expect(v?.motExpiry).toBe('2027-03-10');
		expect(JSON.parse(f.mock.calls[0][1]!.body as string)).toEqual({ registrationNumber: 'AB12CDE' });
	});

	it('treat 404 as "no record"', async () => {
		fakeGovernment({ dvla: () => json({}, 404), dvsa: () => json({}, 404) });
		expect(await dvlaLookup('AB12CDE')).toBeNull();
		expect(await dvsaLookup('AB12CDE')).toBeNull();
	});

	it('explain a rejected key', async () => {
		fakeGovernment({ dvla: () => json({}, 403), dvsa: () => json({}, 401) });
		await expect(dvlaLookup('AB12CDE')).rejects.toThrow(/DVLA rejected the API key/);
		await expect(dvsaLookup('AB12CDE')).rejects.toThrow(/DVSA rejected the API key/);
	});

	it('explain rate limits', async () => {
		fakeGovernment({ dvla: () => json({}, 429) });
		await expect(dvlaLookup('AB12CDE')).rejects.toMatchObject({ status: 429, message: expect.stringMatching(/rate limit/) });
	});

	it('explain a network failure', async () => {
		vi.stubGlobal('fetch', vi.fn().mockRejectedValue(Object.assign(new TypeError('fetch failed'), { cause: { code: 'ENOTFOUND' } })));
		const e = await dvlaLookup('AB12CDE').catch((e) => e);
		expect(e).toBeInstanceOf(LookupError);
		expect(e.message).toBe('Couldn’t reach DVLA (ENOTFOUND).');
	});
});

describe('lookupRegistration', () => {
	it('tidies government data for the add-vehicle form', async () => {
		fakeGovernment();
		const r = await lookupRegistration('AB12CDE');
		expect(r.found).toBe(true);
		expect(r.errors).toEqual([]);
		expect(r.values).toMatchObject({
			make: 'Volkswagen',
			model: 'Golf GTI',
			colour: 'Blue',
			fuel_type: 'Petrol',
			engine_cc: '1395',
			year: '2015',
			mileage: '52000',
			first_registered: '2015-03',
			co2_emissions: '119',
			vehicle_class: 'car'
		});
		expect(r.facts).toContain('3 MOT tests on record');
	});

	it('still fills in what it can when one service fails', async () => {
		fakeGovernment({ dvla: () => json({}, 500) });
		const r = await lookupRegistration('AB12CDE');
		expect(r.values.model).toBe('Golf GTI');
		expect(r.errors).toEqual(['DVLA returned an error (HTTP 500).']);
	});
});

describe('syncVehicle', () => {
	it('fills blanks, sets tax and MOT dates, stores MOT history and advisories', async () => {
		fakeGovernment();
		const v = addVehicle(addUser(), { make: 'VW (my typing)', mileage: 40_000 });
		const r = await syncVehicle(v);
		expect(r.errors).toEqual([]);

		const row = db().prepare('SELECT * FROM vehicles WHERE id = ?').get(v) as Record<string, unknown>;
		expect(row.make).toBe('VW (my typing)'); // never overwrites what the user typed
		expect(row.model).toBe('Golf GTI');
		expect(row.mileage).toBe(52_000);
		expect(row.tax_status).toBe('Taxed');

		const due = db().prepare('SELECT type, due_date FROM due_items WHERE vehicle_id = ? ORDER BY type').all(v);
		expect(due).toEqual([
			{ type: 'mot', due_date: '2027-03-10' },
			{ type: 'tax', due_date: '2027-02-01' }
		]);

		expect(db().prepare('SELECT count(*) AS n FROM mot_tests WHERE vehicle_id = ?').get(v)).toEqual({ n: 3 });

		// Only the latest test's advisories; the MAJOR from the fail isn't one. The brake pipe was flagged last year too.
		const adv = listAdvisories(v).map((a) => [a.text, a.seen_before]);
		expect(adv).toEqual([
			['Brake pipe corroded', 1],
			['Nearside front tyre worn close to legal limit', 0]
		]);
	});

	it('updates an existing due date rather than adding another', async () => {
		fakeGovernment();
		const v = addVehicle(addUser());
		addItem(v, 'mot', { due_date: '2026-03-10' });
		const r = await syncVehicle(v);
		expect(r.changes).toContain('MOT date updated to 10 Mar 2027');
		expect(db().prepare(`SELECT count(*) AS n FROM due_items WHERE vehicle_id = ? AND type = 'mot'`).get(v)).toEqual({ n: 1 });
	});

	it('never moves the mileage backwards', async () => {
		fakeGovernment();
		const v = addVehicle(addUser(), { mileage: 60_000 });
		await syncVehicle(v);
		expect(db().prepare('SELECT mileage FROM vehicles WHERE id = ?').get(v)).toEqual({ mileage: 60_000 });
	});

	it('keeps ticked-off advisories ticked off on the next sync', async () => {
		fakeGovernment();
		const v = addVehicle(addUser());
		await syncVehicle(v);
		const tyre = listAdvisories(v).find((a) => a.text.startsWith('Nearside'))!;
		db().prepare(`UPDATE mot_advisories SET status = 'fixed' WHERE id = ?`).run(tyre.id);
		await syncVehicle(v);
		expect(listAdvisories(v).find((a) => a.id === tyre.id)?.status).toBe('fixed');
	});

	it('records the error and carries on when DVLA fails', async () => {
		fakeGovernment({ dvla: () => json({}, 403) });
		const v = addVehicle(addUser());
		const r = await syncVehicle(v);
		expect(r.errors).toEqual(['DVLA rejected the API key. Check it in Settings → Server.']);
		expect(db().prepare('SELECT sync_error FROM vehicles WHERE id = ?').get(v)).toEqual({ sync_error: r.errors[0] });
		expect(db().prepare(`SELECT due_date FROM due_items WHERE vehicle_id = ? AND type = 'mot'`).get(v)).toEqual({ due_date: '2027-03-10' });
	});
});
