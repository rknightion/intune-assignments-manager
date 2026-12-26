// SPDX-License-Identifier: AGPL-3.0-only

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

type Oklch = readonly [lightness: number, chroma: number, hue: number];

const css = readFileSync(new URL('../src/app.css', import.meta.url), 'utf8');
const white: Oklch = [1, 0, 0];

function tokens(selector: string): Map<string, Oklch> {
	const declaration = `${selector} {`;
	const start = css.indexOf(declaration);
	expect(start, `Missing ${selector} colour declarations`).toBeGreaterThanOrEqual(0);
	const block = css.slice(start + declaration.length).split('}')[0];
	return new Map(
		Array.from(
			block.matchAll(/--color-([\w-]+):\s*oklch\(([\d.]+) ([\d.]+) ([\d.]+)\)/g),
			([, name, l, c, h]) => [name, [Number(l), Number(c), Number(h)]]
		)
	);
}

// OKLCH to linear sRGB (CSS Color 4), then WCAG relative luminance.
function luminance([l, c, h]: Oklch): number {
	const hue = (h * Math.PI) / 180;
	const a = c * Math.cos(hue);
	const b = c * Math.sin(hue);
	const x = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
	const y = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
	const z = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
	const clamp = (n: number) => Math.max(0, Math.min(1, n));
	return (
		0.2126 * clamp(4.0767416621 * x - 3.3077115913 * y + 0.2309699292 * z) +
		0.7152 * clamp(-1.2684380046 * x + 2.6097574011 * y - 0.3413193965 * z) +
		0.0722 * clamp(-0.0041960863 * x - 0.7034186147 * y + 1.707614701 * z)
	);
}

const light = tokens('@theme');
const dark = new Map([...light, ...tokens('.dark')]);

for (const [theme, colours] of [
	['light', light],
	['dark', dark]
] as const) {
	function colour(name: string, fallback?: string | Oklch): Oklch {
		const value = colours.get(name);
		if (value) return value;
		if (typeof fallback === 'string') return colour(fallback);
		if (fallback) return fallback;
		throw new Error(`Missing ${name} token in ${theme}`);
	}

	// Compare with the legacy foregrounds/borders when dedicated tokens are absent.
	const pairs = [
		['on-accent', 'accent', 4.5, white],
		['on-accent', 'accent-hover', 4.5, white],
		['on-ember', 'ember', 4.5, white],
		['sidebar-cta', 'sidebar', 4.5, 'accent-light'],
		['sidebar-cta', 'sidebar-top', 4.5, 'accent-light'],
		['sidebar-cta', 'sidebar-hover', 4.5, 'accent-light'],
		['accent', 'accent-light', 4.5],
		['ember', 'ember-light', 4.5],
		...['canvas-deep', 'canvas', 'surface', 'surface-raised'].flatMap((surface) => [
			['muted', surface, 4.5] as const,
			['ink-faint', surface, 4.5] as const,
			['border-control', surface, 3, 'border'] as const,
			['border-control-hover', surface, 3, 'border-hover'] as const
		])
	] as const;

	describe(`UI contrast in ${theme} mode`, () => {
		for (const [foreground, background, minimum, fallback] of pairs) {
			it(`${foreground} against ${background} meets ${minimum}:1`, () => {
				const a = luminance(colour(foreground, fallback));
				const b = luminance(colour(background));
				const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
				expect(ratio).toBeGreaterThanOrEqual(minimum);
			});
		}
	});
}
