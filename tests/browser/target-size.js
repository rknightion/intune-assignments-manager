// SPDX-License-Identifier: AGPL-3.0-only

/**
 * Run in the browser with the controls visible; pass a selector for each expected target.
 * @param {string[]} selectors
 */
export function checkTargetSize(selectors) {
	const measurements = selectors.map((selector) => {
		const button = document.querySelector(selector);
		if (!(button instanceof HTMLButtonElement)) throw new Error(`Target not found: ${selector}`);
		const { width, height } = button.getBoundingClientRect();
		return { selector, width, height };
	});
	const undersized = measurements.filter(({ width, height }) => width < 24 || height < 24);
	if (undersized.length > 0) {
		throw new Error(
			`Expected at least 24×24 CSS pixels: ${undersized.map(({ selector, width, height }) => `${selector}: ${width}×${height}`).join(', ')}`
		);
	}
	return measurements;
}
