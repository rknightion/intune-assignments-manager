<!-- SPDX-License-Identifier: AGPL-3.0-only -->
<script lang="ts">
	import type { AssignmentStatus } from '#lib/utils/filters';

	interface Props {
		options: { id: AssignmentStatus; label: string }[];
		value: AssignmentStatus;
		compact?: boolean;
	}

	let { options, value = $bindable(), compact = false }: Props = $props();
	const name = $props.id();
</script>

<fieldset class="flex gap-1">
	<legend class="sr-only">Assignment status</legend>
	{#each options as option (option.id)}
		<label class="cursor-pointer">
			<input type="radio" {name} value={option.id} bind:group={value} class="peer sr-only" />
			<span
				class="peer-focus-visible:outline-accent block rounded-full border text-xs font-medium transition-colors peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 {compact
					? 'px-2.5 py-1'
					: 'px-3 py-1.5'} {value === option.id
					? 'border-accent bg-accent text-on-accent'
					: 'border-border text-ink-faint hover:border-accent hover:text-accent'}"
			>
				{option.label}
			</span>
		</label>
	{/each}
</fieldset>
