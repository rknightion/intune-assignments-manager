// SPDX-License-Identifier: AGPL-3.0-only
// @vitest-environment happy-dom

import { mount, tick, unmount } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import StepResults from '#lib/components/assignments/StepResults.svelte';
import StepReview from '#lib/components/assignments/StepReview.svelte';
import BulkActionDialog from '#lib/components/devices/BulkActionDialog.svelte';
import DeviceOverviewCard from '#lib/components/devices/DeviceOverviewCard.svelte';
import CsvImportDialog from '#lib/components/csv/CsvImportDialog.svelte';
import AuthGuard from '#lib/components/ui/AuthGuard.svelte';
import CommandPalette from '#lib/components/ui/CommandPalette.svelte';
import ConsentPrompt from '#lib/components/ui/ConsentPrompt.svelte';
import ErrorState from '#lib/components/ui/ErrorState.svelte';
import Skeleton from '#lib/components/ui/Skeleton.svelte';
import { commandPalette } from '#lib/stores/command-palette.svelte';
import { clearConsentError } from '#lib/stores/permissions.svelte';
import type { ManagedDevice } from '#lib/types/device';
import { createDefaultWizardState } from '#lib/types/wizard';
import SettingsPage from '../../src/routes/settings/+page.svelte';

const mockAuth = vi.hoisted(() => ({
	account: { homeAccountId: 'fixture-account' },
	isAuthenticated: true,
	isInitializing: false,
	isSigningIn: false,
	popupBlocked: false,
	error: null as string | null,
	grantedScopes: [] as string[]
}));

vi.mock('#lib/stores/auth.svelte', () => ({
	auth: mockAuth,
	login: vi.fn(),
	logout: vi.fn(),
	getToken: vi.fn().mockResolvedValue('fixture-token')
}));

vi.mock('#lib/auth/permission-check', () => ({
	hasAllScopes: vi.fn(() => false),
	requestConsent: vi.fn(async () => false)
}));

let mounted: ReturnType<typeof mount> | undefined;

afterEach(async () => {
	clearConsentError();
	commandPalette.close();
	commandPalette.clearDynamicItems();
	if (mounted) await unmount(mounted);
	mounted = undefined;
	document.body.replaceChildren();
	vi.unstubAllGlobals();
	vi.clearAllMocks();
});

const sampleDevice = {
	id: 'device-1',
	deviceName: 'Fixture Workstation',
	operatingSystem: 'Windows',
	osVersion: '11',
	complianceState: 'compliant',
	managedDeviceOwnerType: 'company',
	managementAgent: 'mdm',
	lastSyncDateTime: null,
	enrolledDateTime: null,
	totalStorageSpaceInBytes: 1000,
	freeStorageSpaceInBytes: 250,
	model: 'Fixture Model',
	manufacturer: 'Fixture Corp',
	serialNumber: 'SN-0001',
	userPrincipalName: 'user@example.com',
	emailAddress: 'user@example.com',
	azureADDeviceId: 'aad-1',
	isEncrypted: true,
	isSupervised: false
} as ManagedDevice;

