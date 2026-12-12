<script lang="ts">
	import SettingsIcon from '@lucide/svelte/icons/settings';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Checkbox } from '#lib/components/ui/checkbox/index.js';
	import * as Field from '#lib/components/ui/field/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import * as Popover from '#lib/components/ui/popover/index.js';
	import * as ToggleGroup from '#lib/components/ui/toggle-group/index.js';
	import {
		HATCH_TIME_OPTIONS,
		isSessionMinutes,
		normalizeHatchTimeMode
	} from '#lib/results/hatch-time-options.js';
	import { PET_AGGREGATE_OPTIONS } from '#lib/results/pet-aggregates.js';
	import { setPetAggregates, type HatchSettings } from '#lib/settings/hatch-settings.js';
	import { petAggregateLabel } from '#lib/i18n/settings.js';
	import { m } from '#lib/paraglide/messages.js';

	let {
		settings = $bindable(),
		sessionMinutes = $bindable()
	}: { settings: HatchSettings; sessionMinutes: number | undefined } = $props();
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
		<Field.Field orientation="horizontal" class="items-center gap-2">
			<Field.Label for="pet-table-compact-chances">{m.chance_display_compact()}</Field.Label>
			<Checkbox
				id="pet-table-compact-chances"
				bind:checked={
					() => settings.compactChances, (checked) => (settings.compactChances = checked === true)
				}
			/>
		</Field.Field>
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
		{#if settings.petTable === 'session'}
			{@const invalid = !isSessionMinutes(sessionMinutes)}
			<Field.Field data-invalid={invalid}>
				<Field.Label for="session-minutes">{m.pet_session_minutes()}</Field.Label>
				<Input
					id="session-minutes"
					type="number"
					inputmode="numeric"
					min={1}
					step={1}
					required
					class="max-md:min-h-11"
					aria-invalid={invalid}
					aria-describedby={invalid ? 'session-minutes-error' : undefined}
					bind:value={
						() => sessionMinutes,
						(value) => {
							sessionMinutes = value ?? undefined;
							if (isSessionMinutes(value)) settings.sessionMinutes = value;
						}
					}
				/>
				{#if invalid}
					<Field.Error id="session-minutes-error">
						{sessionMinutes !== undefined && sessionMinutes > Number.MAX_SAFE_INTEGER
							? m.pet_session_too_large()
							: m.pet_session_invalid()}
					</Field.Error>
				{/if}
			</Field.Field>
		{/if}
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
			{#each PET_AGGREGATE_OPTIONS as id (id)}
				<ToggleGroup.Item
					value={id}
					class="h-auto min-h-11 min-w-0 text-center [overflow-wrap:anywhere] whitespace-normal md:min-h-8"
				>
					{petAggregateLabel(id)()}
				</ToggleGroup.Item>
			{/each}
		</ToggleGroup.Root>
	</Popover.Content>
</Popover.Root>
