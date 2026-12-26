// @vitest-environment happy-dom
// SPDX-License-Identifier: AGPL-3.0-only

import { createRawSnippet, mount, tick, unmount } from 'svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';

const routeState = vi.hoisted(() => ({
	pathname: '/',
	params: { id: 'fixture-item' } as Record<string, string>
}));

const authState = vi.hoisted(() => ({
	isAuthenticated: false,
	isInitializing: false,
	isSigningIn: false,
	popupBlocked: false,
	error: null as string | null,
	account: null as { name?: string; username: string } | null
}));

const gotoMock = vi.hoisted(() => vi.fn(async (_href: string) => {}));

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
	goto: gotoMock
}));

vi.mock('#lib/stores/auth.svelte', () => ({
	auth: authState,
	initAuth: () => {},
	login: () => {},
	logout: () => {}
}));

import Layout from '../../src/routes/+layout.svelte';
import AuthGuard from '#lib/components/ui/AuthGuard.svelte';
import { commandPalette } from '#lib/stores/command-palette.svelte';

let mounted: ReturnType<typeof mount> | undefined;

async function mountLayout(pathname = '/') {
	routeState.pathname = pathname;
	const children = createRawSnippet(() => ({
		render: () => '<button type="button">Main action</button>'
	}));
	mounted = mount(Layout, { target: document.body, props: { children }, intro: false });
	await tick();
}

afterEach(async () => {
	commandPalette.close();
	commandPalette.clearDynamicItems();
	await tick();
	if (mounted) await unmount(mounted);
	mounted = undefined;
	document.head.replaceChildren();
	document.body.replaceChildren();
	gotoMock.mockClear();
	routeState.pathname = '/';
	authState.isAuthenticated = false;
	authState.isInitializing = false;
});

describe('shell navigation accessibility', () => {
	it('places a working skip link as the first focusable element targeting main content', async () => {
		await mountLayout('/apps');

		const focusables = [
			...document.querySelectorAll<HTMLElement>('a[href], button:not([disabled])')
		];
		expect(focusables.length).toBeGreaterThan(0);

		const firstLink = focusables[0] as HTMLAnchorElement;
		expect(firstLink.tagName).toBe('A');
		expect(firstLink.getAttribute('href')).toBe('#main-content');

		const main = document.querySelector<HTMLElement>('main#main-content');
		expect(main).not.toBeNull();
		expect(main?.getAttribute('tabindex')).toBe('-1');
		expect(main?.textContent).toContain('Main action');

		// Focusing the skip link target moves activeElement into main content.
		main?.focus();
		expect(document.activeElement).toBe(main);
	});

	it('gives every navigation landmark a distinct accessible name and marks active links', async () => {
		await mountLayout('/devices');

		const navs = [...document.querySelectorAll('nav')];
		const labels = navs.map((nav) => nav.getAttribute('aria-label'));
		expect(labels.every((label) => Boolean(label && label.trim().length > 0))).toBe(true);
		expect(new Set(labels).size).toBe(navs.length);

		const currentLinks = [...document.querySelectorAll('aside nav a[aria-current="page"]')].map(
			(link) => link.getAttribute('href')
		);
		expect(currentLinks).toEqual(['/devices']);

		const mobileCurrentLinks = [
			...document.querySelectorAll('nav[aria-label="Mobile navigation"] a[aria-current="page"]')
		].map((link) => link.getAttribute('href'));
		expect(mobileCurrentLinks).toEqual(['/devices']);
	});

	it('gives every top-level sidebar route a distinct document title and breadcrumb', async () => {
		await mountLayout('/');
		const sidebarHrefs = [
			...new Set(
				[...document.querySelectorAll('aside nav a[href]')].map((link) =>
					link.getAttribute('href')!
				)
			)
		];
		expect(sidebarHrefs.length).toBe(16);
		await unmount(mounted!);
		mounted = undefined;
		document.head.replaceChildren();
		document.body.replaceChildren();

		const titles = new Set<string>();
		const breadcrumbs = new Set<string>();

		for (const href of sidebarHrefs) {
			await mountLayout(href);
			const title = document.title.trim();
			const currentCrumb = document
				.querySelector('nav[aria-label="Breadcrumb"] [aria-current="page"]')
				?.textContent?.trim();

			expect(title.length, `Missing document title for ${href}`).toBeGreaterThan(0);
			expect(currentCrumb, `Missing current breadcrumb for ${href}`).toBeTruthy();

			titles.add(title);
			breadcrumbs.add(currentCrumb!);

			await unmount(mounted!);
			mounted = undefined;
			document.head.replaceChildren();
			document.body.replaceChildren();
		}

		expect(titles.size).toBe(sidebarHrefs.length);
		expect(breadcrumbs.size).toBe(sidebarHrefs.length);
	});

	it('renders nested breadcrumbs without broken links for non-routable intermediate segments', async () => {
		await mountLayout('/updates/rings/ring-1');

		expect(document.title).toContain('Update Ring');
		const breadcrumbNav = document.querySelector('nav[aria-label="Breadcrumb"]');
		const links = [...(breadcrumbNav?.querySelectorAll('a') ?? [])].map((link) =>
			link.getAttribute('href')
		);
		expect(links).toEqual(['/updates']);
		expect(breadcrumbNav?.textContent).toContain('Update Rings');
		expect(breadcrumbNav?.querySelector('[aria-current="page"]')?.textContent?.trim()).toBe(
			'ring-1'
		);
	});

	it('lists every sidebar destination in the command palette and navigates to each', async () => {
		await mountLayout('/');

		const sidebarHrefs = [
			...new Set(
				[...document.querySelectorAll('aside nav a[href]')].map((link) =>
					link.getAttribute('href')!
				)
			)
		];

		commandPalette.open();
		await tick();

		const paletteButtons = [
			...document.querySelectorAll<HTMLButtonElement>(
				'dialog[open][aria-label="Command palette"] button'
			)
		];

		const navigatedHrefs: string[] = [];
		for (const button of paletteButtons) {
			// Skip action items (theme / sign out) — trigger each and check goto targets.
			button.click();
			await tick();
			if (gotoMock.mock.calls.length > 0) {
				const lastCall = gotoMock.mock.calls[gotoMock.mock.calls.length - 1];
				navigatedHrefs.push(lastCall[0]);
			}
			gotoMock.mockClear();
			commandPalette.open();
			await tick();
		}

		for (const href of sidebarHrefs) {
			expect(navigatedHrefs, `Command palette is missing sidebar destination ${href}`).toContain(
				href
			);
		}
	});
});

describe('AuthGuard heading hierarchy', () => {
	it('renders an h1 in both initializing and signed-out states', async () => {
		const children = createRawSnippet(() => ({ render: () => '<p>Protected</p>' }));

		authState.isInitializing = true;
		authState.isAuthenticated = false;
		routeState.pathname = '/apps';
		mounted = mount(AuthGuard, { target: document.body, props: { children }, intro: false });
		await tick();

		const loadingHeading = document.querySelector('h1');
		expect(loadingHeading).not.toBeNull();
		expect(loadingHeading?.textContent?.trim()).toContain('Applications');

		await unmount(mounted);
		mounted = undefined;
		document.body.replaceChildren();

		authState.isInitializing = false;
		authState.isAuthenticated = false;
		mounted = mount(AuthGuard, { target: document.body, props: { children }, intro: false });
		await tick();

		const signedOutHeading = document.querySelector('h1');
		expect(signedOutHeading).not.toBeNull();
		expect(signedOutHeading?.textContent?.trim()).toBe('Sign in required');
		expect(document.querySelector('h2')).toBeNull();
	});
});
