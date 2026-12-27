<!-- SPDX-License-Identifier: AGPL-3.0-only -->
<script lang="ts">
	import type { IconComponent } from '#lib/types/ui';
	import type { Snippet } from 'svelte';
	import { ChevronDown } from 'lucide-svelte';

	interface MenuItem {
		id: string;
		label: string;
		icon?: IconComponent;
	}

	interface Props {
		items: MenuItem[];
		selected?: string;
		label?: string;
		onselect: (id: string) => void;
		trigger?: Snippet;
	}

	const { items, selected, label = 'Options', onselect, trigger }: Props = $props();

	const panelId = $props.id();
	let open = $state(false);
	let menuEl: HTMLDivElement;
	let triggerEl: HTMLButtonElement;

	function closeAndFocus() {
		open = false;
		triggerEl.focus();
	}

	function handleSelect(id: string) {
		closeAndFocus();
		onselect(id);
	}

	function handleClickOutside(event: MouseEvent) {
		if (menuEl && !menuEl.contains(event.target as Node)) {
			open = false;
		}
	}

	function handleFocusOut(event: FocusEvent) {
		if (event.relatedTarget && !menuEl.contains(event.relatedTarget as Node)) open = false;
	}

	function handleKeydown(event: KeyboardEvent) {
		if (
			!open ||
			event.key !== 'Escape' ||
			!(event.target instanceof Node) ||
			!menuEl.contains(event.target)
		)
			return;
		event.preventDefault();
		event.stopPropagation();
		closeAndFocus();
	}
</script>

<svelte:window onclick={handleClickOutside} onkeydowncapture={handleKeydown} />

<div class="relative" bind:this={menuEl} onfocusout={handleFocusOut}>
	<button
		type="button"
		bind:this={triggerEl}
		onclick={() => (open = !open)}
		class={trigger
			? undefined
			: 'border-border-control bg-surface text-ink hover:bg-canvas hover:border-border-control-hover inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium shadow-sm transition-colors'}
		aria-expanded={open}
		aria-controls={panelId}
	>
		{#if trigger}
			{@render trigger()}
		{:else}
			{label}
			<ChevronDown size={14} class="text-muted transition-transform {open ? 'rotate-180' : ''}" />
		{/if}
	</button>

	<div
		id={panelId}
		hidden={!open}
		class="border-border bg-surface animate-slide-down absolute right-0 z-50 mt-1 min-w-44 overflow-hidden rounded-xl border p-1 shadow-lg"
	>
		{#if open}
			{#each items as item (item.id)}
				{const Icon = $derived(item.icon)}
				<button
					type="button"
					aria-current={selected === item.id ? true : undefined}
					onclick={() => handleSelect(item.id)}
					class="hover:bg-canvas flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors {selected ===
					item.id
						? 'text-accent font-medium'
						: 'text-ink'}"
				>
					{#if Icon}
						<Icon size={16} class="text-muted" />
					{/if}
					{item.label}
				</button>
			{/each}
		{/if}
	</div>
</div>
