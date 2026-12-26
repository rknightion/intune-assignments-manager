// SPDX-License-Identifier: AGPL-3.0-only

import { svelte } from '@sveltejs/vite-plugin-svelte';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
	// Compiles route components and the runes in `*.svelte.ts` stores.
	plugins: [svelte()],
	resolve: {
		alias: [
			{
				find: /^\$app\/(env(?:\/public)?|navigation|state)$/,
				replacement: fileURLToPath(new URL('./tests/stubs/app-env.ts', import.meta.url))
			}
		]
	},
	test: {
		include: ['tests/**/*.test.ts'],
		environment: 'node'
	}
});
