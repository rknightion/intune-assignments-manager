// SPDX-License-Identifier: AGPL-3.0-only
// @vitest-environment happy-dom

import { mount, tick, unmount } from 'svelte';
import { expect, it, vi } from 'vitest';
import { getToken } from '#lib/stores/auth.svelte';
import BulkActionDialog from '#lib/components/devices/BulkActionDialog.svelte';

vi.mock('#lib/stores/auth.svelte', () => ({
	getToken: vi.fn().mockResolvedValue('fixture')
}));

function mountDialog(send: typeof fetch) {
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
	return { dialog, button };
}

it('offers retry before dispatch but not after an unanswered device write', async () => {
	vi.mocked(getToken).mockRejectedValueOnce(new Error('Acquisition cancelled'));
	const send = vi.fn<typeof fetch>().mockRejectedValue(new Error('Disconnected'));
	const { dialog, button } = mountDialog(send);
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

it('offers a manual retry after both batch authentication attempts are rejected', async () => {
	const send = vi
		.fn<typeof fetch>()
		.mockImplementationOnce(async () =>
			Response.json({ error: { message: 'First rejection' } }, { status: 401 })
		)
		.mockImplementationOnce(async () =>
			Response.json({ error: { message: 'Authentication declined' } }, { status: 401 })
		)
		.mockImplementation(async () => Response.json({ responses: [{ id: 'd', status: 204 }] }));
	const { dialog, button } = mountDialog(send);
	try {
		await tick();
		button(/1 Device/)!.click();
		await vi.waitFor(() => expect(button(/Close/)).toBeDefined());
		expect(send).toHaveBeenCalledTimes(2);
		expect(document.body.textContent).toContain('Authentication declined');
		expect(document.body.textContent).toContain('1 failed');
		button(/Retry Failed/)!.click();
		await vi.waitFor(() => expect(document.body.textContent).toContain('1 succeeded'));
		expect(send).toHaveBeenCalledTimes(3);
		expect(button(/Retry Failed/)).toBeUndefined();
	} finally {
		await unmount(dialog);
		vi.unstubAllGlobals();
	}
});
