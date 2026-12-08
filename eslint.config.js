import js from '@eslint/js';
import ts from 'typescript-eslint';
import svelte from 'eslint-plugin-svelte';
import prettier from 'eslint-config-prettier';
import globals from 'globals';

const RAW_HEX_RE =
	/(?:^|[^0-9a-zA-Z_-])#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})(?![0-9a-zA-Z_-])/;
const TAILWIND_PALETTE_RE =
	/\b(?:bg|text|border|ring|fill|stroke|from|via|to|divide|outline|accent|caret|decoration|placeholder|shadow)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)(?:-\d{2,3})?(?:\/\d{1,3})?\b/;

const designTokenPlugin = {
	rules: {
		'no-raw-colors': {
			meta: {
				type: 'problem',
				docs: {
					description:
						'Disallow raw hex colours and Tailwind named palette classes outside src/app.css.'
				},
				schema: []
			},
			/** @param {import('eslint').Rule.RuleContext} context */
			create(context) {
				/**
				 * @param {import('eslint').Rule.Node} node
				 * @param {string} text
				 */
				function checkText(node, text) {
					if (RAW_HEX_RE.test(text)) {
						context.report({
							node,
							message: 'Raw hex colours are forbidden in UI/code; use design tokens from app.css.'
						});
					}
					if (TAILWIND_PALETTE_RE.test(text)) {
						context.report({
							node,
							message:
								'Tailwind palette classes are forbidden; use semantic tokens (accent, ember, success, warn, ink, surface, etc.) from app.css.'
						});
					}
				}

				return {
					/** @param {import('eslint').Rule.Node & { value?: unknown }} node */
					Literal(node) {
						if (typeof node.value === 'string') {
							checkText(node, node.value);
						}
					},
					/** @param {import('eslint').Rule.Node & { value: { raw: string } }} node */
					TemplateElement(node) {
						checkText(node, node.value.raw);
					},
					/** @param {import('eslint').Rule.Node & { value: string }} node */
					SvelteLiteral(node) {
						checkText(node, node.value);
					},
					/** @param {import('eslint').Rule.Node} node */
					'Program:exit'(node) {
						const source = context.sourceCode.text;
						for (const match of source.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) {
							checkText(node, match[1]);
						}
					}
				};
			}
		}
	}
};

const NODE_BUILTIN_PATTERNS = [
	'node:*',
	'fs',
	'fs/*',
	'path',
	'path/*',
	'child_process',
	'os',
	'crypto',
	'http',
	'https',
	'net',
	'tls',
	'stream',
	'buffer',
	'url',
	'util'
];

