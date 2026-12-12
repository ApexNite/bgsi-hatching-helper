<script lang="ts">
	import type { Path } from '$app/types';
	import { asset, resolve } from '$app/paths';
	import { page } from '$app/state';
	import { getLocale, locales, localizeHref } from '#lib/paraglide/runtime.js';
	import './layout.css';
	import { uiImage } from '#lib/images/assets.js';
	import type { LayoutProps } from './$types';
	import { m } from '#lib/paraglide/messages.js';
	import * as NavigationMenu from '#lib/components/ui/navigation-menu/index.js';
	import { Button } from '#lib/components/ui/button/index.js';

	let { children }: LayoutProps = $props();

	const ogLocale = {
		en: 'en_US'
	} as const;

	const navItems = [
		{ label: m.nav_hatching_calculator(), href: '/' },
		{ label: m.nav_team_calculator(), href: '/team-calculator' },
		{ label: m.nav_macro(), href: '/macro' }
	] as const;
	const buildDate = import.meta.env.PUBLIC_BUILD_DATE;
	const formattedBuildDate = new Intl.DateTimeFormat(getLocale(), {
		dateStyle: 'long',
		timeZone: 'UTC'
	}).format(new Date(`${buildDate}T00:00:00Z`));

	const routeSeo = $derived.by(() => {
		switch (page.route.id) {
			case '/team-calculator':
				return {
					title: m.team_calculator_page_title(),
					description: m.team_calculator_page_description(),
					noindex: false
				};
			case '/macro':
				return {
					title: m.macro_page_title(),
					description: m.macro_page_description(),
					noindex: true
				};
			default:
				return {
					title: m.page_title(),
					description: m.page_description(),
					noindex: false
				};
		}
	});
	const canonicalUrl = $derived(`https://hatchinghelper.com${page.url.pathname}`);
	const ldJson = JSON.stringify({
		'@context': 'https://schema.org',
		'@type': 'WebApplication',
		name: 'Hatching Helper',
		url: 'https://hatchinghelper.com/',
		description: m.page_description(),
		applicationCategory: 'UtilitiesApplication',
		operatingSystem: 'Any',
		isAccessibleForFree: true
	});
</script>

<svelte:head>
	<title>{routeSeo.title}</title>
	<meta name="description" content={routeSeo.description} />
	<link rel="canonical" href={canonicalUrl} />
	<link rel="icon" type="image/png" sizes="32x32" href={asset('favicon-32x32.png')} />
	<link rel="icon" type="image/png" sizes="64x64" href={asset('favicon-64x64.png')} />
	<link rel="apple-touch-icon" sizes="180x180" href={asset('apple-touch-icon-180x180.png')} />
	<meta name="robots" content={routeSeo.noindex ? 'noindex,follow' : 'index,follow'} />
	<meta name="twitter:card" content="summary_large_image" />
	<meta name="twitter:title" content={routeSeo.title} />
	<meta name="twitter:description" content={routeSeo.description} />
	<meta name="twitter:image" content="https://hatchinghelper.com/og-image.png" />
	<meta property="og:title" content={routeSeo.title} />
	<meta property="og:description" content={routeSeo.description} />
	<meta property="og:type" content="website" />
	<meta property="og:url" content={canonicalUrl} />
	<meta property="og:image" content="https://hatchinghelper.com/og-image.png" />
	<meta property="og:locale" content={ogLocale[getLocale()]} />
	<meta property="og:locale:alternate" content="en_US" />
	<svelte:element this={'script'} type="application/ld+json">{ldJson}</svelte:element>
</svelte:head>

<div class="flex min-h-screen flex-col supports-[height:100dvh]:min-h-dvh">
	<header
		class="grid grid-cols-[1fr_auto] items-center gap-y-3 border-b px-4 py-3 md:flex md:justify-between"
	>
		<div class="contents md:flex md:items-center md:gap-6">
			<a class="flex items-center gap-2" href={resolve('/')}>
				<enhanced:img class="size-8" src={uiImage('logo')} alt={m.app_egg_icon()} />
				<span class="flex flex-col font-bold text-primary">
					{m.app_name()}<small class="text-xs font-light text-muted-foreground">
						{m.app_game_name()}
					</small>
				</span>
			</a>

			<NavigationMenu.Root
				class="col-span-2 row-start-2 w-full max-w-full justify-start md:w-auto md:max-w-max"
			>
				<NavigationMenu.List class="grid w-full grid-cols-3 md:flex md:w-auto">
					{#each navItems as item (item.href)}
						<NavigationMenu.Item class="min-w-0">
							<NavigationMenu.Link
								class="min-h-11 justify-center text-center whitespace-normal md:min-h-0"
								href={resolve(item.href)}
								active={page.route.id === item.href}
								aria-current={page.route.id === item.href ? 'page' : undefined}
							>
								{item.label}
							</NavigationMenu.Link>
						</NavigationMenu.Item>
					{/each}
				</NavigationMenu.List>
			</NavigationMenu.Root>
		</div>

		<div class="flex items-center gap-3">
			<Button
				href="https://discord.gg/hmRJrchEgy"
				target="_blank"
				rel="noopener noreferrer"
				size="icon"
				class="size-11 md:size-8"
				aria-label={m.social_discord()}
				variant="ghost"
			>
				<enhanced:img class="size-6" src={uiImage('discord')} alt={m.social_discord()} />
			</Button>
			<Button
				href="https://github.com/ApexNite/bgsi-hatching-helper"
				target="_blank"
				rel="noopener noreferrer"
				size="icon"
				class="size-11 md:size-8"
				aria-label={m.social_github()}
				variant="ghost"
			>
				<enhanced:img class="size-6" src={uiImage('github')} alt={m.social_github()} />
			</Button>
		</div>
	</header>

	<main class="flex flex-1 flex-col">
		{@render children()}
	</main>

	<footer
		class="flex flex-col items-center gap-1 border-t px-4 py-3 text-center text-sm text-muted-foreground sm:flex-row sm:flex-wrap sm:justify-center sm:gap-x-4 sm:gap-y-1"
	>
		<p>{m.footer_last_updated()} <time datetime={buildDate}>{formattedBuildDate}</time></p>
		<p>
			{m.footer_data_source()}
			<a class="underline underline-offset-4" href="https://bgsi.io">bgsi.io</a>.
		</p>
		<p>
			{m.footer_attribution()}
		</p>
	</footer>

	<div style="display:none">
		{#each locales as locale (locale)}
			<a href={resolve(localizeHref(page.url.pathname, { locale }) as Path)}>{locale}</a>
		{/each}
	</div>
</div>
