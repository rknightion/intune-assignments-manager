// SPDX-License-Identifier: AGPL-3.0-only

import type { IconComponent } from '#lib/types/ui';
import type { ReportType } from '#lib/types/reports';
import {
	LayoutDashboard,
	Grid3x3,
	Settings,
	ClipboardList,
	Layers,
	ShieldCheck,
	ShieldAlert,
	Swords,
	Activity,
	Monitor,
	RefreshCw,
	Stethoscope,
	FileCode,
	Plane,
	GitCompare,
	BarChart3
} from 'lucide-svelte';

export const APP_TITLE = 'Intune Assignments';

export interface RouteMeta {
	id: string;
	href: string;
	title: string;
	sidebarLabel: string;
	icon: IconComponent;
	keywords?: string;
	detailTitle?: string;
}

export interface NavSection {
	label: string;
	items: readonly RouteMeta[];
}

export interface BreadcrumbItem {
	label: string;
	href?: string;
}

export const DASHBOARD_ROUTE: RouteMeta = {
	id: 'dashboard',
	href: '/',
	title: 'Dashboard',
	sidebarLabel: 'Dashboard',
	icon: LayoutDashboard,
	keywords: 'home'
};

export const BULK_ASSIGN_ROUTE: RouteMeta = {
	id: 'assign',
	href: '/assign',
	title: 'Bulk Assign',
	sidebarLabel: 'Bulk Assign',
	icon: Layers,
	keywords: 'wizard'
};

export const NAV_SECTIONS: readonly NavSection[] = [
	{
		label: 'Management',
		items: [
			{
				id: 'apps',
				href: '/apps',
				title: 'Applications',
				sidebarLabel: 'Apps',
				icon: Grid3x3,
				keywords: 'apps mobile',
				detailTitle: 'Application Detail'
			},
			{
				id: 'profiles',
				href: '/profiles',
				title: 'Configuration Profiles',
				sidebarLabel: 'Config Profiles',
				icon: Settings,
				keywords: 'config profiles policies',
				detailTitle: 'Profile Detail'
			},
			{
				id: 'compliance',
				href: '/compliance',
				title: 'Compliance Policies',
				sidebarLabel: 'Compliance',
				icon: ShieldAlert,
				keywords: 'compliance policies',
				detailTitle: 'Compliance Policy Detail'
			},
			{
				id: 'security',
				href: '/security',
				title: 'Endpoint Security',
				sidebarLabel: 'Endpoint Security',
				icon: Swords,
				keywords: 'security defender firewall',
				detailTitle: 'Security Policy Detail'
			},
			{
				id: 'updates',
				href: '/updates',
				title: 'Windows Updates',
				sidebarLabel: 'Windows Updates',
				icon: RefreshCw,
				keywords: 'updates rings feature quality drivers'
			},
			{
				id: 'remediations',
				href: '/remediations',
				title: 'Remediation Scripts',
				sidebarLabel: 'Remediations',
				icon: Stethoscope,
				keywords: 'remediations proactive scripts',
				detailTitle: 'Remediation Detail'
			},
			{
				id: 'scripts',
				href: '/scripts',
				title: 'Platform Scripts',
				sidebarLabel: 'Platform Scripts',
				icon: FileCode,
				keywords: 'scripts powershell',
				detailTitle: 'Script Detail'
			}
		]
	},
	{
		label: 'Devices',
		items: [
			{
				id: 'devices',
				href: '/devices',
				title: 'Device Inventory',
				sidebarLabel: 'Device Inventory',
				icon: Monitor,
				keywords: 'devices managed',
				detailTitle: 'Device Detail'
			},
			{
				id: 'autopilot',
				href: '/autopilot',
				title: 'Windows Autopilot',
				sidebarLabel: 'Autopilot',
				icon: Plane,
				keywords: 'autopilot enrollment'
			}
		]
	},
	{
		label: 'Tools',
		items: [
			{
				id: 'compare',
				href: '/compare',
				title: 'Policy Comparison',
				sidebarLabel: 'Policy Compare',
				icon: GitCompare,
				keywords: 'policy compare diff'
			},
			{
				id: 'reports',
				href: '/reports',
				title: 'Reports',
				sidebarLabel: 'Reports',
				icon: BarChart3,
				keywords: 'reports export csv'
			},
			{
				id: 'status',
				href: '/status',
				title: 'Deployment Status',
				sidebarLabel: 'Deploy Status',
				icon: Activity,
				keywords: 'deploy status install'
			},
			{
				id: 'audit',
				href: '/audit',
				title: 'Audit Log',
				sidebarLabel: 'Audit Log',
				icon: ClipboardList,
				keywords: 'events history'
			}
		]
	},
	{
		label: 'Settings',
		items: [
			{
				id: 'settings',
				href: '/settings',
				title: 'Permissions & Consent',
				sidebarLabel: 'Permissions',
				icon: ShieldCheck,
				keywords: 'permissions settings consent scopes'
			}
		]
	}
];

