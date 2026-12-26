// @vitest-environment happy-dom
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, expect, it } from 'vitest';
// Register the session mock before importing the route that uses it.
import { clickButton, graphFetch, mountRoute, settleRoute } from './mount-route';
import Audit from '../../src/routes/audit/+page.svelte';

function setDate(label: string, value: string): void {
	const input = [...document.querySelectorAll('label')].find(
		(element) => element.textContent.trim() === label
	)?.control;
	if (!(input instanceof HTMLInputElement)) throw new Error(`Missing date input: ${label}`);
	input.value = value;
	input.dispatchEvent(new Event('input', { bubbles: true }));
}

async function selectOption(filter: string, option: string): Promise<void> {
	clickButton(filter);
	await settleRoute();
	const controls = [...document.querySelectorAll('button')]
		.find((button) => button.textContent.trim() === filter)
		?.getAttribute('aria-controls');
	const panel = controls ? document.getElementById(controls) : null;
	expect(panel, `Missing expanded disclosure: ${filter}`).not.toBeNull();
	const checkbox = [...(panel?.querySelectorAll('label') ?? [])]
		.find((label) => label.textContent.trim() === option)
		?.querySelector<HTMLInputElement>('input[type="checkbox"]');
	expect(checkbox, `Missing filter option: ${option}`).toBeDefined();
	checkbox?.click();
}

describe('Audit filter reads', () => {
	it.each([
		{
			name: 'date preset',
			change: () => clickButton('7 days'),
			query:
				/activityDateTime ge \d{4}-\d{2}-\d{2}T00:00:00Z and activityDateTime le \d{4}-\d{2}-\d{2}T23:59:59Z/
		},
		{
			name: 'From date edit',
			change: () => setDate('From', '2025-01-11'),
			query: /activityDateTime ge 2025-01-11T00:00:00Z/
		},
		{
			name: 'To date edit',
			change: () => setDate('To', '2025-01-21'),
			query: /activityDateTime le 2025-01-21T23:59:59Z/
		},
		{
			name: 'Category selection',
			change: () => selectOption('Category', 'Device'),
			query: /category eq 'Device'/
		},
		{
			name: 'Assignments only toggle',
			change: () => clickButton('Assignments only'),
			query: /componentName eq 'Assignment'/
		}
	])('sends one filtered request for a $name', async ({ change, query }) => {
		const filters: (string | null)[] = [];
		graphFetch((url) => {
			filters.push(url.searchParams.get('$filter'));
			return Response.json({ value: [] });
		});
		mountRoute(Audit);
		await settleRoute();
		expect(filters).toEqual([null]);

		await change();
		await settleRoute();
		expect(filters.slice(1), 'One filter change must send one Graph read').toHaveLength(1);
		expect(filters[1]).toMatch(query);

		clickButton('Refresh');
		await settleRoute();
		expect(filters.slice(2)).toEqual([filters[1]]);
	});

	it('keeps Result selection local', async () => {
		const fetch = graphFetch(() => Response.json({ value: [] }));
		mountRoute(Audit);
		await settleRoute();
		expect(fetch).toHaveBeenCalledTimes(1);

		await selectOption('Result', 'Failure');
		await settleRoute();
		expect(fetch).toHaveBeenCalledTimes(1);
	});
});
