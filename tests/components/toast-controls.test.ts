// SPDX-License-Identifier: AGPL-3.0-only
// @vitest-environment happy-dom

import { mount, tick, unmount } from 'svelte';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import ToastContainer from '#lib/components/ui/ToastContainer.svelte';
import {
	dismiss,
	notifications,
	notify,
	notifyError,
	notifySuccess,
	notifyWarning
} from '#lib/stores/notifications.svelte';

let container: ReturnType<typeof mount> | undefined;

beforeEach(async () => {
	vi.useFakeTimers();
	for (const item of [...notifications.items]) {
		dismiss(item.id);
	}
	container = mount(ToastContainer, { target: document.body });
	await tick();
});

afterEach(async () => {
	if (container) await unmount(container);
	container = undefined;
	for (const item of [...notifications.items]) {
		dismiss(item.id);
	}
	document.body.replaceChildren();
	vi.useRealTimers();
});

function toastElement(title: string): HTMLElement {
	const match = [...document.querySelectorAll<HTMLElement>('[role="status"], [role="alert"]')].find(
		(el) => el.textContent?.includes(title)
	);
	expect(match, `Missing toast with title: ${title}`).toBeDefined();
	return match!;
}

describe('toast live-region semantics and dismissal controls', () => {
	it('keeps a polite live region mounted before status toasts arrive without wrapping alerts', async () => {
		const region = document.querySelector('section[aria-label="Notifications"]');
		expect(region).not.toBeNull();
		expect(region?.hasAttribute('aria-live')).toBe(false);

		const politeRegion = region?.querySelector('[aria-live="polite"]');
		expect(politeRegion).not.toBeNull();
		expect(politeRegion?.textContent?.trim()).toBe('');

		notifySuccess('CSV exported', 'Downloaded assignments.csv');
		notify({ type: 'info', title: 'Sync started', message: 'Fetching updates' });
		notifyError('Save failed', 'Could not persist assignment');
		notifyWarning('Partial', 'One item skipped');
		await tick();

		const successToast = toastElement('CSV exported');
		const infoToast = toastElement('Sync started');
		const errorToast = toastElement('Save failed');
		const warningToast = toastElement('Partial');

		expect(successToast.getAttribute('role')).toBe('status');
		expect(infoToast.getAttribute('role')).toBe('status');
		expect(errorToast.getAttribute('role')).toBe('alert');
		expect(warningToast.getAttribute('role')).toBe('alert');

		expect(politeRegion?.contains(successToast)).toBe(true);
		expect(politeRegion?.contains(infoToast)).toBe(true);
		expect(politeRegion?.contains(errorToast)).toBe(false);
		expect(politeRegion?.contains(warningToast)).toBe(false);
		expect(errorToast.closest('[aria-live="polite"]')).toBeNull();
		expect(warningToast.closest('[aria-live="polite"]')).toBeNull();
	});

	it('renders Notifications landmark without nesting assertive alerts inside aria-live="polite"', async () => {
		notifyError('Save failed', 'Could not persist assignment');
		await tick();

		const region = document.querySelector('section[aria-label="Notifications"]');
		expect(region).not.toBeNull();
		expect(region?.hasAttribute('aria-live')).toBe(false);
		expect(toastElement('Save failed').getAttribute('role')).toBe('alert');
	});

	it('uses role="status" for success/info toasts and role="alert" for error/warning toasts', async () => {
		notifySuccess('Saved', 'All changes saved');
		notify({ type: 'info', title: 'Sync started', message: 'Fetching updates' });
		notifyWarning('Partial', 'One item skipped');
		notifyError('Failed', 'Network error');
		await tick();

		expect(toastElement('Saved').getAttribute('role')).toBe('status');
		expect(toastElement('Sync started').getAttribute('role')).toBe('status');
		expect(toastElement('Partial').getAttribute('role')).toBe('alert');
		expect(toastElement('Failed').getAttribute('role')).toBe('alert');
	});

	it('pauses auto-dismissal and countdown animation while hovered and resumes on mouseleave', async () => {
		notifySuccess('Export complete', 'Downloaded report');
		await tick();

		const toast = toastElement('Export complete');
		await vi.advanceTimersByTimeAsync(3000);
		expect(notifications.items).toHaveLength(1);

		toast.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
		await tick();

		const countdownBar = toast.querySelector<HTMLElement>('[style*="countdownShrink"]');
		expect(countdownBar).not.toBeNull();
		expect(countdownBar?.style.animationPlayState).toBe('paused');

		await vi.advanceTimersByTimeAsync(6000);
		expect(notifications.items).toHaveLength(1);

		toast.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }));
		await tick();
		expect(countdownBar?.style.animationPlayState).toBe('running');

		await vi.advanceTimersByTimeAsync(1900);
		expect(notifications.items).toHaveLength(1);

		await vi.advanceTimersByTimeAsync(200);
		expect(notifications.items).toHaveLength(0);
	});

	it('pauses auto-dismissal while focus is inside the toast and resumes after focus leaves', async () => {
		notifySuccess('Focused toast', 'Stays open while focused');
		await tick();

		const toast = toastElement('Focused toast');
		const dismissButton = toast.querySelector<HTMLButtonElement>(
			'button[aria-label="Dismiss notification"]'
		);
		expect(dismissButton).not.toBeNull();

		await vi.advanceTimersByTimeAsync(2500);
		dismissButton!.focus();
		toast.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
		await tick();

		const countdownBar = toast.querySelector<HTMLElement>('[style*="countdownShrink"]');
		expect(countdownBar?.style.animationPlayState).toBe('paused');

		await vi.advanceTimersByTimeAsync(6000);
		expect(notifications.items).toHaveLength(1);

		// Moving focus to another control inside the same toast keeps it paused.
		const keepOpenButton = toast.querySelector<HTMLButtonElement>('button[aria-pressed]');
		expect(keepOpenButton).not.toBeNull();
		toast.dispatchEvent(
			new FocusEvent('focusout', { bubbles: true, relatedTarget: keepOpenButton })
		);
		await tick();
		await vi.advanceTimersByTimeAsync(6000);
		expect(notifications.items).toHaveLength(1);

		// Leaving the toast resumes the remaining timer.
		toast.dispatchEvent(
			new FocusEvent('focusout', { bubbles: true, relatedTarget: document.body })
		);
		await tick();
		await vi.advanceTimersByTimeAsync(2400);
		expect(notifications.items).toHaveLength(1);
		await vi.advanceTimersByTimeAsync(200);
		expect(notifications.items).toHaveLength(0);
	});

	it('lets keyboard users keep a toast open or dismiss it with Escape', async () => {
		notifySuccess('Pinned toast', 'User can keep open');
		await tick();

		const toast = toastElement('Pinned toast');
		const keepOpenButton = toast.querySelector<HTMLButtonElement>('button[aria-pressed]');
		expect(keepOpenButton).not.toBeNull();
		expect(keepOpenButton?.getAttribute('aria-pressed')).toBe('false');

		keepOpenButton!.click();
		await tick();
		expect(keepOpenButton?.getAttribute('aria-pressed')).toBe('true');
		expect(toast.querySelector('[style*="countdownShrink"]')).toBeNull();

		await vi.advanceTimersByTimeAsync(10000);
		expect(notifications.items).toHaveLength(1);

		keepOpenButton!.focus();
		keepOpenButton!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
		await tick();
		await vi.advanceTimersByTimeAsync(200);
		expect(notifications.items).toHaveLength(0);
	});

	it('keeps a toast paused when resuming auto-dismiss while focused or hovered until interaction ends', async () => {
		notifySuccess('Unpin pause toast', 'Stays paused while active');
		await tick();

		const toast = toastElement('Unpin pause toast');
		const keepOpenButton = toast.querySelector<HTMLButtonElement>('button[aria-pressed]');
		expect(keepOpenButton).not.toBeNull();

		// Focus and hover, pin the toast, then unpin while still focused and hovered.
		keepOpenButton!.focus();
		toast.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
		toast.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
		await tick();

		keepOpenButton!.click();
		await tick();
		expect(keepOpenButton?.getAttribute('aria-pressed')).toBe('true');

		// Unpin while still hovered and focused.
		keepOpenButton!.click();
		await tick();
		expect(keepOpenButton?.getAttribute('aria-pressed')).toBe('false');

		const countdownBar = toast.querySelector<HTMLElement>('[style*="countdownShrink"]');
		expect(countdownBar).not.toBeNull();
		expect(countdownBar?.style.animationPlayState).toBe('paused');

		await vi.advanceTimersByTimeAsync(6000);
		expect(notifications.items).toHaveLength(1);

		// Leaving hover alone still keeps it paused while focused.
		toast.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }));
		await tick();
		await vi.advanceTimersByTimeAsync(6000);
		expect(notifications.items).toHaveLength(1);

		// Leaving focus as well resumes the 5000ms timer and dismisses the toast.
		toast.dispatchEvent(
			new FocusEvent('focusout', { bubbles: true, relatedTarget: document.body })
		);
		await tick();
		expect(countdownBar?.style.animationPlayState).toBe('running');

		await vi.advanceTimersByTimeAsync(4900);
		expect(notifications.items).toHaveLength(1);
		await vi.advanceTimersByTimeAsync(200);
		expect(notifications.items).toHaveLength(0);
	});
});
