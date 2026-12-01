import { describe, expect, it } from 'vitest';
import { base32Decode, base32Encode, codeAt, currentStep, verifyCode } from './totp';

// RFC 6238 appendix B: the SHA-1 secret is the ASCII string "12345678901234567890".
const SECRET = base32Encode(Buffer.from('12345678901234567890'));

describe('base32', () => {
	it('encodes the RFC test secret', () => {
		expect(SECRET).toBe('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
	});

	it('round-trips, ignoring case, spaces and padding', () => {
		const bytes = Buffer.from([0, 1, 2, 250, 255, 128, 7]);
		expect(base32Decode(base32Encode(bytes))).toEqual(bytes);
		expect(base32Decode('gezd gnbv gy3t qojq gezd gnbv gy3t qojq==')).toEqual(Buffer.from('12345678901234567890'));
	});
});

describe('codes', () => {
	// The RFC's 8-digit values, last 6 digits.
	it.each([
		[59, '287082'],
		[1111111109, '081804'],
		[1111111111, '050471'],
		[1234567890, '005924'],
		[2000000000, '279037']
	])('matches RFC 6238 at T=%i', (t, code) => {
		expect(codeAt(SECRET, currentStep(t * 1000))).toBe(code);
	});
});

describe('verifyCode', () => {
	const now = 1_234_567_890_000;
	const step = currentStep(now);

	it('accepts the current code, with or without spaces', () => {
		expect(verifyCode(SECRET, codeAt(SECRET, step), null, now)).toBe(step);
		expect(verifyCode(SECRET, '005 924', null, now)).toBe(step);
	});

	it('allows one step of clock drift either way, no more', () => {
		expect(verifyCode(SECRET, codeAt(SECRET, step - 1), null, now)).toBe(step - 1);
		expect(verifyCode(SECRET, codeAt(SECRET, step + 1), null, now)).toBe(step + 1);
		expect(verifyCode(SECRET, codeAt(SECRET, step - 2), null, now)).toBeNull();
		expect(verifyCode(SECRET, codeAt(SECRET, step + 2), null, now)).toBeNull();
	});

	it('refuses a code that was already used', () => {
		expect(verifyCode(SECRET, codeAt(SECRET, step), step, now)).toBeNull();
		expect(verifyCode(SECRET, codeAt(SECRET, step + 1), step, now)).toBe(step + 1);
	});

	it('refuses anything that isn’t six digits', () => {
		expect(verifyCode(SECRET, '', null, now)).toBeNull();
		expect(verifyCode(SECRET, '12345', null, now)).toBeNull();
		expect(verifyCode(SECRET, 'abcdef', null, now)).toBeNull();
	});
});
