<!-- SPDX-License-Identifier: AGPL-3.0-only -->
<script lang="ts">
	import Toast from './Toast.svelte';
	import { notifications, dismiss } from '#lib/stores/notifications.svelte';

	const alertNotifications = $derived(
		notifications.items.filter((n) => n.type === 'error' || n.type === 'warning')
	);
	const statusNotifications = $derived(
		notifications.items.filter((n) => n.type === 'success' || n.type === 'info')
	);
</script>

<section
	aria-label="Notifications"
	class="pointer-events-none fixed top-4 right-4 z-[100] flex flex-col"
>
	<div class="flex flex-col gap-2">
		{#each alertNotifications as notification (notification.id)}
			<Toast {notification} onDismiss={dismiss} />
		{/each}
	</div>
	<div
		aria-live="polite"
		aria-relevant="additions text"
		class="flex flex-col gap-2 {alertNotifications.length > 0 && statusNotifications.length > 0
			? 'mt-2'
			: ''}"
	>
		{#each statusNotifications as notification (notification.id)}
			<Toast {notification} onDismiss={dismiss} />
		{/each}
	</div>
</section>