export default [
	js.configs.recommended,
	...ts.configs.recommended,
	...svelte.configs.recommended,
	prettier,
	...svelte.configs.prettier,
	{
		languageOptions: {
			globals: {
				...globals.browser,
				...globals.node
			}
		},
		rules: {
			// `_` is the deliberate throwaway convention here, mostly for the item
			// binding in `{#each items as _, i}` where only the index is used.
			'@typescript-eslint/no-unused-vars': [
				'error',
				{
					varsIgnorePattern: '^_',
					argsIgnorePattern: '^_',
					caughtErrorsIgnorePattern: '^_',
					destructuredArrayIgnorePattern: '^_'
				}
			]
		}
	},
	{
		files: ['**/*.svelte', '**/*.svelte.ts', '**/*.svelte.js'],
		languageOptions: {
			parserOptions: {
				parser: ts.parser
			}
		},
		rules: {
			// Deployed to Cloudflare Pages root path — resolve() adds no value
			'svelte/no-navigation-without-resolve': 'off'
		}
	},
	{
		files: ['src/**/*.ts', 'src/**/*.js', 'src/**/*.svelte', 'src/**/*.svelte.ts'],
		ignores: ['src/lib/graph/client.ts'],
		rules: {
			'no-restricted-globals': [
				'error',
				{
					name: 'fetch',
					message: 'Use GraphClient from #lib/graph/client instead of bare fetch().'
				}
			],
			'no-restricted-syntax': [
				'error',
				{
					selector:
						"MemberExpression[object.name=/^(window|globalThis|self)$/][property.name='fetch']",
					message: 'Use GraphClient from #lib/graph/client instead of bare fetch().'
				}
			]
		}
	},
	{
		files: ['src/**/*.ts', 'src/**/*.js', 'src/**/*.svelte', 'src/**/*.svelte.ts'],
		plugins: {
			'design-tokens': designTokenPlugin
		},
		rules: {
			'design-tokens/no-raw-colors': 'error',
			'no-restricted-imports': [
				'error',
				{
					paths: [
						{
							name: '#lib/graph/client',
							importNames: ['createGraphClient'],
							message: 'Use getGraphClient() from #lib/stores/graph instead of createGraphClient().'
						}
					],
					patterns: [
						{
							group: NODE_BUILTIN_PATTERNS,
							message: 'Node built-ins are forbidden in this client-only Cloudflare Pages app.'
						}
					]
				}
			]
		}
	},
	{
		files: ['src/lib/stores/graph.ts'],
		rules: {
			'no-restricted-imports': [
				'error',
				{
					patterns: [
						{
							group: NODE_BUILTIN_PATTERNS,
							message: 'Node built-ins are forbidden in this client-only Cloudflare Pages app.'
						}
					]
				}
			]
		}
	},
	{
		files: ['src/lib/types/**/*.ts'],
		rules: {
			'no-restricted-imports': [
				'error',
				{
					patterns: [
						{
							group: [
								...NODE_BUILTIN_PATTERNS,
								'#lib/graph/*',
								'#lib/stores/*',
								'#lib/components/*',
								'#lib/auth/*',
								'#lib/utils/*',
								'$app/*'
							],
							message:
								'src/lib/types/ is a leaf schema/type layer and must not import higher layers.'
						}
					]
				}
			]
		}
	},
	{
		files: ['src/lib/graph/**/*.ts'],
		ignores: ['src/lib/graph/errors.ts'],
		rules: {
			'no-restricted-imports': [
				'error',
				{
					patterns: [
						{
							group: [
								...NODE_BUILTIN_PATTERNS,
								'#lib/components/*',
								'#lib/auth/*',
								'#lib/stores/*',
								'$app/*'
							],
							message:
								'src/lib/graph/ must stay decoupled from UI components, auth, stores, and SvelteKit $app.'
						}
					]
				}
			]
		}
	},
	{
		files: ['src/lib/graph/errors.ts'],
		rules: {
			'no-restricted-imports': [
				'error',
				{
					patterns: [
						{
							group: [...NODE_BUILTIN_PATTERNS, '#lib/components/*', '#lib/auth/*', '$app/*'],
							message:
								'src/lib/graph/ must stay decoupled from UI components, auth, and SvelteKit $app.'
						}
					]
				}
			]
		}
	},
	{
		files: ['src/lib/utils/**/*.ts'],
		rules: {
			'no-restricted-imports': [
				'error',
				{
					patterns: [
						{
							group: [...NODE_BUILTIN_PATTERNS, '#lib/components/*', '#lib/auth/*', '$app/*'],
							message:
								'src/lib/utils/ must stay decoupled from UI components, auth, and SvelteKit $app.'
						}
					]
				}
			]
		}
	},
	{
		files: ['src/lib/stores/**/*.ts'],
		ignores: ['src/lib/stores/graph.ts'],
		rules: {
			'no-restricted-imports': [
				'error',
				{
					paths: [
						{
							name: '#lib/graph/client',
							importNames: ['createGraphClient'],
							message: 'Use getGraphClient() from #lib/stores/graph instead of createGraphClient().'
						}
					],
					patterns: [
						{
							group: [...NODE_BUILTIN_PATTERNS, '#lib/components/*'],
							message: 'src/lib/stores/ must not import UI components.'
						}
					]
				}
			]
		}
	},
	{
		// `site/` is zensical build output and `docs/javascripts/` is vendored
		// third-party JS (mathjax bootstrap) — neither is ours to lint.
		ignores: ['build/', '.svelte-kit/', 'dist/', '.wrangler/', 'site/', 'docs/javascripts/']
	}
];
