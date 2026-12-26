// SPDX-License-Identifier: AGPL-3.0-only
// @vitest-environment happy-dom

import { mount, tick, unmount } from 'svelte';
import { expect, it, vi } from 'vitest';
import CsvImportDialog from '#lib/components/csv/CsvImportDialog.svelte';

vi.mock('#lib/stores/graph', () => ({ getGraphClient: () => ({}) }));

it.each([false, true])(
	'previews valid rows but imports only a complete file (invalid row: %s)',
	async (invalid) => {
		const onImport = vi.fn();
		const dialog = mount(CsvImportDialog, {
			target: document.body,
			props: { open: true, onClose: () => {}, onImport }
		});
		try {
			await tick();
			const input = document.querySelector('input[type=file]')!;
			const csv =
				'ItemType,ItemName,ItemId,TargetType\napp,Example,item-1,allDevices' +
				(invalid ? '\napp,Invalid,bad/id,allDevices' : '');
			Object.defineProperty(input, 'files', { value: [new File([csv], 'assignments.csv')] });
			input.dispatchEvent(new Event('change', { bubbles: true }));
			await vi.waitFor(() => expect(document.querySelector('tbody')).not.toBeNull());
			expect(document.querySelector('tbody')?.textContent).toContain('Example');
			const submit = [...document.querySelectorAll('button')].find((button) =>
				button.textContent.trim().startsWith('Import')
			);
			if (invalid) {
				expect(document.querySelector('tbody')?.textContent).toContain('bad/id');
				expect(submit).toBeUndefined();
				expect(onImport).not.toHaveBeenCalled();
			} else {
				submit!.click();
				expect(onImport).toHaveBeenCalledWith([
					expect.objectContaining({ resolvedItemId: 'item-1', targetType: 'allDevices' })
				]);
			}
		} finally {
			await unmount(dialog);
		}
	}
);
