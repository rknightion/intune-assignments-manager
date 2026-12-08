// SPDX-License-Identifier: AGPL-3.0-only

import type { KnipConfig } from 'knip';

const config: KnipConfig = {
	entry: ['src/env.ts'],
	project: ['src/**/*.{ts,js,svelte,css}', 'tests/**/*.ts'],
	ignoreExportsUsedInFile: true
};

export default config;
