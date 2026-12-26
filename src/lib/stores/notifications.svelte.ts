// SPDX-License-Identifier: AGPL-3.0-only

import { browser } from '$app/env';

// ─── Types ──────────────────────────────────────────────────────────

export type NotificationType = 'success' | 'error' | 'warning' | 'info';

export interface Notification {
	id: string;
	type: NotificationType;
	title: string;
	message?: string;
	persistent: boolean;
	paused: boolean;
	durationMs: number;
	createdAt: number;
}

interface TimerState {
	timer: ReturnType<typeof setTimeout> | null;
	startedAt: number | null;
	remainingMs: number;
}

// ─── State ──────────────────────────────────────────────────────────

let items = $state<Notification[]>([]);
let nextId = 0;

// eslint-disable-next-line svelte/prefer-svelte-reactivity
const timers = new Map<string, TimerState>();

const AUTO_DISMISS_MS = 5000;
const MAX_VISIBLE = 5;

// ─── Helpers ────────────────────────────────────────────────────────

function clearTimer(id: string): void {
	const entry = timers.get(id);
	if (entry?.timer) {
		clearTimeout(entry.timer);
	}
	timers.delete(id);
}

function scheduleTimer(id: string, durationMs: number): void {
	clearTimer(id);
	if (!browser || durationMs <= 0) return;

	const timer = setTimeout(() => dismiss(id), durationMs);
	timers.set(id, {
		timer,
		startedAt: Date.now(),
		remainingMs: durationMs
	});
}

// ─── Read-only export ───────────────────────────────────────────────

export const notifications = {
	get items() {
		return items;
	}
};

// ─── Actions ────────────────────────────────────────────────────────

export function notify(params: {
	type: NotificationType;
	title: string;
	message?: string;
	persistent?: boolean;
}): string {
	const id = `toast-${++nextId}`;
	const persistent = params.persistent ?? params.type === 'error';
	const durationMs = persistent ? 0 : AUTO_DISMISS_MS;

	const notification: Notification = {
		id,
		type: params.type,
		title: params.title,
		message: params.message,
		persistent,
		paused: false,
		durationMs,
		createdAt: Date.now()
	};

	const next = [notification, ...items];
	for (const dropped of next.slice(MAX_VISIBLE)) {
		clearTimer(dropped.id);
	}
	items = next.slice(0, MAX_VISIBLE);

	if (!persistent) {
		scheduleTimer(id, durationMs);
	}

	return id;
}

export function notifySuccess(title: string, message?: string): string {
	return notify({ type: 'success', title, message });
}

export function notifyError(title: string, message?: string): string {
	return notify({ type: 'error', title, message, persistent: true });
}

export function notifyWarning(title: string, message?: string): string {
	return notify({ type: 'warning', title, message });
}

export function pauseToast(id: string): void {
	const item = items.find((n) => n.id === id);
	if (!item || item.persistent || item.paused) return;

	const entry = timers.get(id);
	if (entry?.timer) {
		clearTimeout(entry.timer);
		entry.timer = null;
		const elapsed = entry.startedAt !== null ? Date.now() - entry.startedAt : 0;
		entry.remainingMs = Math.max(0, entry.remainingMs - elapsed);
		entry.startedAt = null;
	}

	item.paused = true;
}

export function resumeToast(id: string): void {
	const item = items.find((n) => n.id === id);
	if (!item || item.persistent || !item.paused) return;

	item.paused = false;

	const entry = timers.get(id);
	if (!entry) return;
	if (entry.remainingMs <= 0) {
		dismiss(id);
		return;
	}

	if (browser) {
		entry.timer = setTimeout(() => dismiss(id), entry.remainingMs);
		entry.startedAt = Date.now();
	}
}

export function setToastPersistent(id: string, persistent: boolean): void {
	const item = items.find((n) => n.id === id);
	if (!item || item.persistent === persistent) return;

	item.persistent = persistent;
	item.paused = false;

	if (persistent) {
		clearTimer(id);
	} else {
		const duration = item.durationMs > 0 ? item.durationMs : AUTO_DISMISS_MS;
		item.durationMs = duration;
		scheduleTimer(id, duration);
	}
}

export function dismiss(id: string): void {
	clearTimer(id);
	items = items.filter((n) => n.id !== id);
}
