// SPDX-License-Identifier: AGPL-3.0-only
// @vitest-environment happy-dom

import { mount, tick, unmount } from 'svelte';
import { expect, it, vi } from 'vitest';
import BulkActionDialog from '#lib/components/devices/BulkActionDialog.svelte';

vi.mock('#lib/stores/auth.svelte', () => ({
	getToken: vi
		.fn()
		.mockRejectedValueOnce(new Error('Acquisition cancelled'))
		.mockResolvedValue('fixture')
}));

it('offers retry before dispatch but not after an unanswered device write', async () => {
	const send = vi.fn<typeof fetch>().mockRejectedValue(new Error('Disconnected'));
	vi.stubGlobal('fetch', send);
	const dialog = mount(BulkActionDialog, {
		target: document.body,
		props: {
			open: true,
			action: 'syncDevice',
			devices: [{ id: 'd', deviceName: 'Fixture' }],
			onClose: () => {}
		}
	});
	const button = (pattern: RegExp) =>
		[...document.querySelectorAll<HTMLButtonElement>('dialog button')].find((b) =>
			pattern.test(b.textContent)
		);
	try {
		await tick();
		button(/1 Device/)!.click();
		await vi.waitFor(() => expect(button(/Close/)).toBeDefined());
		expect(send).not.toHaveBeenCalled();
		const retry = button(/Retry Failed/);
		expect(retry).toBeDefined();
		retry!.click();
		await vi.waitFor(() => expect(document.body.textContent).toMatch(/1 unconfirmed/));
		expect(send).toHaveBeenCalledTimes(1);
		expect(JSON.parse(String(send.mock.calls[0][1]?.body)).requests).toMatchObject([
			{ method: 'POST', url: '/deviceManagement/managedDevices/d/syncDevice' }
		]);
		expect(button(/Retry Failed/)).toBeUndefined();
	} finally {
		await unmount(dialog);
		vi.unstubAllGlobals();
	}
});
