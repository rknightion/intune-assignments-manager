// SPDX-License-Identifier: AGPL-3.0-only
// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest';
import { clickButton, mountRoute, settleRoute } from './mount-route';
import Assign from '../../src/routes/assign/+page.svelte';
import type { BatchRequestItem } from '#lib/types/graph';

vi.mock('svelte/transition', () => ({ fly: () => ({ duration: 0 }) }));
vi.mock('$app/state', () => ({
	page: { url: new URL('https://example.invalid/assign?scriptId=s&remediationId=r') }
}));

function applyButton() {
	return [...document.querySelectorAll('button')].find(
		(button) => button.textContent.trim() === 'Apply Assignments' && !button.closest('dialog')
	)!;
}

async function review(
	batch: (requests: BatchRequestItem[]) => Promise<Response>,
	replace = false,
	ringCount = 1
) {
	vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
		const path = new URL(url).pathname;
		if (path.endsWith('$batch')) return batch(JSON.parse(String(init.body)).requests);
		if (path.endsWith('/assignmentFilters')) return Response.json({ value: [] });
		if (ringCount > 1 && path.endsWith('/deviceConfigurations'))
			return Response.json({
				value: Array.from({ length: ringCount }, (_, i) => ({
					id: `u${i}`,
					displayName: `Fixture ring ${i}`
				}))
			});
		for (const [collection, id, displayName] of [
			['deviceManagementScripts', 's', 'Fixture script'],
			['deviceHealthScripts', 'r', 'Fixture remediation'],
			['deviceConfigurations', 'u', 'Fixture ring']
		]) {
			if (path.endsWith(`/${collection}/${id}`)) return Response.json({ id, displayName });
			if (path.endsWith(`/${collection}`)) return Response.json({ value: [{ id, displayName }] });
		}
		return Response.json({ error: { message: 'Unavailable' } }, { status: 403 });
	});
	mountRoute(Assign);
	await settleRoute();
	clickButton('Update Rings');
	await settleRoute();
	const rings = document.querySelectorAll<HTMLInputElement>('input[type=checkbox]');
	expect(rings).toHaveLength(ringCount);
	for (const ring of rings) {
		ring.click();
		await settleRoute();
	}
	clickButton('Next');
	await settleRoute();
	const devices = [...document.querySelectorAll('label')].find((l) =>
		l.textContent.includes('All Devices')
	)!;
	devices.querySelector('input')!.click();
	await settleRoute();
	clickButton('Next');
	await settleRoute();
	if (replace) {
		document.querySelector<HTMLElement>('[aria-label="Replace existing assignments"]')!.click();
		await settleRoute();
	}
	clickButton('Review Changes');
	await settleRoute();
}

it.each([false, true])(
	'reviews the selected ring and both deep links, replace=%s',
	async (replace) => {
		const paths: string[] = [];
		await review(async (requests) => {
			paths.push(...requests.map((r) => r.url));
			return Response.json({
				responses: requests.map(({ id }) => ({
					id,
					status: 200,
					body: {
						value: ['allDevices', 'allLicensedUsers'].map((kind) => ({
							id: kind,
							target: {
								'@odata.type': `#microsoft.graph.${kind}AssignmentTarget`,
								deviceAndAppManagementAssignmentFilterId: null,
								deviceAndAppManagementAssignmentFilterType: 'none'
							}
						}))
					}
				}))
			});
		}, replace);
		expect(paths.sort()).toEqual([
			'/deviceManagement/deviceConfigurations/u/assignments',
			'/deviceManagement/deviceHealthScripts/r/assignments',
			'/deviceManagement/deviceManagementScripts/s/assignments'
		]);
		expect(applyButton().disabled).toBe(false);
		expect(document.body.textContent).toMatch(
			replace ? /3 existing assignments will be removed/ : /3 existing assignments conflict/
		);
	}
);

it('retries only the unsent last item when the second of three write chunks disconnects', async () => {
	const posts: string[][] = [];
	await review(
		async (requests) => {
			if (requests[0].method === 'POST') {
				posts.push(requests.map((r) => r.id));
				if (posts.length === 2) throw new Error('Disconnected');
			}
			return Response.json({
				responses: requests.map(({ id, method }) => ({
					id,
					status: method === 'GET' ? 200 : 204,
					body: { value: [] }
				}))
			});
		},
		false,
		39
	);
	applyButton().click();
	await settleRoute();
	const confirm = [...document.querySelectorAll<HTMLButtonElement>('dialog[open] button')].find(
		(b) => b.textContent.trim() === 'Apply Assignments'
	)!;
	confirm.click();
	await settleRoute();
	expect(posts.map((chunk) => chunk.length)).toEqual([20, 20]);
	expect(posts.flat()).not.toContain('s');
	expect(document.body.textContent).toContain('20 succeeded, 1 failed, 20 unconfirmed');
	clickButton('Retry Failed');
	await settleRoute();
	expect(posts.slice(2)).toEqual([['s']]);
	expect(document.body.textContent).toContain('21 succeeded, 0 failed, 20 unconfirmed');
});

it('retries only confirmed failures and keeps successes and unknown outcomes', async () => {
	const calls: string[][] = [];
	await review(async (requests) => {
		calls.push(requests.map((r) => `${r.method}:${r.id}`));
		return Response.json({
			responses: requests
				.filter((r) => r.method === 'GET' || r.id !== 'u')
				.map(({ id, method }) => ({
					id,
					status: method === 'GET' ? 200 : id === 's' && calls.length === 3 ? 400 : 204,
					body: { value: [] }
				}))
		});
	});
	applyButton().click();
	await settleRoute();
	const confirm = [...document.querySelectorAll('dialog[open] button')].find(
		(b) => b.textContent.trim() === 'Apply Assignments'
	) as HTMLButtonElement;
	confirm.click();
	await settleRoute();
	clickButton('Retry Failed');
	await settleRoute();
	expect(calls.slice(3)).toEqual([['GET:s'], ['POST:s']]);
	expect(document.body.textContent).toContain('Fixture remediation');
	expect(document.body.textContent).toMatch(/unknown outcome/i);
});

it('identifies the resource kind for each confirmed result', async () => {
	await review(async (requests) =>
		Response.json({
			responses: requests.map(({ id, method }) => ({
				id,
				status: method === 'GET' ? 200 : 204,
				body: { value: [] }
			}))
		})
	);
	applyButton().click();
	await settleRoute();
	const confirm = [...document.querySelectorAll<HTMLButtonElement>('dialog[open] button')].find(
		(b) => b.textContent.trim() === 'Apply Assignments'
	)!;
	confirm.click();
	await settleRoute();
	for (const [name, kind] of [
		['Fixture ring', 'Update ring'],
		['Fixture remediation', 'Remediation'],
		['Fixture script', 'Script']
	]) {
		const item = [...document.querySelectorAll('p')].find((p) => p.textContent.trim() === name);
		expect(item?.parentElement?.querySelector('span')?.textContent.trim()).toBe(kind);
	}
});

it('blocks apply during review and after an assignment read fails', async () => {
	const pending = Promise.withResolvers<Response>();
	await review(() => pending.promise);
	expect(applyButton().disabled).toBe(true);
	pending.resolve(Response.json({ responses: [{ id: 'u', status: 403 }] }));
	await settleRoute();
	expect(applyButton().disabled).toBe(true);
});
