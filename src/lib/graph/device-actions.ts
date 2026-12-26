// SPDX-License-Identifier: AGPL-3.0-only

import { sleep, type GraphClient } from './client';
import type { BatchRequestItem } from '#lib/types/graph';
import type { DeviceAction, BulkActionProgress } from '#lib/types/device';

/** Cancel stops new batches and retries. A missing reply does not prove the device action failed. */
export async function executeBulkDeviceActions(
	client: GraphClient,
	devices: { id: string; deviceName: string }[],
	action: DeviceAction,
	onProgress?: (progress: BulkActionProgress) => void,
	signal?: AbortSignal
): Promise<BulkActionProgress> {
	const progress: BulkActionProgress = {
		total: devices.length,
		completed: 0,
		succeeded: 0,
		failed: 0,
		results: []
	};
	const batchSize = 20;
	const maxAttempts = 3;
	for (let offset = 0; offset < devices.length && !signal?.aborted; offset += batchSize) {
		let pending = devices.slice(offset, offset + batchSize);
		for (let attempt = 1; pending.length && attempt <= maxAttempts; attempt++) {
			if (signal?.aborted) break;
			const requests: BatchRequestItem[] = pending.map((device) => ({
				id: device.id,
				method: 'POST',
				url: `/deviceManagement/managedDevices/${device.id}/${action}`,
				body: {},
				headers: { 'Content-Type': 'application/json' }
			}));
			let unsent: ReadonlySet<string> | undefined;
			const responses = await client
				.batch(requests, {
					signal,
					returnPartial: true,
					onUnsent: (ids) => {
						unsent = ids;
					}
				})
				.catch(() => []);
			const byId = new Map(responses.map((response) => [response.id, response]));
			const retry: typeof pending = [];
			for (const device of pending) {
				const response = byId.get(device.id);
				const base = { deviceId: device.id, deviceName: device.deviceName, action };
				if (!response) {
					const notSent = unsent?.has(device.id) === true;
					if (notSent) progress.failed++;
					progress.results.push({
						...base,
						status: 'error',
						unconfirmed: !notSent,
						error: notSent
							? 'Not sent: the request stopped before this action was submitted.'
							: 'Unconfirmed: check the device before repeating this action.'
					});
				} else if (response.status >= 200 && response.status < 300) {
					progress.results.push({ ...base, status: 'success' });
					progress.succeeded++;
				} else if (response.status >= 500 && attempt < maxAttempts && !signal?.aborted) {
					retry.push(device);
					continue;
				} else {
					const body = response.body as { error?: { message?: string } } | undefined;
					progress.results.push({
						...base,
						status: 'error',
						error: body?.error?.message ?? `HTTP ${response.status}`
					});
					progress.failed++;
				}
				progress.completed++;
			}
			pending = retry;
			if (pending.length) {
				await sleep(2000 * attempt, signal);
				if (signal?.aborted) {
					for (const { id, deviceName } of pending) {
						progress.results.push({
							deviceId: id,
							deviceName,
							action,
							status: 'error',
							error: 'Server error. Retry cancelled.'
						});
						progress.failed++;
						progress.completed++;
					}
				}
			}
		}
		onProgress?.({ ...progress, results: [...progress.results] });
	}
	return progress;
}
