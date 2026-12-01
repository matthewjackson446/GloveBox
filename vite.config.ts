import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
	plugins: [tailwindcss(), sveltekit()],
	test: {
		include: ['src/**/*.test.ts'],
		environment: 'node',
		// Each test file gets its own empty data directory (and so its own SQLite database).
		setupFiles: ['src/test/setup.ts'],
		// UK dates: keep "today" and date maths the same on every machine.
		env: { TZ: 'Europe/London' }
	}
});