export const TOP_LEVEL_ROUTES: readonly RouteMeta[] = [
	DASHBOARD_ROUTE,
	...NAV_SECTIONS.flatMap((section) => section.items),
	BULK_ASSIGN_ROUTE
];

const ROUTES_BY_HREF = new Map(TOP_LEVEL_ROUTES.map((route) => [route.href, route]));

const REPORT_TITLES: Record<ReportType, string> = {
	appDeployment: 'App Deployment Status',
	failedDeployments: 'Failed Deployments',
	unassignedItems: 'Unassigned Items',
	staleDevices: 'Stale Devices',
	assignmentCoverage: 'Assignment Coverage',
	complianceSummary: 'Compliance Summary'
};

interface NestedSectionMeta {
	parentHref: string;
	segment: string;
	groupLabel: string;
	detailTitle: string;
}

const NESTED_SECTIONS: readonly NestedSectionMeta[] = [
	{
		parentHref: '/autopilot',
		segment: 'devices',
		groupLabel: 'Devices',
		detailTitle: 'Autopilot Device'
	},
	{
		parentHref: '/autopilot',
		segment: 'profiles',
		groupLabel: 'Profiles',
		detailTitle: 'Autopilot Profile'
	},
	{
		parentHref: '/updates',
		segment: 'rings',
		groupLabel: 'Update Rings',
		detailTitle: 'Update Ring'
	},
	{
		parentHref: '/updates',
		segment: 'feature',
		groupLabel: 'Feature Updates',
		detailTitle: 'Feature Update Profile'
	},
	{
		parentHref: '/updates',
		segment: 'quality',
		groupLabel: 'Quality Updates',
		detailTitle: 'Quality Update Profile'
	},
	{
		parentHref: '/updates',
		segment: 'drivers',
		groupLabel: 'Driver Updates',
		detailTitle: 'Driver Update Profile'
	}
];

function normalizePathname(pathname: string): string {
	if (!pathname || pathname === '/') return '/';
	return pathname.replace(/\/+$/, '') || '/';
}

function findNestedSection(parentHref: string, segment: string): NestedSectionMeta | undefined {
	return NESTED_SECTIONS.find(
		(entry) => entry.parentHref === parentHref && entry.segment === segment
	);
}

export function getRouteTitle(pathname: string): string {
	const normalized = normalizePathname(pathname);
	const exact = ROUTES_BY_HREF.get(normalized);
	if (exact) return exact.title;

	const segments = normalized.split('/').filter(Boolean);
	if (segments.length === 0) return DASHBOARD_ROUTE.title;

	const parentHref = `/${segments[0]}`;
	const parent = ROUTES_BY_HREF.get(parentHref);

	if (segments.length === 2) {
		if (parentHref === '/reports') {
			return REPORT_TITLES[segments[1] as ReportType] ?? 'Report';
		}
		return parent?.detailTitle ?? parent?.title ?? APP_TITLE;
	}

	const nested = findNestedSection(parentHref, segments[1]);
	if (nested) return nested.detailTitle;

	return parent?.detailTitle ?? parent?.title ?? APP_TITLE;
}

export function getDocumentTitle(pathname: string): string {
	const routeTitle = getRouteTitle(pathname);
	if (routeTitle === APP_TITLE) return APP_TITLE;
	return `${routeTitle} — ${APP_TITLE}`;
}

export function getBreadcrumbs(pathname: string): BreadcrumbItem[] {
	const normalized = normalizePathname(pathname);
	if (normalized === '/') {
		return [{ label: DASHBOARD_ROUTE.title, href: DASHBOARD_ROUTE.href }];
	}

	const exact = ROUTES_BY_HREF.get(normalized);
	if (exact) {
		return [{ label: exact.title, href: exact.href }];
	}

	const segments = normalized.split('/').filter(Boolean);
	const parentHref = `/${segments[0]}`;
	const parent = ROUTES_BY_HREF.get(parentHref);

	if (!parent) {
		return segments.map((segment, index) => ({
			label: segment,
			href: `/${segments.slice(0, index + 1).join('/')}`
		}));
	}

	if (segments.length === 2) {
		const leafLabel =
			parentHref === '/reports'
				? (REPORT_TITLES[segments[1] as ReportType] ?? segments[1])
				: segments[1];
		return [
			{ label: parent.title, href: parent.href },
			{ label: leafLabel, href: normalized }
		];
	}

	const nested = findNestedSection(parentHref, segments[1]);
	if (nested) {
		return [
			{ label: parent.title, href: parent.href },
			{ label: nested.groupLabel },
			{ label: segments.slice(2).join('/'), href: normalized }
		];
	}

	return [
		{ label: parent.title, href: parent.href },
		{ label: segments.slice(1).join('/'), href: normalized }
	];
}
