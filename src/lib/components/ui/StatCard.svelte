<!-- SPDX-License-Identifier: AGPL-3.0-only -->
<script lang="ts">
	import { browser } from '$app/env';

	interface Props {
		label: string;
		value: number | string;
		detail?: string;
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		icon: any;
	}

	const { label, value, detail, icon: Icon }: Props = $props();

	let displayValue = $state('0');

	const isLongValue = $derived(typeof value === 'string' && value.length > 6);

	$effect(() => {
		if (!browser || typeof value !== 'number' || value === 0) {
			displayValue = String(value);
			return;
		}

		const target = value;
		const duration = 400;
		const start = performance.now();

		function tick(now: number) {
			const elapsed = now - start;
			const progress = Math.min(elapsed / duration, 1);
			// ease-out
			const eased = 1 - Math.pow(1 - progress, 3);
			displayValue = String(Math.round(target * eased));
			if (progress < 1) requestAnimationFrame(tick);
		}

		requestAnimationFrame(tick);
	});
</script>

<div class="panel-raised flex items-center gap-4 transition-shadow hover:shadow-lg">
	<div class="bg-accent-light flex h-12 w-12 shrink-0 items-center justify-center rounded-xl">
		<Icon size={22} class="text-accent" />
	</div>
	<div class="min-w-0">
		<p
			class="text-ink leading-[1.1] font-semibold tabular-nums {isLongValue
				? 'text-2xl'
				: 'text-3xl'}"
		>
			{displayValue}
		</p>
		<p class="text-ink-faint mt-1 text-sm">{label}</p>
		{#if detail}
			<p class="text-muted mt-0.5 text-xs">{detail}</p>
		{/if}
	</div>
</div>
