// SPDX-License-Identifier: AGPL-3.0-only

import type { GraphApiVersion, GraphClient, RequestOptions } from './client';
import type { IntuneReportResponse } from '#lib/types/status';

const DEFAULT_REPORT_PAGE_SIZE = 500;
// Match GraphClient's read-batch concurrency bound (MAX_READ_CHUNKS = 3) so
// multi-page reports finish faster without triggering per-tenant 429 bursts.
const DEFAULT_REPORT_PAGE_CONCURRENCY = 3;

interface FetchReportRowsOptions {
	pageSize?: number;
	version?: GraphApiVersion;
	concurrency?: number;
	signal?: AbortSignal;
}

/**
 * Map positional Intune Reports API rows to typed objects using `response.Schema`.
 * Missing schema columns are omitted; duplicate column names resolve to the first match.
 */
export function parseReportRows<T>(
	response: IntuneReportResponse,
	mapper: Record<string, keyof T>
): T[] {
	const columnIndex = new Map<string, number>();
	for (let i = 0; i < response.Schema.length; i++) {
		const column = response.Schema[i].Column;
		if (!columnIndex.has(column)) {
			columnIndex.set(column, i);
		}
	}

	const resolvedMappings: [number, string][] = [];
	for (const [reportCol, typedKey] of Object.entries(mapper)) {
		const idx = columnIndex.get(reportCol);
		if (idx !== undefined) {
			resolvedMappings.push([idx, typedKey as string]);
		}
	}

	return response.Values.map((row) => {
		const obj: Record<string, unknown> = {};
		for (const [idx, key] of resolvedMappings) {
			obj[key] = row[idx];
		}
		return obj as T;
	});
}

/**
 * Fetch all offset-paginated rows from an Intune Reports API POST endpoint through `client.request`.
 * Keeps the caller's page-size cap, adapts the offset stride if the API returns fewer rows than
 * requested, and preserves ascending `skip` order across bounded concurrent page fetches.
 */
export async function fetchAllReportRows(
	client: GraphClient,
	endpoint: string,
	body: Record<string, unknown>,
	options?: FetchReportRowsOptions
): Promise<IntuneReportResponse> {
	const rawPageSize = options?.pageSize ?? DEFAULT_REPORT_PAGE_SIZE;
	const requestedPageSize =
		Number.isFinite(rawPageSize) && rawPageSize >= 1
			? Math.floor(rawPageSize)
			: DEFAULT_REPORT_PAGE_SIZE;
	const rawConcurrency = options?.concurrency ?? DEFAULT_REPORT_PAGE_CONCURRENCY;
	const maxConcurrency =
		Number.isFinite(rawConcurrency) && rawConcurrency >= 1
			? Math.floor(rawConcurrency)
			: DEFAULT_REPORT_PAGE_CONCURRENCY;
	const version = options?.version;
	const signal = options?.signal;

	signal?.throwIfAborted();

	const baseOpts: RequestOptions = {
		method: 'POST',
		...(version ? { version } : {}),
		...(signal ? { signal } : {})
	};

	const firstPage = await client.request<IntuneReportResponse>(endpoint, {
		...baseOpts,
		body: { ...body, skip: 0, top: requestedPageSize }
	});

	signal?.throwIfAborted();

	const totalRows = Number.isFinite(firstPage.TotalRowCount) ? firstPage.TotalRowCount : 0;
	if (firstPage.Values.length === 0 || firstPage.Values.length >= totalRows) {
		return firstPage;
	}

	// Derive the stride from the first page's actual length so a server-side cap
	// below requestedPageSize neither truncates nor skips offsets.
	const stepSize = firstPage.Values.length;
	const pageTop = Math.min(requestedPageSize, stepSize);
	const skips: number[] = [];
	for (let skip = stepSize; skip < totalRows; skip += stepSize) {
		skips.push(skip);
	}

	const pageResults: (unknown[][] | undefined)[] = new Array(skips.length);
	let nextIndex = 0;
	let stopIndex = skips.length;
	let failed = false;
	let firstError: unknown;

	const pageController = new AbortController();
	const onCallerAbort = () => pageController.abort(signal?.reason);
	if (signal) {
		if (signal.aborted) {
			pageController.abort(signal.reason);
		} else {
			signal.addEventListener('abort', onCallerAbort, { once: true });
		}
	}

	async function worker(): Promise<void> {
		while (!failed && !pageController.signal.aborted) {
			const pageIndex = nextIndex;
			if (pageIndex >= stopIndex) return;
			nextIndex++;

			try {
				const page = await client.request<IntuneReportResponse>(endpoint, {
					...baseOpts,
					signal: pageController.signal,
					body: { ...body, skip: skips[pageIndex], top: pageTop }
				});
				if (page.Values.length === 0) {
					stopIndex = Math.min(stopIndex, pageIndex);
					return;
				}
				pageResults[pageIndex] = page.Values;
			} catch (error) {
				if (!failed) {
					failed = true;
					firstError = error;
					pageController.abort(error);
				}
				return;
			}
		}
	}

	try {
		const workerCount = Math.min(maxConcurrency, skips.length);
		await Promise.all(Array.from({ length: workerCount }, () => worker()));
	} finally {
		signal?.removeEventListener('abort', onCallerAbort);
	}

	if (failed) {
		throw firstError;
	}
	if (signal?.aborted) {
		signal.throwIfAborted();
	}

	const allValues: unknown[][] = [...firstPage.Values];
	for (let i = 0; i < stopIndex; i++) {
		const rows = pageResults[i];
		if (rows) {
			for (const row of rows) {
				allValues.push(row);
			}
		}
	}

	return { ...firstPage, Values: allValues };
}
