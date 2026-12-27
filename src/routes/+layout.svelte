<!-- SPDX-License-Identifier: AGPL-3.0-only -->
<script lang="ts">
	import { browser } from '$app/env';
	import { page } from '$app/state';
	import { onNavigate } from '$app/navigation';
	import { MediaQuery } from 'svelte/reactivity';
	import {
		LayoutDashboard,
		Grid3x3,
		Settings,
		Layers,
		Menu,
		X,
		LogIn,
		LogOut,
		Monitor
	} from 'lucide-svelte';
	import favicon from '#lib/assets/favicon.svg';
	import { auth, initAuth, login, logout } from '#lib/stores/auth.svelte';
	import { initTheme } from '#lib/stores/theme.svelte';
	import { handleGlobalKeydown, shortcuts } from '#lib/stores/shortcuts.svelte';
	import {
		BULK_ASSIGN_ROUTE,
		DASHBOARD_ROUTE,
		NAV_SECTIONS,
		getDocumentTitle
	} from '#lib/utils/route-metadata';
	import ToastContainer from '#lib/components/ui/ToastContainer.svelte';
	import TopBar from '#lib/components/ui/TopBar.svelte';
	import Avatar from '#lib/components/ui/Avatar.svelte';
	import CommandPalette from '#lib/components/ui/CommandPalette.svelte';
	import ShortcutsDialog from '#lib/components/ui/ShortcutsDialog.svelte';
	import '../app.css';

	let { children } = $props();

	// ─── MSAL Popup Redirect Bridge ──────────────────────────────
	// MSAL v5 uses BroadcastChannel to communicate between popup and parent.
	// When Azure AD redirects the popup back with auth params, we call
	// broadcastResponseToMainFrame() to relay the response to the parent window.
	// The popup then closes itself. No full app rendering needed.
	//
	// Detection mirrors MSAL's own parseAuthResponseFromUrl(): check for the
	// "state" parameter in both hash and query string, since Azure AD may
	// return the response in either location depending on response_mode.
	const isPopupRedirect =
		browser &&
		window.opener !== null &&
		(new URLSearchParams(window.location.hash.substring(1)).has('state') ||
			new URLSearchParams(window.location.search).has('state'));

	if (isPopupRedirect) {
		import('@azure/msal-browser/redirect-bridge').then(({ broadcastResponseToMainFrame }) => {
			broadcastResponseToMainFrame()
				.catch((error: unknown) => {
					console.error('MSAL popup bridge failed:', error);
				})
				.finally(() => {
					// Ensure the popup closes even if broadcast failed
					try {
						window.close();
					} catch {
						// window.close() may be blocked by the browser
					}
				});
		});
	}

	let sidebarOpen = $state(false);
	const mobile = new MediaQuery('(width < 48rem)');

	const DashboardIcon = DASHBOARD_ROUTE.icon;
	const BulkAssignIcon = BULK_ASSIGN_ROUTE.icon;

	// Mobile bottom nav items
	const mobileNavItems = [
		{ href: '/', label: 'Home', icon: LayoutDashboard },
		{ href: '/apps', label: 'Apps', icon: Grid3x3 },
		{ href: '/devices', label: 'Devices', icon: Monitor },
		{ href: '/profiles', label: 'Profiles', icon: Settings },
		{ href: '/assign', label: 'Assign', icon: Layers }
	];

	function isActive(href: string): boolean {
		if (href === '/') return page.url.pathname === '/';
		return page.url.pathname === href || page.url.pathname.startsWith(`${href}/`);
	}

	const documentTitle = $derived(getDocumentTitle(page.url.pathname));

	// Initialize auth and theme on client-side hydration.
	// Skip in popup redirects — the parent window reads the popup URL directly.
	$effect(() => {
		if (browser && !isPopupRedirect) {
			initAuth();
			initTheme();
		}
	});

	// Close sidebar on route change (mobile)
	$effect(() => {
		const _pathname = page.url.pathname;
		void _pathname;
		sidebarOpen = false;
	});

	// ─── View Transitions ─────────────────────────────────────────
	onNavigate((navigation) => {
		if (!document.startViewTransition) return;
		return new Promise((resolve) => {
			document.startViewTransition(async () => {
				resolve();
				await navigation.complete;
			});
		});
	});
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<title>{documentTitle}</title>
</svelte:head>

<svelte:window onkeydown={handleGlobalKeydown} />

