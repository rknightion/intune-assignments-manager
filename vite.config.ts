import { readFileSync } from 'node:fs';
import tailwindcss from '@tailwindcss/vite';
import adapter from '@sveltejs/adapter-cloudflare';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';
import { contentSecurityPolicy } from './csp.config.ts';

const appHtml = readFileSync(new URL('./src/app.html', import.meta.url), 'utf8');

export default defineConfig({
	plugins: [
		tailwindcss(),
		sveltekit({ adapter: adapter(), csp: { directives: contentSecurityPolicy(appHtml) } })
	]
});
