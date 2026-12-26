// SPDX-License-Identifier: AGPL-3.0-only

// SvelteKit values used when routes and browser stores run outside the app shell.
export const browser = true;
export const PUBLIC_ENTRA_CLIENT_ID = '';
export const page = { params: { id: 'fixture-item' }, url: new URL('https://app.example/') };
export const onNavigate = () => {};
export const goto = async () => {
	throw new Error('Unexpected navigation from a mounted route');
};
