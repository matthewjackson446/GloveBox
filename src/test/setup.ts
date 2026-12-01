import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll } from 'vitest';

// Runs before each test file. db() opens lazily, so this is in place before any test touches it.
const dir = mkdtempSync(join(tmpdir(), 'glovebox-test-'));
process.env.DATA_DIR = dir;

afterAll(() => {
	try {
		rmSync(dir, { recursive: true, force: true });
	} catch {
		// Windows can keep the WAL file locked until the process exits; the OS temp dir is cleaned up anyway.
	}
});
