// SPDX-License-Identifier: AGPL-3.0-only

import type { BatchRequestItem, BatchResponseItem, GraphPagedResponse } from '#lib/types/graph';
import { GraphApiError, RateLimitError, AuthenticationError, PermissionError } from './errors';
import { assertGraphUrl } from './query';

const GRAPH_BASE = 'https://graph.microsoft.com';
const GRAPH_BASE_URL = `${GRAPH_BASE}/beta`;
const MAX_RETRIES = 3;
const MAX_BATCH_SIZE = 20;
const MAX_READ_CHUNKS = 3;
const DEFAULT_MAX_PAGES = 50;

// ─── Types ──────────────────────────────────────────────────────────

export type GraphApiVersion = 'beta' | 'v1.0';

export interface RequestOptions {
	signal?: AbortSignal;
	method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
	body?: unknown;
	headers?: Record<string, string>;
	params?: Record<string, string>;
	version?: GraphApiVersion;
}

export interface FetchAllOptions extends RequestOptions {
	maxPages?: number;
	/** Called when `maxPages` was reached with further pages unread. */
	onTruncated?: () => void;
}

export interface BatchOptions {
	signal?: AbortSignal;
	/** Keep known write outcomes if a later chunk fails. */
	returnPartial?: boolean;
	/** On a partial return, identify requests that never reached fetch. */
	onUnsent?: (ids: ReadonlySet<string>) => void;
	version?: GraphApiVersion;
}

export interface GraphClient {
	request: <T>(path: string, options?: RequestOptions) => Promise<T>;
	fetchAll: <T>(path: string, options?: FetchAllOptions) => Promise<T[]>;
	batch: (requests: BatchRequestItem[], options?: BatchOptions) => Promise<BatchResponseItem[]>;
}

/** Assignment lists must be complete: /assign replaces the whole list. */
export async function fetchAssignments<T>(
	client: GraphClient,
	source: string | GraphPagedResponse<T>
): Promise<T[]> {
	const first = typeof source === 'string' ? [] : source.value;
	const path = typeof source === 'string' ? source : source['@odata.nextLink'];
	if (!path) return first;
	if (typeof source !== 'string') assertGraphUrl(path);
	const rest = await client.fetchAll<T>(path, {
		maxPages: typeof source === 'string' ? DEFAULT_MAX_PAGES : DEFAULT_MAX_PAGES - 1,
		onTruncated() {
			throw new Error('Assignment page limit reached before all assignments were read');
		}
	});
	return first.concat(rest);
}

// ─── Helpers ────────────────────────────────────────────────────────

/** End the backoff immediately on cancellation so the caller can stop before dispatch. */
export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
	return new Promise((resolve) => {
		if (signal?.aborted) {
			resolve();
			return;
		}
		const timer = setTimeout(done, ms);
		function done() {
			clearTimeout(timer);
			signal?.removeEventListener('abort', done);
			resolve();
		}
		signal?.addEventListener('abort', done, { once: true });
	});
}

function buildUrl(
	path: string,
	params?: Record<string, string>,
	version?: GraphApiVersion
): string {
	const baseUrl = version ? `${GRAPH_BASE}/${version}` : GRAPH_BASE_URL;
	// List pages pass `@odata.nextLink` straight back in; it is already a full URL.
	const isLink = path.startsWith('https://');
	if (isLink) assertGraphUrl(path);
	const url = new URL(isLink ? path : baseUrl + path);
	if (params) {
		for (const [key, value] of Object.entries(params)) {
			url.searchParams.set(key, value);
		}
	}
	return url.toString();
}

interface GraphErrorBody {
	error?: {
		code?: string;
		message?: string;
	};
}

async function parseGraphError(
	response: Response,
	requestId: string | undefined
): Promise<GraphApiError> {
	let code = 'UnknownError';
	let message = `Graph API request failed with status ${response.status}`;

	try {
		const body = (await response.json()) as GraphErrorBody;
		if (body.error) {
			code = body.error.code ?? code;
			message = body.error.message ?? message;
		}
	} catch {
		// Response body not parseable — use defaults
	}

	if (response.status === 429) {
		const retryAfter = parseInt(response.headers.get('Retry-After') ?? '5', 10);
		return new RateLimitError({
			message,
			retryAfterSeconds: Number.isNaN(retryAfter) ? 5 : retryAfter,
			requestId
		});
	}

	if (response.status === 401) {
		return new AuthenticationError({ message, requestId });
	}

	if (response.status === 403) {
		return new PermissionError({ message, requestId });
	}

	return new GraphApiError({
		message,
		status: response.status,
		code,
		requestId
	});
}

// ─── Factory ────────────────────────────────────────────────────────

