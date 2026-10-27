<script lang="ts">
	import type { Path } from '$app/types';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { getLocale, locales, localizeHref } from '#lib/paraglide/runtime.js';
	import './layout.css';
	import egg from '#lib/assets/icons/egg.png?enhanced';
	import discord from '#lib/assets/icons/discord.png?enhanced';
	import github from '#lib/assets/icons/github.png?enhanced';
	import type { LayoutProps } from './$types';
	import { m } from '#lib/paraglide/messages.js';
	import * as NavigationMenu from '#lib/components/ui/navigation-menu/index.js';
	import { Button } from '#lib/components/ui/button/index.js';

	let { children }: LayoutProps = $props();

	const ogLocale = {
		en: 'en_US'
	} as const;

	const navItems = [
		{ label: m.hatching_calculator(), href: '/' },
		{ label: m.team_calculator(), href: '/team-calculator' },
		{ label: m.macro(), href: '/macro' },
		{ label: m.bounties(), href: '/bounties' }
	] as const;
</script>

<svelte:head>
	<title>{m.page_title()}</title>
	<link rel="icon" type="image/png" sizes="32x32" href="/favicon-32x32.png" />
	<link rel="icon" type="image/png" sizes="64x64" href="/favicon-32x32.png" />
	<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon-180x180.png" />
	<meta property="og:title" content={m.page_title()} />
	<meta property="og:description" content={m.page_description()} />
	<meta property="og:type" content="website" />
	<meta property="og:url" content={page.url.href} />
	<meta property="og:image" content="https://hatchinghelper.com/og-image.png" />
	<meta property="og:locale" content={ogLocale[getLocale()]} />
	<meta property="og:locale:alternate" content="en_US" />
</svelte:head>

<header class="flex items-center justify-between border-b px-4 py-3">
	<div class="flex items-center gap-6">
		<a class="flex items-center gap-2" href={resolve('/')}>
			<enhanced:img class="size-8" src={egg} alt={m.egg_icon()} />
			<span class="flex flex-col font-bold text-primary"
				>{m.hatching_helper()}<small class="text-xs font-light text-muted-foreground"
					>{m.bgsi()}</small
				></span
			>
		</a>

		<NavigationMenu.Root>
			<NavigationMenu.List>
				{#each navItems as item (item.href)}
					<NavigationMenu.Item>
						<NavigationMenu.Link href={resolve(item.href)}>{item.label}</NavigationMenu.Link>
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
			aria-label={m.discord()}
			variant="ghost"><enhanced:img class="size-6" src={discord} alt={m.discord()} /></Button
		>
		<Button
			href="https://github.com/ApexNite/bgsi-hatching-helper"
			target="_blank"
			rel="noopener noreferrer"
			size="icon"
			aria-label={m.github()}
			variant="ghost"><enhanced:img class="size-6" src={github} alt={m.github()} /></Button
		>
	</div>
</header>

{@render children()}

<div style="display:none">
	{#each locales as locale (locale)}
		<a href={resolve(localizeHref(page.url.pathname, { locale }) as Path)}>{locale}</a>
	{/each}
</div>
