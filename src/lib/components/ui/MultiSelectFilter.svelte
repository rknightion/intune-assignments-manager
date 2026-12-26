<!-- SPDX-License-Identifier: AGPL-3.0-only -->
<script lang="ts">
	import { ChevronDown, X } from 'lucide-svelte';
	import type { FilterOption } from '#lib/utils/filters';

	interface Props {
		label: string;
		options: FilterOption[];
		selected?: string[];
		onchange?: (selected: string[]) => void;
	}

	let { label, options, selected = $bindable([]), onchange }: Props = $props();

	const panelId = $props.id();
	let open = $state(false);
	let menuEl: HTMLDivElement;
	let triggerEl: HTMLButtonElement;

	const activeCount = $derived(selected.length);

	function toggle(id: string) {
		if (selected.includes(id)) {
			selected = selected.filter((s) => s !== id);
		} else {
			selected = [...selected, id];
		}
		onchange?.(selected);
	}

	function clear() {
		triggerEl.focus();
		selected = [];
		onchange?.(selected);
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
		open = false;
		triggerEl.focus();
	}
</script>

<svelte:window onclick={handleClickOutside} onkeydowncapture={handleKeydown} />

<div class="relative" bind:this={menuEl} onfocusout={handleFocusOut}>
	<button
		type="button"
		bind:this={triggerEl}
		onclick={() => (open = !open)}
		class="bg-surface hover:bg-canvas inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium shadow-sm transition-colors {activeCount >
		0
			? 'border-accent text-accent'
			: 'border-border-control text-ink hover:border-border-control-hover'}"
		aria-expanded={open}
		aria-controls={panelId}
	>
		{label}
		{#if activeCount > 0}
			<span
				class="bg-accent text-on-accent flex h-5 min-w-5 items-center justify-center rounded-full px-1 text-[10px] font-bold"
			>
				{activeCount}
			</span>
		{:else}
			<ChevronDown size={14} class="text-muted transition-transform {open ? 'rotate-180' : ''}" />
		{/if}
	</button>

	<div
		id={panelId}
		hidden={!open}
		class="border-border bg-surface animate-slide-down absolute left-0 z-50 mt-1 min-w-48 overflow-hidden rounded-xl border p-1 shadow-lg"
	>
		{#if open}
			<fieldset>
				<legend class="sr-only">{label}</legend>
				{#each options as option (option.id)}
					{const Icon = $derived(option.icon)}
					<label
						class="hover:bg-canvas flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm transition-colors"
					>
						<input
							type="checkbox"
							class="accent-accent h-3.5 w-3.5 rounded"
							checked={selected.includes(option.id)}
							onchange={() => toggle(option.id)}
						/>
						{#if Icon}
							<Icon size={15} class="text-muted" />
						{/if}
						<span class={selected.includes(option.id) ? 'text-accent font-medium' : 'text-ink'}>
							{option.label}
						</span>
					</label>
				{/each}
			</fieldset>

			{#if activeCount > 0}
				<div class="border-border mt-1 border-t pt-1">
					<button
						type="button"
						onclick={clear}
						class="text-muted hover:text-ink flex w-full items-center gap-2 rounded-lg px-3 py-1.5 text-xs transition-colors"
					>
						<X size={12} />
						Clear filters
					</button>
				</div>
			{/if}
		{/if}
	</div>
</div>