export function createGraphClient(getAccessToken: () => Promise<string>): GraphClient {
	async function request<T>(
		path: string,
		options?: RequestOptions,
		onDispatch?: () => void,
		onRejection?: (error: GraphApiError) => void
	): Promise<T> {
		const { method = 'GET', body, headers: extraHeaders, params, version } = options ?? {};
		let lastError: GraphApiError | null = null;
		let authRetried = false;

		for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
			options?.signal?.throwIfAborted();
			const token = await getAccessToken();
			options?.signal?.throwIfAborted();
			const url = buildUrl(path, params, version);

			const headers: Record<string, string> = {
				Authorization: `Bearer ${token}`,
				'Content-Type': 'application/json',
				ConsistencyLevel: 'eventual',
				...extraHeaders
			};

			onDispatch?.();
			const response = await fetch(url, {
				method,
				headers,
				body: body !== undefined ? JSON.stringify(body) : undefined,
				redirect: 'error',
				signal: options?.signal
			});

			if (response.ok) {
				if (response.status === 204) {
					return undefined as T;
				}
				return (await response.json()) as T;
			}

			const requestId = response.headers.get('x-ms-request-id') ?? undefined;
			const error = await parseGraphError(response, requestId);
			// Only explicit request rejections establish that no batch item ran.
			// In particular, a timeout or server error is not safe to replay.
			if ([400, 401, 403, 404, 405, 413, 415, 422, 429].includes(error.status)) {
				onRejection?.(error);
			}

			if (error instanceof RateLimitError && attempt < MAX_RETRIES - 1) {
				await sleep(error.retryAfterSeconds * 1000, options?.signal);
				lastError = error;
				continue;
			}

			if (error instanceof AuthenticationError && !authRetried) {
				authRetried = true;
				lastError = error;
				continue;
			}

			throw error;
		}

		throw (
			lastError ??
			new GraphApiError({
				message: 'Request failed after maximum retries',
				status: 0,
				code: 'MaxRetriesExceeded'
			})
		);
	}

	async function fetchAll<T>(path: string, options?: FetchAllOptions): Promise<T[]> {
		const { maxPages = DEFAULT_MAX_PAGES, onTruncated, ...requestOptions } = options ?? {};
		const items: T[] = [];

		const firstPage = await request<GraphPagedResponse<T>>(path, requestOptions);
		items.push(...firstPage.value);

		let nextLink = firstPage['@odata.nextLink'];
		let pageCount = 1;

		while (nextLink && pageCount < maxPages) {
			assertGraphUrl(nextLink);
			const page: GraphPagedResponse<T> = await request(nextLink);
			items.push(...page.value);
			nextLink = page['@odata.nextLink'];
			pageCount++;
		}

		if (nextLink) onTruncated?.();

		return items;
	}

	async function batch(
		requests: BatchRequestItem[],
		batchOptions?: BatchOptions
	): Promise<BatchResponseItem[]> {
		const allResponses: BatchResponseItem[] = [];
		// A rejection is definitive only until the next dispatch of that item.
		const rejected = new Map<string, BatchResponseItem>();
		const unsent = batchOptions?.onUnsent ? new Set(requests.map((r) => r.id)) : undefined;
		function partialResponses() {
			if (unsent) batchOptions?.onUnsent?.(unsent);
			return [...allResponses, ...rejected.values()];
		}
		const concurrency = requests.every((r) => r.method === 'GET') ? MAX_READ_CHUNKS : 1;
		let pendingRequests = [...requests];
		let attempt = 0;

		while (pendingRequests.length > 0 && attempt < MAX_RETRIES) {
			const chunks: BatchRequestItem[][] = [];
			for (let i = 0; i < pendingRequests.length; i += MAX_BATCH_SIZE) {
				chunks.push(pendingRequests.slice(i, i + MAX_BATCH_SIZE));
			}

			const retryItems: BatchRequestItem[] = [];
			let maxRetryAfter = 0;

			for (let i = 0; i < chunks.length; i += concurrency) {
				const wave = chunks.slice(i, i + concurrency);
				let results: { responses: BatchResponseItem[] }[];
				try {
					results = await Promise.all(
						wave.map((chunk) =>
							request<{ responses: BatchResponseItem[] }>(
								'/$batch',
								{
									method: 'POST',
									body: { requests: chunk },
									version: batchOptions?.version,
									signal: batchOptions?.signal
								},
								() => {
									for (const item of chunk) {
										unsent?.delete(item.id);
										rejected.delete(item.id);
									}
								},
								({ status, code, message }) => {
									if (!batchOptions?.returnPartial) return;
									const body = { error: { code, message } };
									for (const { id } of chunk) rejected.set(id, { id, status, body });
								}
							)
						)
					);
				} catch (error) {
					if (batchOptions?.returnPartial) return partialResponses();
					throw error;
				}

				for (const [index, result] of results.entries()) {
					const chunk = wave[index];
					if (batchOptions?.returnPartial && !Array.isArray(result?.responses))
						return partialResponses();
					for (const item of result.responses) {
						if (item.status === 429 && !batchOptions?.signal?.aborted) {
							const original = chunk.find((r) => r.id === item.id);
							if (original) {
								rejected.set(item.id, item);
								retryItems.push(original);
								const retryAfter = parseInt(
									new Headers(item.headers).get('Retry-After') ?? '5',
									10
								);
								maxRetryAfter = Math.max(maxRetryAfter, Number.isNaN(retryAfter) ? 5 : retryAfter);
							}
						} else {
							allResponses.push(item);
						}
					}
				}
			}

			if (retryItems.length === 0) {
				pendingRequests = [];
				break;
			}

			await sleep(maxRetryAfter * 1000, batchOptions?.signal);
			pendingRequests = retryItems;
			attempt++;
		}

		// If there are still pending items after all retries, add them as errors
		if (pendingRequests.length > 0) {
			for (const item of pendingRequests) {
				allResponses.push({
					id: item.id,
					status: 429,
					body: { error: { code: 'TooManyRequests', message: 'Rate limited after max retries' } }
				});
			}
		}

		return allResponses;
	}

	return { request, fetchAll, batch };
}
