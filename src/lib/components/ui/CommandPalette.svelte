<!-- SPDX-License-Identifier: AGPL-3.0-only -->
<script lang="ts">
	import type { IconComponent } from '#lib/types/ui';
	import { goto } from '$app/navigation';
	import { Sun, Moon, LogOut, Search } from 'lucide-svelte';
	import { commandPalette } from '#lib/stores/command-palette.svelte';
	import { setTheme } from '#lib/stores/theme.svelte';
	import { logout } from '#lib/stores/auth.svelte';
	import { TOP_LEVEL_ROUTES } from '#lib/utils/route-metadata';
	import Kbd from './Kbd.svelte';

	const paletteId = $props.id();
	const listboxId = `${paletteId}-listbox`;

	let dialogEl = $state<HTMLDialogElement>();
	let query = $state('');
	let selectedIndex = $state(0);

	function toIdToken(value: string): string {
		return value.replace(/[^A-Za-z0-9-]/g, (ch) => `_${ch.codePointAt(0)!.toString(16)}_`);
	}

	function optionId(item: CommandItem): string {
		return `${paletteId}-option-${toIdToken(item.id)}`;
	}

	function groupId(group: string): string {
		return `${paletteId}-group-${toIdToken(group)}`;
	}

	interface CommandItem {
		id: string;
		label: string;
		group: string;
		icon: IconComponent;
		action: () => void;
		keywords?: string;
	}

	const navigationItems: CommandItem[] = TOP_LEVEL_ROUTES.map((route) => ({
		id: `nav-${route.id}`,
		label: route.title,
		group: 'Navigation',
		icon: route.icon,
		action: () => goto(route.href),
		keywords: route.keywords
	}));

	const actionItems: CommandItem[] = [
		{
			id: 'action-light',
			label: 'Switch to Light Mode',
			group: 'Actions',
			icon: Sun,
			action: () => setTheme('light'),
			keywords: 'theme'
		},
		{
			id: 'action-dark',
			label: 'Switch to Dark Mode',
			group: 'Actions',
			icon: Moon,
			action: () => setTheme('dark'),
			keywords: 'theme'
		},
		{
			id: 'action-signout',
			label: 'Sign Out',
			group: 'Actions',
			icon: LogOut,
			action: () => logout(),
			keywords: 'logout disconnect'
		}
	];

	const allItems = $derived([...navigationItems, ...actionItems, ...commandPalette.dynamicItems]);

	const filteredItems = $derived.by(() => {
		const q = query.trim().toLowerCase();
		if (!q) return allItems;
		return allItems.filter(
			(item) =>
				item.label.toLowerCase().includes(q) ||
				item.group.toLowerCase().includes(q) ||
				(item.keywords?.toLowerCase().includes(q) ?? false)
		);
	});

	const groupedItems = $derived.by(() => {
		const groups: Record<string, CommandItem[]> = {};
		for (const item of filteredItems) {
			if (!groups[item.group]) groups[item.group] = [];
			groups[item.group].push(item);
		}
		return groups;
	});

	const visibleItems = $derived(Object.values(groupedItems).flat());
	const selectedItem = $derived(visibleItems[selectedIndex]);
	const isExpanded = $derived(commandPalette.isOpen && visibleItems.length > 0);
	const activeDescendantId = $derived(
		isExpanded && selectedItem ? optionId(selectedItem) : undefined
	);

	function executeItem(item: CommandItem) {
		commandPalette.close();
		dialogEl?.close();
		item.action();
	}

	function handleKeydown(e: KeyboardEvent) {
		if (e.key === 'ArrowDown' && visibleItems.length > 0) {
			e.preventDefault();
			selectedIndex = Math.min(selectedIndex + 1, visibleItems.length - 1);
		} else if (e.key === 'ArrowUp') {
			e.preventDefault();
			selectedIndex = Math.max(selectedIndex - 1, 0);
		} else if (e.key === 'Enter') {
			e.preventDefault();
			if (selectedItem) executeItem(selectedItem);
		}
	}

	$effect(() => {
		if (!dialogEl) return;
		if (commandPalette.isOpen && !dialogEl.open) {
			query = '';
			selectedIndex = 0;
			dialogEl.showModal();
		} else if (!commandPalette.isOpen && dialogEl.open) {
			dialogEl.close();
		}
	});

	// Reset selection when query changes
	$effect(() => {
		void query;
		selectedIndex = 0;
	});

	// Keep selection index within bounds if dynamic items change without a query change
	$effect(() => {
		if (visibleItems.length === 0) {
			selectedIndex = 0;
		} else if (selectedIndex >= visibleItems.length) {
			selectedIndex = visibleItems.length - 1;
		}
	});
</script>

<dialog
	bind:this={dialogEl}
	aria-label="Command palette"
	closedby="any"
	onclose={() => {
		if (!dialogEl?.open) commandPalette.close();
	}}
	class="border-border bg-surface animate-scale-in fixed top-[20%] mx-auto max-h-[80dvh] w-full max-w-lg overflow-hidden rounded-xl border p-0 shadow-lg backdrop:bg-black/50 backdrop:backdrop-blur-sm open:flex open:flex-col"
>
	<!-- Search input -->
	<div class="border-border flex items-center gap-3 border-b px-4">
		<Search size={18} class="text-muted shrink-0" />
		<input
			bind:value={query}
			role="combobox"
			aria-label="Search commands"
			aria-autocomplete="list"
			aria-expanded={isExpanded}
			aria-controls={listboxId}
			aria-activedescendant={activeDescendantId}
			onkeydown={handleKeydown}
			placeholder="Type a command or search..."
			class="text-ink placeholder:text-muted w-full bg-transparent py-3.5 text-sm focus:outline-none"
		/>
		<Kbd keys="Esc" />
	</div>

	<!-- Results -->
	<div class="max-h-80 overflow-y-auto p-2">
		<p class="sr-only" role="status">
			{visibleItems.length === 0
				? 'No results found'
				: query.trim() !== ''
					? `${visibleItems.length} ${visibleItems.length === 1 ? 'result' : 'results'}`
					: ''}
		</p>
		{#if visibleItems.length === 0}
			<p role="status" class="text-muted px-3 py-6 text-center text-sm">No results found</p>
		{/if}
		<div id={listboxId} role="listbox" aria-label="Commands" hidden={visibleItems.length === 0}>
			{#each Object.entries(groupedItems) as [group, items] (group)}
				<!-- biome-ignore lint/a11y/useSemanticElements: listbox option groups use role="group" rather than form <fieldset> -->
				<div role="group" aria-labelledby={groupId(group)} class="mb-1">
					<p
						id={groupId(group)}
						role="presentation"
						class="text-muted px-3 py-1.5 text-xs font-medium"
					>
						{group}
					</p>
					{#each items as item (item.id)}
						{const Icon = $derived(item.icon)}
						<button
							id={optionId(item)}
							type="button"
							role="option"
							aria-selected={item === selectedItem}
							tabindex={-1}
							onclick={() => executeItem(item)}
							class="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm transition-colors {item ===
							selectedItem
								? 'bg-accent text-on-accent'
								: 'text-ink hover:bg-canvas'}"
						>
							<Icon size={16} class={item === selectedItem ? 'text-on-accent' : 'text-muted'} />
							{item.label}
						</button>
					{/each}
				</div>
			{/each}
		</div>
	</div>
</dialog>
