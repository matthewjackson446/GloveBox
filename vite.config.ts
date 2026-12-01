import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
	plugins: [
		tailwindcss(),
		sveltekit({
			adapter: adapter(),
			// Self-hosted users reach the app by LAN IP, hostname and reverse-proxy domain,
			// so a fixed origin doesn't work. We do our own same-host origin check in hooks.server.ts
			// (and session cookies are SameSite=Lax).
			csrf: { trustedOrigins: ['*'] }
		})
	],
	test: {
		include: ['src/**/*.test.ts'],
		environment: 'node',
		// Each test file gets its own empty data directory (and so its own SQLite database).
		setupFiles: ['src/test/setup.ts'],
		// UK dates: keep "today" and date maths the same on every machine.
		env: { TZ: 'Europe/London' }
	}
});