describe('accessible status, alert and progressbar announcements', () => {
	it('exposes role="alert" on ErrorState', async () => {
		mounted = mount(ErrorState, {
			target: document.body,
			props: { message: 'Failed to load policies' }
		});
		await tick();

		const alert = document.querySelector('[role="alert"]');
		expect(alert).not.toBeNull();
		expect(alert?.textContent).toContain('Failed to load policies');
	});

	it('exposes role="alert" on ConsentPrompt consent errors', async () => {
		mounted = mount(ConsentPrompt, {
			target: document.body,
			props: {
				featureName: 'Device Management',
				requiredScopes: ['DeviceManagementManagedDevices.ReadWrite.All']
			}
		});
		await tick();

		const grantButton = [...document.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
			b.textContent?.includes('Grant Access')
		);
		expect(grantButton).toBeDefined();
		grantButton!.click();

		await vi.waitFor(() => {
			const alert = document.querySelector('[role="alert"]');
			expect(alert).not.toBeNull();
			expect(alert?.textContent).toContain('Permission request was declined');
		});
	});

	it('exposes role="alert" on CsvImportDialog fatal import errors', async () => {
		mounted = mount(CsvImportDialog, {
			target: document.body,
			props: { open: true, onClose: () => {}, onImport: () => {} }
		});
		await tick();

		const input = document.querySelector<HTMLInputElement>('input[type="file"]');
		expect(input).not.toBeNull();
		const emptyFile = new File(['   '], 'empty.csv', { type: 'text/csv' });
		Object.defineProperty(input!, 'files', { value: [emptyFile], configurable: true });
		input!.dispatchEvent(new Event('change', { bubbles: true }));

		await vi.waitFor(() => {
			const alert = document.querySelector('[role="alert"]');
			expect(alert).not.toBeNull();
			expect(alert?.textContent).toContain('The selected file is empty.');
		});
	});

	it('exposes progressbar semantics, execution error alert and completion status on StepResults', async () => {
		mounted = mount(StepResults, {
			target: document.body,
			props: {
				progress: { phase: 'applying', completed: 2, total: 4, currentItem: 'App A' },
				results: [],
				executing: true,
				executionError: null,
				onRetry: () => {},
				onReset: () => {}
			}
		});
		await tick();

		const progressbar = document.querySelector('[role="progressbar"]');
		expect(progressbar).not.toBeNull();
		expect(progressbar?.getAttribute('aria-valuenow')).toBe('50');
		expect(progressbar?.getAttribute('aria-valuemin')).toBe('0');
		expect(progressbar?.getAttribute('aria-valuemax')).toBe('100');
		expect(
			progressbar?.getAttribute('aria-label') || progressbar?.getAttribute('aria-labelledby')
		).toBeTruthy();

		await unmount(mounted);

		mounted = mount(StepResults, {
			target: document.body,
			props: {
				progress: null,
				results: [],
				executing: false,
				executionError: 'Batch request failed',
				onRetry: () => {},
				onReset: () => {}
			}
		});
		await tick();

		const alert = document.querySelector('[role="alert"]');
		expect(alert).not.toBeNull();
		expect(alert?.textContent).toContain('Batch request failed');

		await unmount(mounted);

		mounted = mount(StepResults, {
			target: document.body,
			props: {
				progress: null,
				results: [
					{
						itemId: 'a1',
						itemKind: 'app',
						itemName: 'App 1',
						status: 'success'
					},
					{
						itemId: 'a2',
						itemKind: 'app',
						itemName: 'App 2',
						status: 'success'
					}
				],
				executing: false,
				executionError: null,
				onRetry: () => {},
				onReset: () => {}
			}
		});
		await tick();

		const statuses = document.querySelectorAll('[role="status"]');
		expect(statuses).toHaveLength(1);
		expect(statuses[0].textContent).toContain('All 2 assignments applied successfully');
	});

	it('exposes progressbar semantics and one completion status region on BulkActionDialog', async () => {
		let resolveFetch!: (res: Response) => void;
		const fetchMock = vi.fn<typeof fetch>(
			() =>
				new Promise((resolve) => {
					resolveFetch = resolve;
				})
		);
		vi.stubGlobal('fetch', fetchMock);

		mounted = mount(BulkActionDialog, {
			target: document.body,
			props: {
				open: true,
				action: 'syncDevice',
				devices: [{ id: 'd1', deviceName: 'Fixture Device' }],
				onClose: () => {}
			}
		});
		await tick();

		const confirmButton = [...document.querySelectorAll<HTMLButtonElement>('dialog button')].find(
			(b) => b.textContent?.includes('1 Device')
		);
		expect(confirmButton).toBeDefined();
		confirmButton!.click();

		await vi.waitFor(() => {
			const bar = document.querySelector('[role="progressbar"]');
			expect(bar).not.toBeNull();
			expect(bar?.getAttribute('aria-valuenow')).toBe('0');
			expect(bar?.getAttribute('aria-valuemin')).toBe('0');
			expect(bar?.getAttribute('aria-valuemax')).toBe('100');
			expect(bar?.getAttribute('aria-label') || bar?.getAttribute('aria-labelledby')).toBeTruthy();
		});

		resolveFetch(Response.json({ responses: [{ id: 'd1', status: 204 }] }));

		await vi.waitFor(() => {
			const statuses = document.querySelectorAll('dialog [role="status"]');
			expect(statuses).toHaveLength(1);
			expect(statuses[0].textContent).toContain('1 succeeded');
			expect(statuses[0].textContent).toContain('of 1 total');
		});
	});

	it('exposes progressbar semantics on DeviceOverviewCard storage indicator', async () => {
		mounted = mount(DeviceOverviewCard, {
			target: document.body,
			props: { device: sampleDevice }
		});
		await tick();

		const bar = document.querySelector('[role="progressbar"]');
		expect(bar).not.toBeNull();
		expect(bar?.getAttribute('aria-valuenow')).toBe('75');
		expect(bar?.getAttribute('aria-valuemin')).toBe('0');
		expect(bar?.getAttribute('aria-valuemax')).toBe('100');
		expect(bar?.getAttribute('aria-label') || bar?.getAttribute('aria-labelledby')).toBeTruthy();
	});

	it('keeps a mounted status region in CommandPalette that announces empty search results', async () => {
		mounted = mount(CommandPalette, { target: document.body, intro: false });
		commandPalette.open();
		await tick();

		const statusBefore = document.querySelector('dialog [role="status"]');
		expect(statusBefore).not.toBeNull();

		const input = document.querySelector<HTMLInputElement>('dialog input');
		expect(input).not.toBeNull();
		input!.value = 'zzz-nonexistent-query';
		input!.dispatchEvent(new Event('input', { bubbles: true }));
		await tick();

		const statusAfter = document.querySelector('dialog [role="status"]');
		expect(statusAfter).toBe(statusBefore);
		expect(statusAfter?.textContent).toContain('No results found');
	});

	it('exposes role="alert" on AuthGuard sign-in errors while keeping popupBlocked as status', async () => {
		mockAuth.isAuthenticated = false;
		mockAuth.popupBlocked = true;
		mockAuth.error = 'Interactive sign-in failed';
		try {
			mounted = mount(AuthGuard, {
				target: document.body,
				props: { children: (() => {}) as never }
			});
			await tick();

			const status = document.querySelector('[role="status"]');
			expect(status?.textContent).toContain('blocked the sign-in pop-up');

			const alert = document.querySelector('[role="alert"]');
			expect(alert).not.toBeNull();
			expect(alert?.textContent).toContain('Interactive sign-in failed');
			expect(status?.contains(alert!)).toBe(false);
		} finally {
			mockAuth.isAuthenticated = true;
			mockAuth.popupBlocked = false;
			mockAuth.error = null;
		}
	});

	it('exposes role="alert" on StepReview conflict load errors', async () => {
		vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Conflict load failure')));
		mounted = mount(StepReview, {
			target: document.body,
			props: {
				wizard: createDefaultWizardState(),
				items: [{ kind: 'app', id: 'app-1', displayName: 'Fixture App' }],
				onReady: () => {},
				conflicts: [],
				onUpdateConflicts: () => {}
			}
		});

		await vi.waitFor(() => {
			const alert = document.querySelector('[role="alert"]');
			expect(alert).not.toBeNull();
			expect(alert?.textContent).toContain('Conflict load failure');
		});
	});

	it('exposes role="alert" on Settings consent errors', async () => {
		mounted = mount(SettingsPage, { target: document.body });
		await tick();

		const grantButton = [...document.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
			b.textContent?.trim().startsWith('Grant')
		);
		expect(grantButton).toBeDefined();
		grantButton!.click();

		await vi.waitFor(() => {
			const alert = document.querySelector('[role="alert"]');
			expect(alert).not.toBeNull();
			expect(alert?.textContent).toContain('Permission request was declined');
		});
	});

	it('keeps Skeleton decorative without announcing every placeholder', async () => {
		mounted = mount(Skeleton, {
			target: document.body,
			props: { width: '10rem', height: '1rem' }
		});
		await tick();

		expect(document.querySelector('[aria-hidden="true"]')).not.toBeNull();
		expect(document.querySelector('[role="status"]')).toBeNull();
		expect(document.querySelector('[role="alert"]')).toBeNull();
	});
});
