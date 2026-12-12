<script lang="ts">
	import type { Picture } from '@sveltejs/enhanced-img';
	import InfoIcon from '@lucide/svelte/icons/info';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale } from '#lib/paraglide/runtime.js';
	import type { Engine } from '#lib/calc/engine.js';
	import { formatSummaryNumber } from '#lib/calc/summary-format.js';
	import {
		calculateStatsSummary,
		type SummaryStatId,
		type SummaryView
	} from '#lib/calc/summary.js';
	import type { EggResult, EggDef, Selection } from '#lib/calc/types.js';
	import { label } from '#lib/i18n/labels.js';
	import { image, uiImage } from '#lib/images/assets.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import * as Item from '#lib/components/ui/item/index.js';
	import * as Popover from '#lib/components/ui/popover/index.js';
	import * as Table from '#lib/components/ui/table/index.js';
	import * as ToggleGroup from '#lib/components/ui/toggle-group/index.js';
	import { Button } from '#lib/components/ui/button/index.js';

	interface Props {
		engine: Engine;
		selection: Selection;
		egg: EggDef;
		result: EggResult;
		manualMode: boolean;
	}

	let { engine, selection, egg, result, manualMode }: Props = $props();
	let view = $state<SummaryView>('total');
	const summary = $derived(calculateStatsSummary(engine, selection, egg, result, view));
	const stats: { id: SummaryStatId; icons: Picture[] }[] = [
		{ id: 'luck', icons: [image('icons/luck')] },
		{ id: 'secretLuck', icons: [image('icons/secret-luck')] },
		{ id: 'celestialLuck', icons: [image('icons/celestial-luck')] },
		{ id: 'infinityLuck', icons: [image('icons/infinity-luck')] },
		{ id: 'shinyChance', icons: [image('icons/shiny')] },
		{ id: 'mythicChance', icons: [image('icons/mythic')] },
		{ id: 'shinyMythic', icons: [image('icons/shiny-mythic')] },
		{ id: 'xlChance', icons: [image('icons/xl')] },
		{ id: 'hatchSpeed', icons: [image('icons/hatch-speed')] },
		{ id: 'eggsPerSecond', icons: [uiImage('eggs-per-hatch')] }
	];
	function formatStat(id: SummaryStatId, value: number): string {
		if (
			id === 'shinyChance' ||
			id === 'mythicChance' ||
			id === 'shinyMythic' ||
			id === 'xlChance'
		) {
			return value === 0
				? '-'
				: m.format_fraction({
						value: formatSummaryNumber(id, value, view, getLocale())
					});
		}
		if (id === 'luck' || id === 'hatchSpeed')
			return formatSummaryNumber(id, value, view, getLocale());
		const formatted = formatSummaryNumber(id, value, view, getLocale());
		if (id === 'eggsPerSecond') return formatted;
		return m.format_multiplier({ value: formatted });
	}
</script>

<Card.Root role="listitem" class="w-full min-w-0 gap-2 py-3">
	<Card.Header class="flex flex-wrap items-center justify-between gap-2 px-3">
		<Card.Title><h2>{m.stats_current()}</h2></Card.Title>
		<Card.Action class="flex flex-wrap justify-end gap-2">
			<ToggleGroup.Root
				type="single"
				bind:value={
					() => view,
					(value) => {
						if (value === 'debug' || value === 'total') view = value;
					}
				}
				variant="outline"
				size="sm"
				aria-label={m.stats_current()}
			>
				<ToggleGroup.Item value="total" aria-label={m.stats_total()} disabled={manualMode}>
					{m.stats_total()}
				</ToggleGroup.Item>
				<ToggleGroup.Item value="debug" aria-label={m.stats_debug()} disabled={manualMode}>
					{m.stats_debug()}
				</ToggleGroup.Item>
			</ToggleGroup.Root>
		</Card.Action>
	</Card.Header>
	<Card.Content class="@container px-3">
		<Item.Group
			class="grid grid-cols-2 gap-1 @min-[500px]:grid-flow-col @min-[500px]:grid-rows-5 @min-[720px]:grid-cols-5 @min-[720px]:grid-rows-2 @min-[1400px]:grid-cols-10 @min-[1400px]:grid-rows-1"
		>
			{#each stats as stat (stat.id)}
				{@const statLabel = label('stat', stat.id)}
				{@const value = formatStat(stat.id, summary.values[stat.id])}
				{@const reason = summary.applicable[stat.id] ? undefined : m.stats_not_applicable()}
				<Item.Root
					role="listitem"
					class={['min-w-0 flex-nowrap gap-1 p-1.5', { 'opacity-50': reason }]}
					title={reason}
					aria-label={`${statLabel}: ${value}${reason ? `. ${reason}` : ''}`}
				>
					<Item.Media variant="icon" class="gap-1">
						{#each stat.icons as icon, index (index)}
							<enhanced:img class="size-7" src={icon} alt="" />
						{/each}
					</Item.Media>
					<Item.Content class="min-w-0 gap-0 max-md:self-start">
						<div
							class="flex min-w-0 items-center gap-1 text-xs leading-snug font-medium max-md:min-h-8 max-md:items-end max-md:leading-4 @min-[500px]:text-sm"
						>
							<span>{statLabel}</span>
							{#if stat.id === 'xlChance'}
								<Popover.Root>
									<Popover.Trigger>
										{#snippet child({ props })}
											<Button
												{...props}
												variant="ghost"
												size="icon-sm"
												class="max-md:size-11"
												aria-label={m.stats_xl_info()}
												title={m.stats_xl_info()}
											>
												<InfoIcon />
											</Button>
										{/snippet}
									</Popover.Trigger>
									<Popover.Content
										class="w-72 max-w-[calc(100vw-2rem)]"
										aria-label={m.stats_xl_info()}
									>
										<Item.Group class="gap-2">
											<Item.Root variant="muted" size="sm" role="listitem">
												<Item.Content>
													<Item.Title class="w-full justify-center text-center">
														{m.stats_xl_info()}
													</Item.Title>
												</Item.Content>
											</Item.Root>
										</Item.Group>
										<Table.Root>
											<Table.Body>
												{#each summary.xlChances as entry (entry.rarity)}
													<Table.Row>
														<Table.Cell>
															{entry.rarity === 'secret'
																? m.variant_secret_plus()
																: label('rarity', entry.rarity)}
														</Table.Cell>
														<Table.Cell class="text-right">
															{formatStat('xlChance', entry.chance)}
														</Table.Cell>
													</Table.Row>
												{/each}
											</Table.Body>
										</Table.Root>
									</Popover.Content>
								</Popover.Root>
							{/if}
						</div>
						<Item.Actions class="min-w-0 flex-wrap">
							<span class="font-medium tabular-nums">{value}</span>
						</Item.Actions>
					</Item.Content>
				</Item.Root>
			{/each}
		</Item.Group>
	</Card.Content>
</Card.Root>
