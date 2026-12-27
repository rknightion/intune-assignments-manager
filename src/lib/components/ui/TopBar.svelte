<!-- SPDX-License-Identifier: AGPL-3.0-only -->
<script lang="ts">
	import { page } from '$app/state';
	import { ChevronRight, Search } from 'lucide-svelte';
	import ThemeToggle from './ThemeToggle.svelte';
	import Kbd from './Kbd.svelte';
	import Tooltip from './Tooltip.svelte';
	import { commandPalette } from '#lib/stores/command-palette.svelte';
	import { getBreadcrumbs } from '#lib/utils/route-metadata';

	const breadcrumbs = $derived(getBreadcrumbs(page.url.pathname));
</script>

<div
	class="border-border bg-surface/80 sticky top-0 z-30 hidden border-b backdrop-blur-sm md:block"
>
	<div class="mx-auto flex h-12 max-w-6xl items-center justify-between px-4 sm:px-6 lg:px-8">
		<!-- Breadcrumbs -->
		<nav aria-label="Breadcrumb" class="flex items-center text-sm">
			<ol class="flex items-center gap-1">
				{#each breadcrumbs as crumb, i (crumb.href ?? crumb.label)}
					<li class="flex items-center gap-1">
						{#if i > 0}
							<ChevronRight size={14} class="text-muted" aria-hidden="true" />
						{/if}
						{#if i === breadcrumbs.length - 1}
							<span class="text-ink font-medium" aria-current="page">{crumb.label}</span>
						{:else if crumb.href}
							<a
								href={crumb.href}
								class="text-muted hover:text-ink inline-flex min-h-6 items-center transition-colors"
							>
								{crumb.label}
							</a>
						{:else}
							<span class="text-muted">{crumb.label}</span>
						{/if}
					</li>
				{/each}
			</ol>
		</nav>

		<!-- Right side actions -->
		<div class="flex items-center gap-2">
			<Tooltip text="Theme" position="bottom">
				{#snippet children(descriptionId)}
					<ThemeToggle describedBy={descriptionId} />
				{/snippet}
			</Tooltip>

			<button
				type="button"
				onclick={() => commandPalette.open()}
				class="border-border-control bg-canvas text-muted hover:border-border-control-hover hover:text-ink inline-flex items-center gap-2 rounded-lg border px-3 py-1.5 text-sm transition-colors"
				aria-label="Open command palette"
			>
				<Search size={14} />
				<span class="hidden lg:inline">Search...</span>
				<Kbd keys="⌘K" />
			</button>
		</div>
	</div>
</div>
