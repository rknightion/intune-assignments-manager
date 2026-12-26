// SPDX-License-Identifier: AGPL-3.0-only

import { svelte } from '@sveltejs/vite-plugin-svelte';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

export default defineConfig({
	// Compiles the runes in `*.svelte.ts` stores.
	plugins: [svelte()],
	resolve: {
		alias: [
			{
				find: /^\$app\/env$/,
				replacement: fileURLToPath(new URL('./tests/stubs/app-env.ts', import.meta.url))
			},
			{
				find: /^\$app\/navigation$/,
				replacement: fileURLToPath(new URL('./tests/stubs/app-navigation.ts', import.meta.url))
			},
			{
				find: /^\$app\/state$/,
				replacement: fileURLToPath(new URL('./tests/stubs/app-state.ts', import.meta.url))
			}
		]
	},
	test: {
		include: ['tests/**/*.test.ts'],
		environment: 'node'
	}
});
