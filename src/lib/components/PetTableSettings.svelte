<script lang="ts">
	import type { Snippet } from 'svelte';
	import SettingsIcon from '@lucide/svelte/icons/settings';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Popover from '#lib/components/ui/popover/index.js';
	import { m } from '#lib/paraglide/messages.js';

	let { children }: { children?: Snippet } = $props();
</script>

<Popover.Root>
	<Popover.Trigger>
		{#snippet child({ props })}
			<Button
				{...props}
				variant="ghost"
				size="icon-sm"
				aria-label={m.pet_table_settings()}
				title={m.pet_table_settings()}
			>
				<SettingsIcon />
			</Button>
		{/snippet}
	</Popover.Trigger>
	<Popover.Content
		align="end"
		role="dialog"
		aria-label={m.pet_table_settings()}
		class="flex max-h-[min(24rem,var(--bits-popover-content-available-height))] w-max max-w-[calc(100vw-2rem)] flex-col gap-4 overflow-y-auto"
	>
		{#if children}
			{@render children()}
		{/if}
	</Popover.Content>
</Popover.Root>
