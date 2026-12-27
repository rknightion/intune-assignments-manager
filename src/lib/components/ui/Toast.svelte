<!-- SPDX-License-Identifier: AGPL-3.0-only -->
<script lang="ts">
	import { onDestroy } from 'svelte';
	import { X, CheckCircle, XCircle, AlertTriangle, Info, Pin } from 'lucide-svelte';
	import {
		pauseToast,
		resumeToast,
		setToastPersistent,
		type Notification
	} from '#lib/stores/notifications.svelte';

	interface Props {
		notification: Notification;
		onDismiss: (id: string) => void;
	}

	const { notification, onDismiss }: Props = $props();

	const iconConfig: Record<string, { icon: typeof CheckCircle; color: string }> = {
		success: { icon: CheckCircle, color: 'text-success' },
		error: { icon: XCircle, color: 'text-ember' },
		warning: { icon: AlertTriangle, color: 'text-warn' },
		info: { icon: Info, color: 'text-accent' }
	};

	const config = $derived(iconConfig[notification.type]);
	const role = $derived(
		notification.type === 'error' || notification.type === 'warning' ? 'alert' : 'status'
	);

	let toastEl = $state<HTMLDivElement>();
	let dismissed = $state(false);
	let hovered = false;
	let focused = false;
	let dismissTimer: ReturnType<typeof setTimeout> | undefined;

	onDestroy(() => {
		if (dismissTimer) clearTimeout(dismissTimer);
	});

	function syncPause() {
		if (dismissed || notification.persistent) return;
		if (hovered || focused) {
			pauseToast(notification.id);
		} else {
			resumeToast(notification.id);
		}
	}

	function handleTogglePin() {
		const nextPersistent = !notification.persistent;
		setToastPersistent(notification.id, nextPersistent);
		if (!nextPersistent) {
			syncPause();
		}
	}

	function handleControlKeydown(event: KeyboardEvent) {
		if (event.key === 'Escape') {
			event.preventDefault();
			event.stopPropagation();
			handleDismiss();
		}
	}

	function handleDismiss() {
		if (dismissed) return;
		dismissed = true;
		pauseToast(notification.id);
		dismissTimer = setTimeout(() => onDismiss(notification.id), 150);
	}

	$effect(() => {
		const el = toastEl;
		if (!el) return;

		const onMouseEnter = () => {
			hovered = true;
			syncPause();
		};
		const onMouseLeave = () => {
			hovered = false;
			syncPause();
		};
		const onFocusIn = () => {
			focused = true;
			syncPause();
		};
		const onFocusOut = (event: FocusEvent) => {
			if (el.contains(event.relatedTarget as Node | null)) return;
			focused = false;
			syncPause();
		};

		el.addEventListener('mouseenter', onMouseEnter);
		el.addEventListener('mouseleave', onMouseLeave);
		el.addEventListener('focusin', onFocusIn);
		el.addEventListener('focusout', onFocusOut);

		return () => {
			el.removeEventListener('mouseenter', onMouseEnter);
			el.removeEventListener('mouseleave', onMouseLeave);
			el.removeEventListener('focusin', onFocusIn);
			el.removeEventListener('focusout', onFocusOut);
		};
	});
</script>

<div
	bind:this={toastEl}
	{role}
	class="border-border bg-surface/95 pointer-events-auto w-80 overflow-hidden rounded-xl border shadow-lg backdrop-blur-sm {dismissed
		? 'animate-slide-out'
		: 'animate-slide-in-right'}"
>
	<div class="flex items-start gap-3 p-4">
		<config.icon size={20} class="mt-0.5 shrink-0 {config.color}" />
		<div class="min-w-0 flex-1">
			<p class="text-ink text-sm font-medium">{notification.title}</p>
			{#if notification.message}
				<p class="text-muted mt-0.5 text-xs">{notification.message}</p>
			{/if}
		</div>
		<div class="flex shrink-0 items-center gap-1">
			{#if notification.durationMs > 0}
				<button
					type="button"
					onclick={handleTogglePin}
					onkeydown={handleControlKeydown}
					aria-pressed={notification.persistent}
					aria-label={notification.persistent ? 'Resume auto-dismiss' : 'Keep notification open'}
					title={notification.persistent ? 'Resume auto-dismiss' : 'Keep notification open'}
					class="focus-visible:outline-accent inline-flex size-6 shrink-0 items-center justify-center rounded-md transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 {notification.persistent
						? 'bg-accent-light text-accent'
						: 'text-muted hover:text-ink'}"
				>
					<Pin size={14} />
				</button>
			{/if}
			<button
				type="button"
				onclick={handleDismiss}
				onkeydown={handleControlKeydown}
				class="text-muted hover:text-ink focus-visible:outline-accent inline-flex size-6 shrink-0 items-center justify-center rounded-md transition-colors focus-visible:outline-2 focus-visible:outline-offset-2"
				aria-label="Dismiss notification"
			>
				<X size={16} />
			</button>
		</div>
	</div>
	{#if !notification.persistent && notification.durationMs > 0}
		<div class="bg-border h-0.5">
			<div
				class="bg-accent/40 h-full"
				style="animation: countdownShrink {notification.durationMs}ms linear forwards; animation-play-state: {notification.paused
					? 'paused'
					: 'running'};"
			></div>
		</div>
	{/if}
</div>
