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
				class="max-md:size-11"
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
		class="flex max-h-[min(24rem,var(--bits-popover-content-available-height))] w-72 max-w-[calc(100vw-2rem)] flex-col gap-2 overflow-y-auto"
	>
		{@render children?.()}
	</Popover.Content>
</Popover.Root>
