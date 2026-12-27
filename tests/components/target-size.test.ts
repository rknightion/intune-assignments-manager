// SPDX-License-Identifier: AGPL-3.0-only
// @vitest-environment happy-dom

import { createRawSnippet, mount, tick, unmount } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';

const routeState = vi.hoisted(() => ({
	pathname: '/apps/app-1',
	params: { id: 'app-1' } as Record<string, string>
}));

const authState = vi.hoisted(() => ({
	account: { homeAccountId: 'fixture-account', name: 'Fixture User', username: 'user@example.com' },
	isAuthenticated: true,
	isInitializing: false,
	isSigningIn: false,
	popupBlocked: false,
	error: null as string | null,
	grantedScopes: ['DeviceManagementManagedDevices.Read.All']
}));

vi.mock('$app/state', () => ({
	page: {
		get url() {
			return { pathname: routeState.pathname };
		},
		get params() {
			return routeState.params;
		}
	}
}));

vi.mock('$app/navigation', () => ({
	onNavigate: () => {},
	goto: vi.fn(async () => {})
}));

vi.mock('#lib/stores/auth.svelte', () => ({
	auth: authState,
	initAuth: () => {},
	login: () => Promise.resolve(),
	logout: () => Promise.resolve(),
	getToken: async () => 'fixture-token',
	getTokenWithScopes: () => Promise.reject(new Error('Unexpected consent request'))
}));

vi.mock('#lib/stores/filter-cache', () => ({
	ensureFiltersLoaded: async () => []
}));
vi.mock('#lib/graph/groups', () => ({
	searchGroups: async () => [
		{ id: 'group-1', displayName: 'Fixture Group', description: null, groupTypes: [] }
	]
}));
vi.mock('svelte/transition', () => ({ fly: () => ({ duration: 0 }) }));

import AssignmentEditor from '#lib/components/assignments/AssignmentEditor.svelte';
import AssignmentRow from '#lib/components/assignments/AssignmentRow.svelte';
import StepSelectGroups from '#lib/components/assignments/StepSelectGroups.svelte';
import StepSelectItems from '#lib/components/assignments/StepSelectItems.svelte';
import DeviceRow from '#lib/components/ui/DeviceRow.svelte';
import SearchInput from '#lib/components/ui/SearchInput.svelte';
import Toast from '#lib/components/ui/Toast.svelte';
import TopBar from '#lib/components/ui/TopBar.svelte';
import type { ManagedDevice } from '#lib/types/device';
import Layout from '../../src/routes/+layout.svelte';
import Devices from '../../src/routes/devices/+page.svelte';

const mounted: ReturnType<typeof mount>[] = [];

afterEach(async () => {
	while (mounted.length > 0) {
		const instance = mounted.pop();
		if (instance) await unmount(instance);
	}
	document.head.replaceChildren();
	document.body.replaceChildren();
	vi.unstubAllGlobals();
	routeState.pathname = '/apps/app-1';
	authState.isAuthenticated = true;
	authState.isInitializing = false;
	authState.grantedScopes = ['DeviceManagementManagedDevices.Read.All'];
});

async function settle(ms = 0): Promise<void> {
	await new Promise((resolve) => setTimeout(resolve, ms));
	await tick();
}

function spacingPx(token: string, prefix: string): number | null {
	const match = new RegExp(`^${prefix}-(\\d+(?:\\.\\d+)?)$`).exec(token);
	return match ? Number(match[1]) * 4 : null;
}

