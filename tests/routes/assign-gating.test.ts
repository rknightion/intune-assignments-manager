// SPDX-License-Identifier: AGPL-3.0-only
// @vitest-environment happy-dom

import { describe, expect, it, vi } from 'vitest';
import { clickButton, graphFetch, mountRoute, settleRoute } from './mount-route';
import Assign from '../../src/routes/assign/+page.svelte';
import type { BatchRequestItem } from '#lib/types/graph';

vi.mock('svelte/transition', () => ({ fly: () => ({ duration: 0 }) }));
vi.mock('$app/state', () => ({ page: { url: new URL('https://example.invalid/assign') } }));

const APP_FIXTURE = {
	id: 'app-1',
	displayName: 'Fixture App',
	'@odata.type': '#microsoft.graph.win32LobApp'
};

function findButton(label: string): HTMLButtonElement {
	const button = [...document.querySelectorAll<HTMLButtonElement>('button')].find(
		(el) => el.textContent.trim() === label && !el.closest('dialog')
	);
	expect(button, `Missing button: ${label}`).toBeDefined();
	return button!;
}

describe('Bulk Assign wizard gating', () => {
	it('disables Back on step 0 and gates Next on selecting at least one item', async () => {
		graphFetch((url) => {
			if (url.pathname.endsWith('/mobileApps')) return Response.json({ value: [APP_FIXTURE] });
			return Response.json({ value: [] });
		});

		mountRoute(Assign);
		await settleRoute();

		expect(findButton('Back').disabled).toBe(true);
		expect(findButton('Next').disabled).toBe(true);

		const itemCheckbox = document.querySelector<HTMLInputElement>('input[type=checkbox]')!;
		itemCheckbox.click();
		await settleRoute();

		expect(document.body.textContent).toContain('1 item selected');
		expect(findButton('Next').disabled).toBe(false);

		// Deselecting all items re-engages the step 0 gate.
		itemCheckbox.click();
		await settleRoute();
		expect(findButton('Next').disabled).toBe(true);
	});

	it('gates step 1 Next on selecting at least one inclusion target group', async () => {
		graphFetch((url) => {
			if (url.pathname.endsWith('/mobileApps')) return Response.json({ value: [APP_FIXTURE] });
			return Response.json({ value: [] });
		});

		mountRoute(Assign);
		await settleRoute();

		document.querySelector<HTMLInputElement>('input[type=checkbox]')!.click();
		await settleRoute();
		clickButton('Next');
		await settleRoute();

		expect(findButton('Back').disabled).toBe(false);
		expect(findButton('Next').disabled).toBe(true);

		const allDevicesLabel = [...document.querySelectorAll('label')].find((l) =>
			l.textContent.includes('All Devices')
		)!;
		const allDevicesCheckbox = allDevicesLabel.querySelector<HTMLInputElement>('input')!;
		allDevicesCheckbox.click();
		await settleRoute();
		expect(findButton('Next').disabled).toBe(false);

		// Removing the only target re-engages the step 1 gate.
		allDevicesCheckbox.click();
		await settleRoute();
		expect(findButton('Next').disabled).toBe(true);
	});

	it('clears prior review readiness on Back navigation and blocks writes when confirmation is cancelled', async () => {
		let reviewCall = 0;
		let postCount = 0;
		const secondReview = Promise.withResolvers<Response>();

		graphFetch((url, init) => {
			if (url.pathname.endsWith('/mobileApps')) return Response.json({ value: [APP_FIXTURE] });
			if (url.pathname.endsWith('/assignmentFilters')) return Response.json({ value: [] });
			if (url.pathname.endsWith('/$batch')) {
				const { requests } = JSON.parse(String(init?.body)) as { requests: BatchRequestItem[] };
				if (requests.some((r) => r.method === 'POST')) {
					postCount++;
					return Response.json({
						responses: requests.map(({ id }) => ({ id, status: 204, body: null }))
					});
				}
				reviewCall++;
				if (reviewCall === 2) return secondReview.promise;
				return Response.json({
					responses: requests.map(({ id }) => ({ id, status: 200, body: { value: [] } }))
				});
			}
			return Response.json({ error: { message: 'Unavailable' } }, { status: 403 });
		});

		mountRoute(Assign);
		await settleRoute();

		// Step 0 -> Step 1 -> Step 2 -> Step 3
		document.querySelector<HTMLInputElement>('input[type=checkbox]')!.click();
		await settleRoute();
		clickButton('Next');
		await settleRoute();
		const allDevices = [...document.querySelectorAll('label')].find((l) =>
			l.textContent.includes('All Devices')
		)!;
		allDevices.querySelector('input')!.click();
		await settleRoute();
		clickButton('Next');
		await settleRoute();

		expect(findButton('Review Changes').disabled).toBe(false);
		clickButton('Review Changes');
		await settleRoute();
		expect(findButton('Apply Assignments').disabled).toBe(false);

		// Going back invalidates the previous review so re-entering step 3 waits for a fresh review.
		clickButton('Back');
		await settleRoute();
		clickButton('Review Changes');
		await settleRoute();
		expect(findButton('Apply Assignments').disabled).toBe(true);

		secondReview.resolve(
			Response.json({
				responses: [{ id: 'app-1', status: 200, body: { value: [] } }]
			})
		);
		await settleRoute();
		expect(findButton('Apply Assignments').disabled).toBe(false);

		// Apply opens the confirmation dialog first; cancelling dispatches no writes.
		findButton('Apply Assignments').click();
		await settleRoute();
		const dialog = document.querySelector<HTMLDialogElement>('dialog[open]');
		expect(dialog).not.toBeNull();
		expect(postCount).toBe(0);

		const cancelButton = [...dialog!.querySelectorAll('button')].find(
			(b) => b.textContent.trim() === 'Cancel'
		)!;
		cancelButton.click();
		await settleRoute();

		expect(document.querySelector('dialog[open]')).toBeNull();
		expect(postCount).toBe(0);
	});
});
