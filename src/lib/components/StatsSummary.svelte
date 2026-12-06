<script lang="ts">
	import type { Picture } from '@sveltejs/enhanced-img';
	import InfoIcon from '@lucide/svelte/icons/info';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale } from '#lib/paraglide/runtime.js';
	import type { Engine } from '#lib/calc/engine.js';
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
		selection: Selection | null;
		egg: EggDef;
		result: EggResult | null;
	}

	let { engine, selection, egg, result }: Props = $props();
	let view = $state<SummaryView>('total');

	const summary = $derived(
		selection && result ? calculateStatsSummary(engine, selection, egg, result, view) : null
	);
	const numberFormat = $derived(
		new Intl.NumberFormat(getLocale(), { maximumSignificantDigits: 6 })
	);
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
	const otherXlChances = $derived(
		summary?.xlChances.filter((entry) => entry.rarity !== 'secret') ?? []
	);

	function formatStat(id: SummaryStatId, value: number): string {
		if (
			id === 'shinyChance' ||
			id === 'mythicChance' ||
			id === 'shinyMythic' ||
			id === 'xlChance'
		) {
			return value === 0 ? '-' : `1 / ${numberFormat.format(1 / value)}`;
		}
		if (id === 'luck' || id === 'hatchSpeed') return `${numberFormat.format(value)}%`;
		if (id === 'eggsPerSecond') return numberFormat.format(value);
		return `${numberFormat.format(value)}x`;
	}

	function onValueChange(value: string) {
		if (value === 'debug' || value === 'total') view = value;
	}
</script>

<Card.Root role="listitem" class="w-full min-w-0 gap-2 py-3">
	<Card.Header class="px-3">
		<Card.Title>{m.current_stats()}</Card.Title>
		<Card.Action>
			<ToggleGroup.Root
				type="single"
				value={view}
				{onValueChange}
				variant="outline"
				size="sm"
				aria-label={m.current_stats()}
			>
				<ToggleGroup.Item value="total" aria-label={`${m.stats_total()}}`}>
					{m.stats_total()}
				</ToggleGroup.Item>
				<ToggleGroup.Item value="debug" aria-label={`${m.stats_debug()}`}>
					{m.stats_debug()}
				</ToggleGroup.Item>
			</ToggleGroup.Root>
		</Card.Action>
	</Card.Header>
	<Card.Content class="@container px-3">
		<Item.Group
			class="grid grid-cols-1 gap-1 @min-[500px]:grid-flow-col @min-[500px]:grid-cols-2 @min-[500px]:grid-rows-5 @min-[720px]:grid-cols-5 @min-[720px]:grid-rows-2"
		>
			{#each stats as stat (stat.id)}
				{@const statLabel = label('stat', stat.id)}
				{@const value = summary ? formatStat(stat.id, summary.values[stat.id]) : '-'}
				{@const reason =
					summary && !summary.applicable[stat.id] ? m.stats_not_applicable() : undefined}
				<Item.Root
					role="listitem"
					class={reason
						? 'min-w-0 flex-nowrap gap-1 p-1.5 opacity-50'
						: 'min-w-0 flex-nowrap gap-1 p-1.5'}
					title={reason}
					aria-label={reason ? `${statLabel}: ${value}. ${reason}` : `${statLabel}: ${value}`}
				>
					<Item.Media variant="icon" class="gap-1">
						{#each stat.icons as icon, index (index)}
							<enhanced:img class="size-7" src={icon} alt="" />
						{/each}
					</Item.Media>
					<Item.Content class="min-w-0 gap-0">
						<Item.Title class="truncate">{statLabel}</Item.Title>
						<Item.Actions class="gap-1">
							<span class="font-medium tabular-nums">{value}</span>
							{#if stat.id === 'xlChance'}
								<Popover.Root>
									<Popover.Trigger>
										{#snippet child({ props })}
											<Button
												{...props}
												variant="ghost"
												size="icon-xs"
												aria-label={m.stats_xl_info()}
												title={m.stats_xl_info()}
											>
												<InfoIcon />
											</Button>
										{/snippet}
									</Popover.Trigger>
									<Popover.Content class="w-72" aria-label={m.stats_xl_info()}>
										<Item.Group class="gap-2">
											<Item.Root variant="muted" size="sm" role="listitem">
												<Item.Content>
													<Item.Title>{m.stats_xl_info()}</Item.Title>
													<Item.Description
														class="!line-clamp-none !overflow-visible whitespace-normal"
													>
														{m.stats_xl_description()}
													</Item.Description>
												</Item.Content>
											</Item.Root>
										</Item.Group>
										<Table.Root>
											<Table.Body>
												{#each otherXlChances as entry (entry.rarity)}
													<Table.Row>
														<Table.Cell>{label('rarity', entry.rarity)}</Table.Cell>
														<Table.Cell class="text-right">
															{formatStat('xlChance', entry.chance)}
														</Table.Cell>
													</Table.Row>
												{/each}
												{#if !summary}
													{#each ['common', 'unique', 'rare', 'epic', 'legendary'] as rarity (rarity)}
														<Table.Row>
															<Table.Cell>{label('rarity', rarity)}</Table.Cell>
															<Table.Cell class="text-right">-</Table.Cell>
														</Table.Row>
													{/each}
												{/if}
											</Table.Body>
										</Table.Root>
									</Popover.Content>
								</Popover.Root>
							{/if}
						</Item.Actions>
					</Item.Content>
				</Item.Root>
			{/each}
		</Item.Group>
	</Card.Content>
</Card.Root>