function measureTargetClasses(element: HTMLElement): { minWidth: number; minHeight: number } {
	const tokens = [...element.classList];
	let explicitW = 0;
	let explicitH = 0;
	let padX = 0;
	let padY = 0;
	let border = 0;
	let lineHeight = 20;

	for (const token of tokens) {
		const size = spacingPx(token, 'size');
		if (size !== null) {
			explicitW = Math.max(explicitW, size);
			explicitH = Math.max(explicitH, size);
		}
		for (const prefix of ['w', 'min-w']) {
			const w = spacingPx(token, prefix);
			if (w !== null) explicitW = Math.max(explicitW, w);
		}
		for (const prefix of ['h', 'min-h']) {
			const h = spacingPx(token, prefix);
			if (h !== null) explicitH = Math.max(explicitH, h);
		}
		const p = spacingPx(token, 'p');
		if (p !== null) {
			padX = Math.max(padX, p * 2);
			padY = Math.max(padY, p * 2);
		}
		const px = spacingPx(token, 'px');
		if (px !== null) padX = Math.max(padX, px * 2);
		const py = spacingPx(token, 'py');
		if (py !== null) padY = Math.max(padY, py * 2);
		if (token === 'border') border = 2;
		if (token === 'text-xs') lineHeight = 16;
		else if (token === 'text-sm') lineHeight = 20;
		else if (token === 'text-[10px]') lineHeight = 15;
	}

	const svgs = [...element.querySelectorAll('svg')];
	let svgW = 0;
	let svgH = 0;
	for (const svg of svgs) {
		svgW = Math.max(svgW, Number(svg.getAttribute('width') ?? 0));
		svgH = Math.max(svgH, Number(svg.getAttribute('height') ?? 0));
	}

	const clone = element.cloneNode(true) as HTMLElement;
	for (const sr of clone.querySelectorAll('.sr-only')) sr.remove();
	const hasText = (clone.textContent ?? '').trim().length > 0;

	const contentW = svgW + (hasText ? 24 : 0);
	const contentH = Math.max(svgH, hasText ? lineHeight : 0);

	return {
		minWidth: Math.max(explicitW, contentW + padX + border),
		minHeight: Math.max(explicitH, contentH + padY + border)
	};
}

function expectAtLeast24Px(element: HTMLElement | null, description: string): void {
	expect(element, `Missing element: ${description}`).not.toBeNull();
	const { minWidth, minHeight } = measureTargetClasses(element!);
	expect(minWidth, `${description} width (${minWidth}px) must be >= 24px`).toBeGreaterThanOrEqual(
		24
	);
	expect(
		minHeight,
		`${description} height (${minHeight}px) must be >= 24px`
	).toBeGreaterThanOrEqual(24);
}

