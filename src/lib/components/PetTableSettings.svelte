<script lang="ts">
	import SettingsIcon from '@lucide/svelte/icons/settings';
	import { Button } from '#lib/components/ui/button/index.js';
	import * as Popover from '#lib/components/ui/popover/index.js';
	import * as ToggleGroup from '#lib/components/ui/toggle-group/index.js';
	import { HATCH_TIME_OPTIONS, normalizeHatchTimeMode } from '#lib/hatch-time-options.js';
	import { setPetAggregates, type HatchSettings } from '#lib/settings/hatch-settings.js';
	import { m } from '#lib/paraglide/messages.js';

	let { settings = $bindable() }: { settings: HatchSettings } = $props();
	const petAggregateOptions = [
		{ id: 'legendary', label: m.pet_aggregate_legendary },
		{ id: 'secret', label: m.pet_aggregate_secret },
		{ id: 'celestial', label: m.pet_aggregate_celestial },
		{ id: 'infinity', label: m.pet_aggregate_infinity }
	] as const;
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
		<h3 id="chance-display-heading" class="text-sm font-medium">
			{m.pet_chance_display_settings()}
		</h3>
		<ToggleGroup.Root
			type="single"
			orientation="horizontal"
			variant="outline"
			size="sm"
			spacing={1}
			class="grid w-full grid-cols-3 gap-1"
			aria-labelledby="chance-display-heading"
			bind:value={() => settings.chanceDisplay, (value) => (settings.chanceDisplay = value)}
		>
			<ToggleGroup.Item class="max-md:min-h-11" value="auto"
				>{m.chance_display_auto()}</ToggleGroup.Item
			>
			<ToggleGroup.Item class="max-md:min-h-11" value="percent"
				>{m.chance_display_percent()}</ToggleGroup.Item
			>
			<ToggleGroup.Item class="max-md:min-h-11" value="fraction"
				>{m.chance_display_fraction()}</ToggleGroup.Item
			>
		</ToggleGroup.Root>
		<h3 id="hatching-time-heading" class="text-sm font-medium">
			{m.pet_time_settings()}
		</h3>
		<ToggleGroup.Root
			type="single"
			orientation="horizontal"
			variant="outline"
			size="sm"
			spacing={1}
			class="grid w-full grid-cols-2 gap-1"
			aria-labelledby="hatching-time-heading"
			bind:value={
				() => settings.petTable, (value) => (settings.petTable = normalizeHatchTimeMode(value))
			}
		>
			{#each HATCH_TIME_OPTIONS as option (option.id)}
				<ToggleGroup.Item
					value={option.id}
					class="h-auto min-h-11 min-w-0 text-center [overflow-wrap:anywhere] whitespace-normal md:min-h-8"
				>
					{option.label()}
				</ToggleGroup.Item>
			{/each}
		</ToggleGroup.Root>
		<h3 id="pet-aggregate-heading" class="text-sm font-medium">
			{m.pet_aggregate_heading()}
		</h3>
		<ToggleGroup.Root
			type="multiple"
			orientation="horizontal"
			variant="outline"
			size="sm"
			spacing={1}
			class="grid w-full grid-cols-2 gap-1"
			aria-labelledby="pet-aggregate-heading"
			bind:value={() => settings.petAggregates, (value) => setPetAggregates(settings, value)}
		>
			{#each petAggregateOptions as option (option.id)}
				<ToggleGroup.Item
					value={option.id}
					class="h-auto min-h-11 min-w-0 text-center [overflow-wrap:anywhere] whitespace-normal md:min-h-8"
				>
					{option.label()}
				</ToggleGroup.Item>
			{/each}
		</ToggleGroup.Root>
	</Popover.Content>
</Popover.Root>
