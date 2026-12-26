// SPDX-License-Identifier: AGPL-3.0-only

/** Conservative upper bound for concurrent Microsoft Graph read requests to avoid 429 bursts. */
const MAX_GRAPH_READ_CONCURRENCY = 4;

/**
 * Run an async worker over `items` with bounded concurrency, preserving input order.
 * Stops scheduling queued items after the first error so failed operations do not keep
 * hitting Microsoft Graph.
 */
export async function mapWithConcurrency<T, R>(
	items: readonly T[],
	worker: (item: T, index: number) => Promise<R>,
	concurrency = MAX_GRAPH_READ_CONCURRENCY
): Promise<R[]> {
	if (items.length === 0) return [];
	const limit = Math.max(1, Math.min(concurrency, items.length));
	const results = new Array<R>(items.length);
	let nextIndex = 0;
	let failed = false;

	async function runWorker(): Promise<void> {
		while (!failed) {
			const index = nextIndex++;
			if (index >= items.length) return;
			try {
				results[index] = await worker(items[index], index);
			} catch (err) {
				failed = true;
				throw err;
			}
		}
	}

	await Promise.all(Array.from({ length: limit }, runWorker));
	return results;
}