describe('WCAG 2.2 target size minimum (>= 24x24px)', () => {
	it('gives SearchInput clear button >= 24x24px and keeps input padding clear of it', async () => {
		mounted.push(
			mount(SearchInput, {
				target: document.body,
				props: { value: 'Microsoft Edge' }
			})
		);
		await tick();

		const clearButton = document.querySelector<HTMLButtonElement>(
			'button[aria-label="Clear search"]'
		);
		expectAtLeast24Px(clearButton, 'SearchInput clear button');

		const input = document.querySelector<HTMLInputElement>('input[data-search-input]');
		expect(input).not.toBeNull();
		const inputPr = [...input!.classList].reduce(
			(max, token) => Math.max(max, spacingPx(token, 'pr') ?? 0),
			0
		);
		const buttonRight = [...clearButton!.classList].reduce(
			(max, token) => Math.max(max, spacingPx(token, 'right') ?? 0),
			0
		);
		const { minWidth: buttonWidth } = measureTargetClasses(clearButton!);
		expect(inputPr).toBeGreaterThanOrEqual(buttonRight + buttonWidth);
	});

	it('gives Toast dismiss button >= 24x24px', async () => {
		mounted.push(
			mount(Toast, {
				target: document.body,
				props: {
					notification: {
						id: 't-1',
						type: 'info',
						title: 'Updated',
						message: 'Saved',
						persistent: false,
						paused: false,
						durationMs: 5000,
						createdAt: 0
					},
					onDismiss: () => {}
				}
			})
		);
		await tick();

		const dismiss = document.querySelector<HTMLButtonElement>(
			'button[aria-label="Dismiss notification"]'
		);
		expectAtLeast24Px(dismiss, 'Toast dismiss button');
	});

	it('gives AssignmentEditor group chip remove button >= 24x24px', async () => {
		mounted.push(
			mount(AssignmentEditor, {
				target: document.body,
				props: {
					open: true,
					mode: 'add',
					itemKind: 'app',
					onSave: () => {},
					onCancel: () => {}
				}
			})
		);
		await tick();

		const input = document.querySelector<HTMLInputElement>('input[data-search-input]');
		expect(input).not.toBeNull();
		input!.value = 'fi';
		input!.dispatchEvent(new Event('input', { bubbles: true }));
		await settle(350);

		const groupBtn = [...document.querySelectorAll('button')].find((b) =>
			b.textContent?.includes('Fixture Group')
		);
		expect(groupBtn).toBeDefined();
		groupBtn!.click();
		await tick();

		const removeChip = document.querySelector<HTMLButtonElement>(
			'button[aria-label="Remove Fixture Group"]'
		);
		expectAtLeast24Px(removeChip, 'AssignmentEditor group chip remove button');
	});

	it('gives StepSelectGroups and StepSelectItems chip remove buttons >= 24x24px', async () => {
		const noop = () => {};
		mounted.push(
			mount(StepSelectGroups, {
				target: document.body,
				props: {
					selectedGroups: [
						{ type: 'allDevices', displayName: 'All Devices' },
						{ type: 'group', groupId: 'g-1', displayName: 'Pilot Group' }
					],
					exclusionGroups: [{ type: 'group', groupId: 'g-2', displayName: 'Excluded Group' }],
					onUpdateGroups: noop,
					onUpdateExclusionGroups: noop
				}
			})
		);
		mounted.push(
			mount(StepSelectItems, {
				target: document.body,
				props: {
					selectedApps: [
						{
							id: 'app-1',
							displayName: 'Fixture App',
							description: null,
							publisher: null,
							'@odata.type': '#microsoft.graph.win32LobApp',
							largeIcon: null,
							isAssigned: false,
							appAvailability: 'global'
						}
					],
					selectedProfiles: [],
					selectedCompliancePolicies: [],
					selectedSecurityPolicies: [],
					selectedUpdateRings: [],
					selectedRemediations: [],
					selectedScripts: [],
					preselectedAppId: null,
					preselectedProfileId: null,
					preselectedCompliancePolicyId: null,
					preselectedSecurityPolicyId: null,
					apps: [],
					profiles: [],
					compliancePolicies: [],
					securityPolicies: [],
					updateRings: [],
					remediations: [],
					scripts: [],
					onUpdateApps: noop,
					onUpdateProfiles: noop,
					onUpdateCompliancePolicies: noop,
					onUpdateSecurityPolicies: noop,
					onUpdateUpdateRings: noop,
					onUpdateRemediations: noop,
					onUpdateScripts: noop,
					onAppsLoaded: noop,
					onProfilesLoaded: noop,
					onCompliancePoliciesLoaded: noop,
					onSecurityPoliciesLoaded: noop,
					onUpdateRingsLoaded: noop,
					onRemediationsLoaded: noop,
					onScriptsLoaded: noop
				}
			})
		);
		await tick();

		const exclusionToggle = document.querySelector<HTMLButtonElement>(
			'button[aria-label="Toggle exclusion groups"]'
		);
		exclusionToggle?.click();
		await tick();

		for (const label of [
			'Remove All Devices',
			'Remove Pilot Group',
			'Remove exclusion Excluded Group',
			'Remove Fixture App'
		]) {
			const button = document.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`);
			expectAtLeast24Px(button, `Chip remove button (${label})`);
		}
	});

	it('keeps DeviceRow checkbox compact inside a >= 24x24px label outside the row link', async () => {
		const device = {
			id: 'device-1',
			deviceName: 'Fixture Device',
			operatingSystem: 'Windows',
			complianceState: 'compliant',
			managedDeviceOwnerType: 'company',
			lastSyncDateTime: null
		} as ManagedDevice;

		mounted.push(
			mount(DeviceRow, {
				target: document.body,
				props: { device, selectable: true, selected: false }
			})
		);
		await tick();

		const checkbox = document.querySelector<HTMLInputElement>(
			'input[type="checkbox"][aria-label="Select Fixture Device"]'
		);
		expect(checkbox).not.toBeNull();
		expect(checkbox!.classList.contains('size-4')).toBe(true);
		expect(checkbox!.closest('a')).toBeNull();
		expectAtLeast24Px(checkbox!.closest('label'), 'DeviceRow selection label');
	});

	it('gives AssignmentRow edit and delete buttons >= 24x24px', async () => {
		mounted.push(
			mount(AssignmentRow, {
				target: document.body,
				props: {
					targetName: 'All Users',
					targetType: '#microsoft.graph.allLicensedUsersAssignmentTarget',
					intent: 'required',
					filterName: null,
					filterType: null,
					isExclusion: false,
					onEdit: () => {},
					onDelete: () => {}
				}
			})
		);
		await tick();

		expectAtLeast24Px(
			document.querySelector<HTMLButtonElement>('button[aria-label="Edit assignment"]'),
			'AssignmentRow edit button'
		);
		expectAtLeast24Px(
			document.querySelector<HTMLButtonElement>('button[aria-label="Delete assignment"]'),
			'AssignmentRow delete button'
		);
	});

	it('gives TopBar breadcrumb links, theme toggle and command palette trigger >= 24x24px', async () => {
		routeState.pathname = '/apps/app-1';
		mounted.push(mount(TopBar, { target: document.body }));
		await tick();

		const crumbLink = document.querySelector<HTMLAnchorElement>('nav[aria-label="Breadcrumb"] a');
		expectAtLeast24Px(crumbLink, 'TopBar breadcrumb link');

		const themeBtn = document.querySelector<HTMLButtonElement>(
			'button[aria-label^="Toggle theme"]'
		);
		expectAtLeast24Px(themeBtn, 'TopBar theme toggle');

		const paletteBtn = document.querySelector<HTMLButtonElement>(
			'button[aria-label="Open command palette"]'
		);
		expectAtLeast24Px(paletteBtn, 'TopBar command palette button');
	});

	it('gives mobile header toggle and bottom nav links explicit >= 24x24px hit targets', async () => {
		routeState.pathname = '/apps';
		const children = createRawSnippet(() => ({ render: () => '<p>Main</p>' }));
		mounted.push(mount(Layout, { target: document.body, props: { children }, intro: false }));
		await tick();

		const toggleMenu = document.querySelector<HTMLButtonElement>(
			'button[aria-label="Toggle menu"]'
		);
		expect(toggleMenu).not.toBeNull();
		expect(
			toggleMenu!.classList.contains('inline-flex') || toggleMenu!.classList.contains('flex'),
			'Toggle menu button should use flex layout for an explicit hit target box'
		).toBe(true);
		expectAtLeast24Px(toggleMenu, 'Mobile menu toggle button');

		const mobileNavLinks = [
			...document.querySelectorAll<HTMLAnchorElement>('nav[aria-label="Mobile navigation"] a')
		];
		expect(mobileNavLinks.length).toBeGreaterThan(0);
		for (const link of mobileNavLinks) {
			expectAtLeast24Px(link, `Mobile nav link (${link.getAttribute('href')})`);
		}
	});

	it('gives Devices select-all label >= 24px height', async () => {
		vi.stubGlobal(
			'fetch',
			vi.fn(async () =>
				Response.json({
					value: [
						{
							id: 'device-1',
							deviceName: 'Fixture Alpha',
							operatingSystem: 'Windows',
							complianceState: 'compliant',
							managedDeviceOwnerType: 'company',
							lastSyncDateTime: null
						}
					]
				})
			)
		);

		mounted.push(mount(Devices, { target: document.body, intro: false }));
		await settle();

		const selectAll = document.querySelector<HTMLInputElement>(
			'input[type="checkbox"][aria-label="Select all devices"]'
		);
		expect(selectAll).not.toBeNull();
		expectAtLeast24Px(selectAll!.closest('label'), 'Devices select-all label');
	});
});
