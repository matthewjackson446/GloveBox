import type { SessionUser } from '#lib/types.js';

declare global {
	namespace App {
		interface Locals {
			user: SessionUser | null;
			sessionToken: string | null;
		}
	}
}

export {};
