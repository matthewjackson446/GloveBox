import { describe, expect, it } from 'vitest';
import { classFromTypeApproval, cleanAir, co2Band, euroNumber, monthName, taxBand } from './emissions';

const NOW = new Date(2026, 5, 15); // 15 June 2026

const car = (f: Partial<Parameters<typeof cleanAir>[0]>) => ({
	fuel_type: 'Petrol',
	first_registered: null,
	year: null,
	co2_emissions: null,
	euro_status: null,
	vehicle_class: 'car',
	engine_cc: null,
	...f
});

describe('DVLA fields', () => {
	it('maps type approval to a vehicle class', () => {
		expect(classFromTypeApproval('M1')).toBe('car');
		expect(classFromTypeApproval('N1')).toBe('van');
		expect(classFromTypeApproval('L3e')).toBe('motorcycle');
		expect(classFromTypeApproval('N2')).toBeNull();
		expect(classFromTypeApproval(undefined)).toBeNull();
	});

	it('reads the Euro number however it’s written', () => {
		expect(euroNumber('EURO 6')).toBe(6);
		expect(euroNumber('Euro 6d-TEMP')).toBe(6);
		expect(euroNumber('EURO4')).toBe(4);
		expect(euroNumber(null)).toBeNull();
	});

	it('names months', () => {
		expect(monthName('2017-04')).toBe('April 2017');
	});
});

describe('cleanAir', () => {
	it('lets electric vehicles through', () => {
		expect(cleanAir(car({ fuel_type: 'Electricity' }), NOW).verdict).toBe('meets');
	});

	it('uses the Euro status when DVLA gives one', () => {
		expect(cleanAir(car({ euro_status: 'Euro 4' }), NOW).verdict).toBe('meets');
		expect(cleanAir(car({ fuel_type: 'Diesel', euro_status: 'Euro 5' }), NOW).verdict).toBe('not');
		expect(cleanAir(car({ fuel_type: 'Diesel', euro_status: 'Euro 6' }), NOW).verdict).toBe('meets');
	});

	it('estimates from the registration date otherwise', () => {
		expect(cleanAir(car({ first_registered: '2010-01' }), NOW).verdict).toBe('likely');
		expect(cleanAir(car({ first_registered: '2003-01' }), NOW).verdict).toBe('check');
		expect(cleanAir(car({ first_registered: '1999-01' }), NOW).verdict).toBe('likely-not');
		expect(cleanAir(car({ fuel_type: 'Diesel', first_registered: '2014-06' }), NOW).verdict).toBe('check');
		expect(cleanAir(car({ fuel_type: 'Diesel', first_registered: '2016-01' }), NOW).verdict).toBe('likely');
	});

	it('says when it’s only going on the build year', () => {
		expect(cleanAir(car({ year: 2010 }), NOW).detail).toMatch(/estimated from the build year/);
	});

	it('treats 40-year-old vehicles as historic', () => {
		expect(cleanAir(car({ year: 1984 }), NOW).headline).toMatch(/historic/);
		expect(cleanAir(car({ year: 1986 }), NOW).headline).not.toMatch(/historic/);
	});

	it('admits when it doesn’t know', () => {
		expect(cleanAir(car({ fuel_type: null, year: 2010 }), NOW).verdict).toBe('unknown');
		expect(cleanAir(car({}), NOW).verdict).toBe('unknown');
	});
});

describe('co2Band', () => {
	it('finds the 2001–2017 band', () => {
		expect(co2Band(99, '2010-01')).toEqual({ band: 'A', range: 'up to 100 g/km' });
		expect(co2Band(101, '2010-01').band).toBe('B');
		expect(co2Band(165, '2010-01').band).toBe('G');
		expect(co2Band(300, '2010-01')).toEqual({ band: 'M', range: 'over 255 g/km' });
	});

	it('caps big emitters at K before 23 March 2006', () => {
		expect(co2Band(300, '2005-06').band).toBe('K');
	});
});

describe('taxBand', () => {
	it('taxes old cars by engine size', () => {
		expect(taxBand(car({ first_registered: '1999-05', engine_cc: 1400 }), NOW)?.label).toBe('Engine up to 1,549cc');
		expect(taxBand(car({ first_registered: '1999-05', engine_cc: 1600 }), NOW)?.label).toBe('Engine over 1,549cc');
	});

	it('uses the CO₂ band from March 2001 to March 2017', () => {
		expect(taxBand(car({ first_registered: '2012-01', co2_emissions: 120 }), NOW)?.label).toBe('Band C');
	});

	it('uses the standard rate from April 2017, with the supplement for five years', () => {
		expect(taxBand(car({ first_registered: '2017-04' }), NOW)?.detail).toMatch(/past the five years/);
		expect(taxBand(car({ first_registered: '2024-01' }), NOW)?.detail).toMatch(/until January 2030/);
	});

	it('handles vans, motorcycles and historic vehicles', () => {
		expect(taxBand(car({ vehicle_class: 'van', first_registered: '2020-01' }), NOW)?.label).toBe('Light goods vehicle rate');
		expect(taxBand(car({ vehicle_class: 'motorcycle', engine_cc: 125 }), NOW)?.label).toBe('Motorcycle, up to 150cc');
		expect(taxBand(car({ year: 1980 }), NOW)?.label).toBe('Historic vehicle (exempt)');
	});
});
