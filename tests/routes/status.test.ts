// @vitest-environment happy-dom
// SPDX-License-Identifier: AGPL-3.0-only

import { describe, expect, it } from 'vitest';
// Register the session mock before importing routes that use it.
import { graphFetch, mountRoute, settleRoute } from './mount-route';
import Status from '../../src/routes/status/+page.svelte';

interface BatchBody {
	requests: { id: string; method: string; url: string }[];
}

interface StubProfile {
	id: string;
	name: string;
	platforms?: string;
}

const emptyAppsReport = {
	TotalRowCount: 0,
	Schema: [
		{ Column: 'ApplicationId', PropertyType: 'String' },
		{ Column: 'DisplayName', PropertyType: 'String' },
		{ Column: 'FailedDeviceCount', PropertyType: 'Int32' },
		{ Column: 'InstalledDeviceCount', PropertyType: 'Int32' },
		{ Column: 'NotInstalledDeviceCount', PropertyType: 'Int32' },
		{ Column: 'PendingInstallDeviceCount', PropertyType: 'Int32' }
	],
	Values: []
};

function stubStatusGraph(
	profiles: StubProfile[],
	batchResponseFor: (id: string) => { status: number; body: unknown }
) {
	return graphFetch((url, init) => {
		if (url.pathname === '/beta/deviceAppManagement/mobileApps') {
			return Response.json({ value: [] });
		}
		if (url.pathname === '/beta/deviceManagement/configurationPolicies') {
			return Response.json({
				value: profiles.map((p) => ({
					id: p.id,
					name: p.name,
					platforms: p.platforms ?? 'windows10'
				}))
			});
		}
		if (url.pathname === '/beta/deviceManagement/reports/getAppsInstallSummaryReport') {
			return Response.json(emptyAppsReport);
		}
		if (url.pathname === '/v1.0/$batch') {
			const parsed = JSON.parse(String(init?.body ?? '{}')) as BatchBody;
			return Response.json({
				responses: parsed.requests.map((req) => ({
					id: req.id,
					...batchResponseFor(req.id)
				}))
			});
		}
		throw new Error(`Unexpected Graph path: ${url.pathname}`);
	});
}

function profilesErrorCard(): HTMLElement {
	const label = [...document.querySelectorAll('p')].find(
		(el) => el.textContent?.trim() === 'Profiles with Errors'
	);
	const card = label?.closest('div')?.parentElement;
	if (!card) throw new Error('Missing Profiles with Errors card');
	return card;
}

function profilesErrorCardValue(): string {
	const card = profilesErrorCard();
	return card.querySelector('p')?.textContent?.trim() ?? '';
}

function profilesSection(): HTMLElement {
	const heading = [...document.querySelectorAll('h2')].find(
		(el) => el.textContent?.trim() === 'Profiles with Deployment Errors'
	);
	const section = heading?.closest('section');
	if (!section) throw new Error('Missing Profiles with Deployment Errors section');
	return section;
}