{#if isPopupRedirect}
	<!-- MSAL popup: broadcastResponseToMainFrame() relays the auth response
	     to the parent window via BroadcastChannel, then this popup closes. -->
{:else}
	<div class="bg-canvas min-h-screen">
		<a
			href="#main-content"
			class="bg-accent text-on-accent sr-only fixed top-3 left-3 z-60 rounded-lg px-4 py-2 text-sm font-medium shadow-lg focus:not-sr-only"
		>
			Skip to main content
		</a>

		<!-- Mobile top bar -->
		<div class="bg-sidebar fixed top-0 right-0 left-0 z-40 flex h-14 items-center px-4 md:hidden">
			<button
				type="button"
				onclick={() => (sidebarOpen = !sidebarOpen)}
				class="-ml-1.5 inline-flex size-9 items-center justify-center rounded-lg text-white/80 hover:text-white"
				aria-label="Toggle menu"
				aria-expanded={sidebarOpen}
				aria-controls="sidebar"
			>
				{#if sidebarOpen}
					<X size={24} />
				{:else}
					<Menu size={24} />
				{/if}
			</button>
			<span class="ml-3 text-sm font-semibold text-white">Intune Assignments</span>
		</div>

		<!-- Mobile backdrop -->
		{#if sidebarOpen}
			<button
				type="button"
				class="fixed inset-0 z-40 bg-black/50 md:hidden"
				onclick={() => (sidebarOpen = false)}
				aria-label="Close menu"
				tabindex="-1"
			></button>
		{/if}

		<!-- Sidebar -->
		<aside
			id="sidebar"
			aria-label="Sidebar"
			inert={mobile.current && !sidebarOpen}
			class="bg-sidebar fixed top-0 left-0 z-50 flex h-full w-60 flex-col transition-transform duration-200 ease-out md:translate-x-0 {sidebarOpen
				? 'max-md:translate-x-0'
				: 'max-md:invisible max-md:-translate-x-full'}"
			style="background-image: linear-gradient(180deg, var(--color-sidebar-top) 0%, var(--color-sidebar) 100%);"
		>
			<!-- Logo area -->
			<div class="flex h-14 items-center gap-2 px-5">
				<div class="bg-accent flex h-8 w-8 items-center justify-center rounded-lg">
					<Layers size={18} class="text-on-accent" />
				</div>
				<span class="text-sm font-semibold text-white">Intune Assignments</span>
			</div>

			<!-- Dashboard link -->
			<nav aria-label="Overview" class="mt-3 px-3">
				<a
					href={DASHBOARD_ROUTE.href}
					aria-current={isActive(DASHBOARD_ROUTE.href) ? 'page' : undefined}
					class="flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors {isActive(
						DASHBOARD_ROUTE.href
					)
						? 'bg-sidebar-active text-white'
						: 'hover:bg-sidebar-hover text-white/70 hover:text-white'}"
				>
					<DashboardIcon size={18} />
					{DASHBOARD_ROUTE.sidebarLabel}
				</a>
			</nav>

			<!-- Grouped navigation -->
			<nav aria-label="Sidebar navigation" class="mt-2 flex flex-1 flex-col gap-4 px-3">
				{#each NAV_SECTIONS as section (section.label)}
					<div>
						<p class="mb-1 px-3 text-[10px] font-semibold tracking-wider text-white/40 uppercase">
							{section.label}
						</p>
						<div class="space-y-0.5">
							{#each section.items as item (item.href)}
								{const Icon = $derived(item.icon)}
								<a
									href={item.href}
									aria-current={isActive(item.href) ? 'page' : undefined}
									class="flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors {isActive(
										item.href
									)
										? 'bg-sidebar-active text-white'
										: 'hover:bg-sidebar-hover text-white/70 hover:text-white'}"
								>
									<Icon size={18} />
									{item.sidebarLabel}
								</a>
							{/each}
						</div>
					</div>
				{/each}

				<!-- Bulk Assign CTA -->
				<div class="border-sidebar-border border-t pt-3">
					<a
						href={BULK_ASSIGN_ROUTE.href}
						aria-current={isActive(BULK_ASSIGN_ROUTE.href) ? 'page' : undefined}
						class="flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors {isActive(
							BULK_ASSIGN_ROUTE.href
						)
							? 'bg-sidebar-active text-white'
							: 'border-accent/30 text-sidebar-cta hover:bg-sidebar-hover border hover:text-white'}"
					>
						<BulkAssignIcon size={18} />
						{BULK_ASSIGN_ROUTE.sidebarLabel}
					</a>
				</div>
			</nav>

			<!-- Auth area -->
			<div class="border-sidebar-border border-t p-4">
				{#if auth.isAuthenticated && auth.account}
					<div class="mb-3 flex items-center gap-3 px-1">
						<Avatar name={auth.account.name ?? 'User'} size="sm" />
						<div class="min-w-0">
							<p class="truncate text-sm font-medium text-white">
								{auth.account.name ?? 'User'}
							</p>
							<p class="truncate text-xs text-white/40">
								{auth.account.username}
							</p>
						</div>
					</div>
					<button
						type="button"
						onclick={() => logout()}
						class="hover:bg-sidebar-hover flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-white/60 hover:text-white"
					>
						<LogOut size={16} />
						<span>Sign out</span>
					</button>
				{:else if !auth.isInitializing}
					<button
						type="button"
						onclick={login}
						disabled={auth.isSigningIn}
						class="hover:bg-sidebar-hover flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm text-white/70 hover:text-white"
					>
						<LogIn size={18} class="shrink-0" />
						<span>
							{auth.popupBlocked ? 'Continue sign-in in this tab' : 'Sign in with Microsoft'}
						</span>
					</button>
				{/if}
			</div>
		</aside>

		<!-- Main content -->
		<main
			id="main-content"
			tabindex="-1"
			class="min-h-screen pt-14 pb-20 focus:outline-none md:ml-60 md:pt-0 md:pb-0"
		>
			<TopBar />
			<div class="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8">
				{@render children()}
			</div>
		</main>

		<!-- Mobile bottom tab bar -->
		<nav
			class="border-border bg-surface/95 fixed right-0 bottom-0 left-0 z-40 flex h-16 items-center justify-around border-t backdrop-blur-sm md:hidden"
			aria-label="Mobile navigation"
		>
			{#each mobileNavItems as item (item.href)}
				{const Icon = $derived(item.icon)}
				<a
					href={item.href}
					aria-current={isActive(item.href) ? 'page' : undefined}
					class="flex flex-col items-center gap-0.5 px-3 py-1 text-[10px] font-medium transition-colors {isActive(
						item.href
					)
						? 'text-accent'
						: 'text-muted'}"
				>
					<Icon size={20} />
					{item.label}
				</a>
			{/each}
		</nav>

		<ToastContainer />
		<CommandPalette />
		<ShortcutsDialog open={shortcuts.dialogOpen} onclose={() => (shortcuts.dialogOpen = false)} />
	</div>
{/if}
