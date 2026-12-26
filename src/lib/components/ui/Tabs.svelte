<!-- SPDX-License-Identifier: AGPL-3.0-only -->
<script module lang="ts">
	function tabElementId(listId: string, tabId: string) {
		return `${listId}-tab-${tabId}`;
	}

	function panelElementId(listId: string, tabId: string) {
		return `${listId}-panel-${tabId}`;
	}

	/** Attributes for the active panel rendered by a Tabs caller. */
	export function tabPanel(listId: string, tabId: string) {
		return {
			id: panelElementId(listId, tabId),
			role: 'tabpanel' as const,
			'aria-labelledby': tabElementId(listId, tabId),
			tabindex: 0
		};
	}
</script>

<script lang="ts">
	interface Tab {
		id: string;
		label: string;
	}

	interface Props {
		id: string;
		tabs: Tab[];
		active: string;
		onchange: (id: string) => void;
	}

	const { id, tabs, active, onchange }: Props = $props();

	let tabListEl: HTMLDivElement;
	let indicatorStyle = $state('');
	let focusedTab = $state<string | null>(null);

	function moveFocus(event: KeyboardEvent, index: number) {
		let next: number;
		switch (event.key) {
			case 'ArrowLeft':
				next = (index - 1 + tabs.length) % tabs.length;
				break;
			case 'ArrowRight':
				next = (index + 1) % tabs.length;
				break;
			case 'Home':
				next = 0;
				break;
			case 'End':
				next = tabs.length - 1;
				break;
			default:
				return;
		}
		event.preventDefault();
		tabListEl.querySelectorAll<HTMLButtonElement>('[role="tab"]')[next]?.focus();
	}

	function leaveTabList(event: FocusEvent) {
		if (!tabListEl.contains(event.relatedTarget as Node | null)) focusedTab = null;
	}

	function updateIndicator(tabId: string) {
		if (!tabListEl) return;
		const btn = tabListEl.querySelector(`[data-tab-id="${tabId}"]`) as HTMLButtonElement | null;
		if (!btn) return;
		const listRect = tabListEl.getBoundingClientRect();
		const btnRect = btn.getBoundingClientRect();
		indicatorStyle = `left: ${btnRect.left - listRect.left}px; width: ${btnRect.width}px;`;
	}

	$effect(() => {
		updateIndicator(active);
	});
</script>

<div
	role="tablist"
	aria-label="Views"
	class="border-border relative flex gap-4 border-b"
	bind:this={tabListEl}
	onfocusout={leaveTabList}
>
	{#each tabs as tab, i (tab.id)}
		<button
			id={tabElementId(id, tab.id)}
			type="button"
			role="tab"
			data-tab-id={tab.id}
			aria-selected={active === tab.id}
			aria-controls={panelElementId(id, tab.id)}
			tabindex={(focusedTab ?? active) === tab.id ? 0 : -1}
			onfocus={() => (focusedTab = tab.id)}
			onkeydown={(event) => moveFocus(event, i)}
			class="relative px-1 pt-1 pb-2.5 text-sm transition-colors {active === tab.id
				? 'text-accent font-medium'
				: 'text-muted hover:text-ink'}"
			onclick={() => onchange(tab.id)}
		>
			{tab.label}
		</button>
	{/each}
	<!-- Animated underline -->
	<div
		class="bg-accent absolute bottom-0 h-0.5 transition-all duration-200 ease-out"
		style={indicatorStyle}
		aria-hidden="true"
	></div>
</div>

{#each tabs as tab (tab.id)}
	{#if tab.id !== active}
		<div {...tabPanel(id, tab.id)} hidden></div>
	{/if}
{/each}