describe('Deployment Status profile error coverage', () => {
	it('reports unavailable instead of 0 or success when all profile status calls return 404', async () => {
		stubStatusGraph(
			[
				{ id: 'sc-1', name: 'Settings Catalog Firewall' },
				{ id: 'sc-2', name: 'Settings Catalog BitLocker' }
			],
			() => ({
				status: 404,
				body: { error: { code: 'ResourceNotFound', message: 'Not found' } }
			})
		);

		mountRoute(Status);
		await settleRoute();

		const card = profilesErrorCard();
		const cardValue = profilesErrorCardValue();
		expect(cardValue).not.toBe('0');
		expect(cardValue).toMatch(/unavailable/i);
		expect(card.textContent).toContain('2');

		const section = profilesSection();
		expect(section.textContent).toMatch(/unavailable/i);
		expect(section.textContent).toMatch(/Settings Catalog/i);
		expect(section.textContent).not.toContain('All profiles are deploying successfully');
	});

	it('lists checked errors and shows the unchecked count when 200 and 404 responses are mixed', async () => {
		stubStatusGraph(
			[
				{ id: 'legacy-err', name: 'Legacy Wi-Fi Profile' },
				{ id: 'legacy-ok', name: 'Legacy VPN Profile' },
				{ id: 'sc-1', name: 'Settings Catalog Defender' }
			],
			(id) => {
				if (id === 'legacy-err') {
					return {
						status: 200,
						body: {
							pendingCount: 0,
							notApplicableCount: 0,
							successCount: 5,
							errorCount: 2,
							failedCount: 1,
							lastUpdateDateTime: '2026-01-01T00:00:00Z'
						}
					};
				}
				if (id === 'legacy-ok') {
					return {
						status: 200,
						body: {
							pendingCount: 0,
							notApplicableCount: 0,
							successCount: 5,
							errorCount: 0,
							failedCount: 0,
							lastUpdateDateTime: '2026-01-01T00:00:00Z'
						}
					};
				}
				return {
					status: 404,
					body: { error: { code: 'ResourceNotFound', message: 'Not found' } }
				};
			}
		);

		mountRoute(Status);
		await settleRoute();

		const card = profilesErrorCard();
		expect(profilesErrorCardValue()).toBe('1+');
		expect(card.textContent).toContain('2 checked');
		expect(card.textContent).toContain('1 unchecked');

		const section = profilesSection();
		expect(section.textContent).toContain('Legacy Wi-Fi Profile');
		expect(section.textContent).toContain('3 errors');
		expect(section.textContent).not.toContain('Legacy VPN Profile');
		expect(section.textContent).toMatch(/1 unchecked/i);
		expect(section.textContent).toMatch(/Settings Catalog/i);
		expect(section.textContent).not.toContain('All profiles are deploying successfully');
	});

	it('never shows bare 0 or success when checked profiles have no errors but others are 404', async () => {
		stubStatusGraph(
			[
				{ id: 'legacy-ok', name: 'Legacy VPN Profile' },
				{ id: 'sc-1', name: 'Settings Catalog Defender' }
			],
			(id) => {
				if (id === 'legacy-ok') {
					return {
						status: 200,
						body: {
							pendingCount: 0,
							notApplicableCount: 0,
							successCount: 5,
							errorCount: 0,
							failedCount: 0,
							lastUpdateDateTime: '2026-01-01T00:00:00Z'
						}
					};
				}
				return {
					status: 404,
					body: { error: { code: 'ResourceNotFound', message: 'Not found' } }
				};
			}
		);

		mountRoute(Status);
		await settleRoute();

		const card = profilesErrorCard();
		expect(profilesErrorCardValue()).toBe('0+');
		expect(card.textContent).toContain('1 checked');
		expect(card.textContent).toContain('1 unchecked');

		const section = profilesSection();
		expect(section.textContent).not.toContain('All profiles are deploying successfully');
		expect(section.textContent).toMatch(/1 unchecked/i);
		expect(section.textContent).toMatch(/Settings Catalog/i);
	});

	it('counts other non-200 and unparseable responses as unavailable alongside checked errors', async () => {
		stubStatusGraph(
			[
				{ id: 'legacy-err', name: 'Legacy Proxy Profile' },
				{ id: 'server-err', name: 'Broken Status Profile' },
				{ id: 'bad-body', name: 'Malformed Status Profile' }
			],
			(id) => {
				if (id === 'legacy-err') {
					return {
						status: 200,
						body: {
							pendingCount: 0,
							notApplicableCount: 0,
							successCount: 2,
							errorCount: 1,
							failedCount: 0,
							lastUpdateDateTime: '2026-01-01T00:00:00Z'
						}
					};
				}
				if (id === 'server-err') {
					return {
						status: 500,
						body: { error: { code: 'InternalServerError', message: 'Server error' } }
					};
				}
				return {
					status: 200,
					body: { unexpected: true }
				};
			}
		);

		mountRoute(Status);
		await settleRoute();

		const card = profilesErrorCard();
		expect(profilesErrorCardValue()).toBe('1+');
		expect(card.textContent).toContain('1 checked');
		expect(card.textContent).toContain('2 unchecked');

		const section = profilesSection();
		expect(section.textContent).toContain('Legacy Proxy Profile');
		expect(section.textContent).toContain('1 error');
		expect(section.textContent).toMatch(/2 unchecked/i);
	});

	it('shows 0 and success only when every profile status call succeeds with zero errors', async () => {
		stubStatusGraph([{ id: 'legacy-ok', name: 'Legacy VPN Profile' }], () => ({
			status: 200,
			body: {
				pendingCount: 0,
				notApplicableCount: 0,
				successCount: 5,
				errorCount: 0,
				failedCount: 0,
				lastUpdateDateTime: '2026-01-01T00:00:00Z'
			}
		}));

		mountRoute(Status);
		await settleRoute();

		expect(profilesErrorCardValue()).toBe('0');

		const section = profilesSection();
		expect(section.textContent).toContain('All profiles are deploying successfully');
	});
});
