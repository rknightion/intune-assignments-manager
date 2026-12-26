<!-- SPDX-License-Identifier: AGPL-3.0-only -->
<script lang="ts">
	import type { Snippet } from 'svelte';

	interface Props {
		text: string;
		position?: 'top' | 'bottom' | 'left' | 'right';
		children: Snippet<[descriptionId: string]>;
	}

	const { text, position = 'top', children }: Props = $props();
	const id = $props.id();
	let hovered = $state(false);
	let focused = $state(false);
	let dismissed = $state(false);
	const visible = $derived((hovered || focused) && !dismissed);

	const positionClasses: Record<string, string> = {
		top: 'bottom-full left-1/2 -translate-x-1/2 pb-2',
		bottom: 'top-full left-1/2 -translate-x-1/2 pt-2',
		left: 'right-full top-1/2 -translate-y-1/2 pr-2',
		right: 'left-full top-1/2 -translate-y-1/2 pl-2'
	};

	function leaveHover(event: PointerEvent) {
		if (event.pointerType === 'touch') return;
		hovered = false;
		if (!focused) dismissed = false;
	}

	function leaveFocus(event: FocusEvent) {
		if ((event.currentTarget as HTMLElement).contains(event.relatedTarget as Node | null)) return;
		focused = false;
		if (!hovered) dismissed = false;
	}

	function dismiss(event: KeyboardEvent) {
		if (event.key !== 'Escape' || !visible) return;
		dismissed = true;
		if (focused) {
			event.preventDefault();
			event.stopPropagation();
		}
	}
</script>

<svelte:window onkeydowncapture={dismiss} />

<div
	role="presentation"
	class="relative inline-flex"
	onpointerenter={(event) => {
		if (event.pointerType !== 'touch') hovered = true;
	}}
	onpointerleave={leaveHover}
	onfocusin={() => (focused = true)}
	onfocusout={leaveFocus}
>
	{@render children(id)}
	<div hidden={!visible} class="absolute z-50 {positionClasses[position]}">
		<div
			{id}
			role="tooltip"
			class="bg-ink text-surface rounded-lg px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shadow-md"
		>
			{text}
		</div>
	</div>
</div>
