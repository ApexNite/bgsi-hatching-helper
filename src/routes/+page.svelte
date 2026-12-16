<script lang="ts">
	import { onMount, tick } from 'svelte';
	import type { Attachment } from 'svelte/attachments';
	import type { Picture } from '@sveltejs/enhanced-img';
	import { Spinner } from '#lib/components/ui/spinner/index.js';
	import { m } from '#lib/paraglide/messages.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import * as Alert from '#lib/components/ui/alert/index.js';
	import * as Empty from '#lib/components/ui/empty/index.js';
	import * as Tabs from '#lib/components/ui/tabs/index.js';
	import * as Select from '#lib/components/ui/select/index.js';
	import * as Command from '#lib/components/ui/command/index.js';
	import * as Popover from '#lib/components/ui/popover/index.js';
	import * as Table from '#lib/components/ui/table/index.js';
	import * as ToggleGroup from '#lib/components/ui/toggle-group/index.js';
	import * as Item from '#lib/components/ui/item/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Toggle } from '#lib/components/ui/toggle/index.js';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import ChevronDownIcon from '@lucide/svelte/icons/chevron-down';
	import ArrowDownIcon from '@lucide/svelte/icons/arrow-down';
	import FilterIcon from '@lucide/svelte/icons/filter';
	import { Checkbox } from '#lib/components/ui/checkbox/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { formatMenuValue, getEngine, menuInputToStat, type SourceDef } from '#lib/calc/index.js';
	import { label } from '#lib/i18n/labels.js';
	import { petAggregateLabel, settingOptionLabel, settingSourceLabel } from '#lib/i18n/settings.js';
	import { formatChance } from '#lib/results/chance-format.js';
	import { HATCH_TIME_OPTIONS, isSessionMinutes } from '#lib/results/hatch-time-options.js';
	import { calculatePetAggregates, comparePetTableRows } from '#lib/results/pet-aggregates.js';
	import { comparePets, petRarity } from '#lib/results/pet-order.js';
	import PetImage from '#lib/components/PetImage.svelte';
	import StatsSummary from '#lib/components/StatsSummary.svelte';
	import PetTableSettings from '#lib/components/PetTableSettings.svelte';
	import {
		categoryImage,
		eggImage,
		image,
		levelImage,
		sourceImage,
		uiImage,
		worldImage
	} from '#lib/images/assets.js';
	import SettingsSection from '#lib/settings/SettingsSection.svelte';
	import SettingField from '#lib/settings/SettingField.svelte';
	import {
		bountyFor,
		bountyPets,
		defaultSettings,
		enchantGroups,
		getCount,
		hasOption,
		sanitizeEggsPerHatch,
		sanitizeManualStat,
		sectionRows,
		selectOptions,
		selectValue,
		setBounty,
		setCount,
		setOption,
		setSelectValue,
		setToggle,
		setToggles,
		toSelection,
		type SettingRow
	} from '#lib/settings/hatch-settings.js';
	import {
		readSettingsCookie,
		writeSettingsCookie,
		type SettingsCookieLoad,
		type SettingsCookieSave
	} from '#lib/settings/settings-cookie.js';

	const engine = getEngine();
	const data = engine.data;
	let today = $state(new Date());
	let mode = $state<'calculated' | 'manual'>('calculated');
	let settings = $state(defaultSettings());
	let clearedSourceCounts = $state<Record<string, boolean>>({});
	let clearedEggsPerHatch = $state(false);
	let cookieLoadStatus = $state<SettingsCookieLoad['status']>();
	let cookieSaveStatus = $state<SettingsCookieSave>();
	const cookie = {
		read: () => document.cookie,
		write: (value: string) => (document.cookie = value)
	};
	const storageWarning = $derived(
		cookieLoadStatus === 'unavailable' || cookieLoadStatus === 'invalid'
			? m.settings_storage_read_failure()
			: cookieSaveStatus === 'too-large'
				? m.settings_storage_too_large()
				: cookieSaveStatus === 'write-failed'
					? m.settings_storage_write_failure()
					: ''
	);
	let sessionMinutes = $state<number | undefined>(defaultSettings().sessionMinutes);
	let eggOpen = $state(false);
	let openSingleSelect = $state<string>();
	let eggTrigger = $state<HTMLButtonElement>(null!);
	let showXl = $state(false);
	let showSuper = $state(false);
	const activePetFilterCount = $derived(
		Number(settings.hideNonSpecialPets) + Number(settings.hideLegendaryPets)
	);
	let resultsInView = $state(true);

	const watchResults: Attachment<HTMLElement> = (node) => {
		const observer = new IntersectionObserver(([entry]) => (resultsInView = entry.isIntersecting), {
			rootMargin: '0px 0px -40% 0px'
		});
		observer.observe(node);
		return () => observer.disconnect();
	};

	function scrollToResults() {
		const heading = document.getElementById('pet-chances-heading');
		const smooth = !matchMedia('(prefers-reduced-motion: reduce)').matches;
		heading?.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' });
		heading?.focus({ preventScroll: true });
	}

	onMount(() => {
		const restored = readSettingsCookie(cookie, data, manualValues);
		if (restored.status === 'loaded') {
			settings = restored.settings;
			mode = restored.mode;
			manualValues = sanitizeManualValues(restored.manualValues);
			showXl = restored.showXl === true;
			showSuper = restored.showSuper === true;
			const cleared = restored.clearedInputs;
			sessionMinutes = cleared?.sessionMinutes ? undefined : settings.sessionMinutes;
			clearedEggsPerHatch = cleared?.eggsPerHatch === true && settings.eggsPerHatch === 1;
			clearedSourceCounts = Object.fromEntries(
				(cleared?.sourceCounts ?? [])
					.filter((id) => getCount(settings, id) === 0)
					.map((id) => [id, true])
			);
		}
		cookieLoadStatus = restored.status;

		let timeout: ReturnType<typeof setTimeout>;
		const refreshAtNextUtcDay = () => {
			const now = new Date();
			today = now;
			const nextUtcDay = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1);
			timeout = setTimeout(refreshAtNextUtcDay, nextUtcDay - now.getTime());
		};
		const now = new Date();
		timeout = setTimeout(
			refreshAtNextUtcDay,
			Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1) - now.getTime()
		);
		return () => clearTimeout(timeout);
	});

	const egg = $derived(data.eggs.find((e) => e.id === settings.egg) ?? data.eggs[0]);

	const eggCategories = ['rifts', 'index', 'egg-buffs'];
	const tabs = [
		{
			id: 'boosts',
			title: m.settings_boosts,
			sections: [
				{ title: m.settings_events, categories: ['event-board', 'events'], multiselect: true },
				{ title: m.settings_potions, categories: ['potions', 'elixirs'], multiselect: true },
				{ title: m.settings_runes, categories: ['runes'] },
				{ title: m.settings_environment, categories: ['environment-buffs'] }
			]
		},
		{
			id: 'progress',
			title: m.settings_progress,
			sections: [
				{ title: m.settings_milestones, categories: ['milestones'] },
				{ title: m.settings_mastery, categories: ['masteries'] },
				{ title: m.settings_leveled_buffs, categories: ['blessings', 'season'] },
				{ title: m.settings_event_upgrades, categories: ['upgrades'] },
				{ title: m.settings_shrine_buff, categories: ['shrine-buffs'] },
				{ title: m.settings_fragments, categories: ['fragments'] },
				{ title: m.settings_paid, categories: ['gamepasses', 'daily-perks'] }
			]
		}
	];
	const enchants = $derived(enchantGroups(data, egg, 'enchants'));
	const bounties = bountyPets(data);
	const baseSecretXlChance = data.variants.find((variant) => variant.id === 'xl')!.baseByRarity!
		.secret!;
	const manualFields = [
		{ id: 'luck', unit: m.unit_percent(), oneIn: false, icon: 'icons/luck' },
		{ id: 'secretLuck', unit: m.unit_multiplier(), oneIn: false, icon: 'icons/secret-luck' },
		{ id: 'infinityLuck', unit: m.unit_multiplier(), oneIn: false, icon: 'icons/infinity-luck' },
		{ id: 'celestialLuck', unit: m.unit_multiplier(), oneIn: false, icon: 'icons/celestial-luck' },
		{ id: 'shinyChance', unit: m.chance_one_in(), oneIn: true, icon: 'icons/shiny' },
		{ id: 'mythicChance', unit: m.chance_one_in(), oneIn: true, icon: 'icons/mythic' },
		{ id: 'xlChance', unit: m.chance_one_in(), oneIn: true, icon: 'icons/xl' },
		{ id: 'hatchSpeed', unit: m.unit_percent(), oneIn: false, icon: 'icons/hatch-speed' }
	] as const;
	let manualValues = $state<Record<string, number | undefined>>(
		sanitizeManualValues(
			Object.fromEntries(
				manualFields.map((field) => {
					const stat = data.stats.find((stat) => stat.id === field.id)!;
					const line = data.menuDisplay.lines.find((line) => line.stat === field.id);
					if (field.id === 'xlChance') {
						return [field.id, Math.round(1 / baseSecretXlChance)];
					}
					return [
						field.id,
						line ? formatMenuValue(line.format, stat.initial, stat.scale).value : stat.initial
					];
				})
			)
		)
	);

	function sanitizeManualValues(values: Record<string, number | undefined>) {
		return Object.fromEntries(
			manualFields.map((field) => [field.id, sanitizeManualStat(values[field.id])])
		);
	}

	const selection = $derived.by(() => {
		const selection = toSelection(data, settings, today);
		if (mode === 'manual') {
			selection.manualStats = Object.fromEntries(
				manualFields.map((field) => {
					const value = manualValues[field.id];
					if (value === undefined && field.oneIn) return [field.id, 0];
					const line = data.menuDisplay.lines.find((line) => line.stat === field.id);
					const input = value ?? 0;
					if (field.id === 'xlChance') return [field.id, 1 / input / baseSecretXlChance];
					return [field.id, line ? menuInputToStat(line, input) : field.oneIn ? 1 / input : input];
				})
			);
		}
		return selection;
	});
	const result = $derived(
		engine.calculateEgg(settings.egg, selection, {
			state: settings.eggState,
			variants: { xl: showXl }
		})
	);
	const sortedPets = $derived(result.pets.toSorted(comparePets));
	const aggregateRows = $derived(
		calculatePetAggregates(sortedPets, settings.petAggregates, { xl: showXl, super: showSuper })
	);
	const petTableRows = $derived.by(() => {
		const visiblePets = sortedPets
			.map((pet) => ({
				type: 'pet' as const,
				pet,
				isSuper: showSuper && pet.variantChances.super > 0
			}))
			.filter(
				({ pet, isSuper }) =>
					(!settings.hideNonSpecialPets ||
						!['common', 'unique', 'rare', 'epic'].includes(pet.rarity)) &&
					(!settings.hideLegendaryPets || pet.rarity !== 'legendary' || isSuper)
			);
		return [
			...visiblePets,
			...aggregateRows
				.filter(
					(aggregate) =>
						!settings.hideLegendaryPets ||
						aggregate.id !== 'legendary' ||
						(showSuper &&
							visiblePets.some(({ pet, isSuper }) => pet.rarity === 'legendary' && isSuper))
				)
				.map((aggregate) => ({ type: 'aggregate' as const, aggregate }))
		].toSorted(comparePetTableRows);
	});
	const eggsPerSecond = $derived(engine.eggsPerSecond(selection, settings.egg));
	const estimateOption = $derived(
		settings.petTable === 'session' && !isSessionMinutes(sessionMinutes)
			? undefined
			: HATCH_TIME_OPTIONS.find((option) => option.id === settings.petTable)
	);

	function rarityBadgeClasses(rarity: ReturnType<typeof petRarity>) {
		return [
			`pet-rarity-badge pet-rarity-badge--${rarity} gap-1 rounded-[4px] border-current bg-transparent px-1.5 py-0.5 text-xs font-bold capitalize transition-none`,
			{
				'text-white': rarity === 'common',
				'text-[#fec394]': rarity === 'unique',
				'text-[#ff6161]': rarity === 'rare',
				'text-[#d166fd]': rarity === 'epic',
				'text-[#f700ff]': rarity === 'secret'
			}
		];
	}

	function persistSettings() {
		if (cookieLoadStatus !== 'loaded' && cookieLoadStatus !== 'missing') return;
		const clearedCounts = Object.keys(clearedSourceCounts).filter((id) => clearedSourceCounts[id]);
		cookieSaveStatus = writeSettingsCookie(cookie, {
			settings,
			mode,
			manualValues,
			showXl,
			showSuper,
			clearedInputs:
				clearedEggsPerHatch || clearedCounts.length || sessionMinutes === undefined
					? {
							eggsPerHatch: clearedEggsPerHatch || undefined,
							sourceCounts: clearedCounts.length ? clearedCounts : undefined,
							sessionMinutes: sessionMinutes === undefined || undefined
						}
					: undefined
		});
	}
	$effect(persistSettings);
	const PRESETS_STORAGE_KEY = 'bgsiodds-user-presets-v2';
	const LEGACY_PRESET_KEY = 'bgsiodds-user-preset-v1';

	interface SavedPreset {
		id: string;
		name: string;
		settings: ReturnType<typeof defaultSettings>;
		mode: 'calculated' | 'manual';
		manualValues: Record<string, number | undefined>;
		showXl: boolean;
		showSuper: boolean;
		sessionMinutes: number | undefined;
	}

	let savedPresets = $state<SavedPreset[]>([]);
	let selectedPresetId = $state<string>('');
	let presetNameInput = $state<string>('Main Account');
	let presetStatus = $state('');
	let presetStatusTimer: ReturnType<typeof setTimeout> | undefined;

	function showPresetFeedback(msg: string) {
		presetStatus = msg;
		clearTimeout(presetStatusTimer);
		presetStatusTimer = setTimeout(() => {
			presetStatus = '';
		}, 2000);
	}

	function persistPresetsList(list: SavedPreset[]) {
		savedPresets = list;
		try {
			localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(list));
		} catch {
			showPresetFeedback('Storage full');
		}
	}

	onMount(() => {
		try {
			const rawList = localStorage.getItem(PRESETS_STORAGE_KEY);
			if (rawList) {
				const parsed = JSON.parse(rawList);
				if (Array.isArray(parsed)) {
					savedPresets = parsed;
					if (parsed.length > 0) {
						selectedPresetId = parsed[0].id;
						presetNameInput = parsed[0].name;
					}
					return;
				}
			}
			const legacyRaw = localStorage.getItem(LEGACY_PRESET_KEY);
			if (legacyRaw) {
				const legacy = JSON.parse(legacyRaw);
				const migrated: SavedPreset = {
					id: 'preset-1',
					name: 'Main Account',
					settings: legacy.settings ?? defaultSettings(),
					mode: legacy.mode === 'manual' ? 'manual' : 'calculated',
					manualValues: legacy.manualValues ?? {},
					showXl: Boolean(legacy.showXl),
					showSuper: Boolean(legacy.showSuper),
					sessionMinutes: legacy.sessionMinutes
				};
				persistPresetsList([migrated]);
				selectedPresetId = migrated.id;
				presetNameInput = migrated.name;
			}
		} catch {
			savedPresets = [];
		}
	});

	function handleSelectPreset(id: string) {
		selectedPresetId = id;
		const found = savedPresets.find((p) => p.id === id);
		if (found) {
			presetNameInput = found.name;
		}
	}

	function saveOrCreatePreset(asNew = false) {
		const cleanName = presetNameInput.trim() || `Loadout ${savedPresets.length + 1}`;
		const existingIndex = asNew ? -1 : savedPresets.findIndex((p) => p.id === selectedPresetId);

		const entry: SavedPreset = {
			id: existingIndex >= 0 ? savedPresets[existingIndex].id : `preset-${Date.now()}`,
			name: cleanName,
			settings: JSON.parse(JSON.stringify(settings)),
			mode,
			manualValues: { ...manualValues },
			showXl,
			showSuper,
			sessionMinutes
		};

		const next = [...savedPresets];
		if (existingIndex >= 0) {
			next[existingIndex] = entry;
			showPresetFeedback(`Updated "${cleanName}"!`);
		} else {
			next.push(entry);
			showPresetFeedback(`Saved "${cleanName}"!`);
		}

		persistPresetsList(next);
		selectedPresetId = entry.id;
		presetNameInput = entry.name;
	}

	function loadSelectedPreset() {
		const found = savedPresets.find((p) => p.id === selectedPresetId);
		if (!found) return;
		if (found.settings) {
			settings = Object.assign(defaultSettings(), JSON.parse(JSON.stringify(found.settings)));
		}
		if (found.mode === 'calculated' || found.mode === 'manual') {
			mode = found.mode;
		}
		if (found.manualValues) {
			manualValues = sanitizeManualValues(found.manualValues);
		}
		if (typeof found.showXl === 'boolean') showXl = found.showXl;
		if (typeof found.showSuper === 'boolean') showSuper = found.showSuper;
		if (found.sessionMinutes !== undefined) sessionMinutes = found.sessionMinutes;
		clearedSourceCounts = {};
		clearedEggsPerHatch = false;
		showPresetFeedback(`Loaded "${found.name}"!`);
	}

	function deleteSelectedPreset() {
		if (!selectedPresetId) return;
		const next = savedPresets.filter((p) => p.id !== selectedPresetId);
		persistPresetsList(next);
		if (next.length > 0) {
			selectedPresetId = next[0].id;
			presetNameInput = next[0].name;
		} else {
			selectedPresetId = '';
			presetNameInput = 'Main Account';
		}
		showPresetFeedback('Deleted');
	}

	function resetAllSettings() {
		const defaults = defaultSettings();
		settings = defaults;
		mode = 'calculated';
		showXl = false;
		showSuper = false;
		sessionMinutes = defaults.sessionMinutes;
		clearedSourceCounts = {};
		clearedEggsPerHatch = false;
		manualValues = sanitizeManualValues(
			Object.fromEntries(
				manualFields.map((field) => {
					const stat = data.stats.find((s) => s.id === field.id)!;
					const line = data.menuDisplay.lines.find((l) => l.stat === field.id);
					if (field.id === 'xlChance') {
						return [field.id, Math.round(1 / baseSecretXlChance)];
					}
					return [
						field.id,
						line ? formatMenuValue(line.format, stat.initial, stat.scale).value : undefined
					];
				})
			)
		);
		showPresetFeedback('Reset!');
	}
	interface Option {
		value: string;
		label: string;
		icon?: Picture;
	}
</script>

{#snippet chanceCell(chance: number, columnLabel: string)}
	<Table.Cell
		role="cell"
		class="min-w-0 text-center break-normal wrap-normal whitespace-normal max-md:before:block max-md:before:text-xs max-md:before:text-muted-foreground max-md:before:content-[attr(data-label)]"
		data-label={columnLabel}
	>
		<span class={{ 'wrap-anywhere': settings.chanceDisplay === 'percent' }}>
			{#each formatChance(chance, undefined, settings.chanceDisplay, settings.compactChances).split(',') as group, index (index)}{#if index > 0},<wbr
					/>{/if}{group}{/each}
		</span>
		{#if estimateOption && Number.isFinite(eggsPerSecond) && (estimateOption.id === 'session' || (chance > 0 && eggsPerSecond > 0))}
			{@const estimate = estimateOption.format(
				chance,
				eggsPerSecond,
				settings.eggsPerHatch,
				settings.sessionMinutes,
				settings.compactChances
			)}
			{#if estimate}
				<div
					class="mx-auto mt-1 max-w-32 text-center text-xs wrap-anywhere whitespace-normal text-muted-foreground"
				>
					{#if estimateOption.id === 'session'}<span class="sr-only">
							{m.pet_time_session()}:
						</span>{/if}
					<span>{estimate}</span>
				</div>
			{/if}
		{/if}
	</Table.Cell>
{/snippet}

{#snippet singleSelect(
	id: string,
	options: Option[],
	value: string,
	onChange: (value: string) => void,
	placeholder?: string
)}
	<Select.Root
		type="single"
		allowDeselect={placeholder !== undefined}
		bind:open={() => openSingleSelect === id, (open) => (openSingleSelect = open ? id : undefined)}
		bind:value={
			() => value,
			(value) => {
				onChange(value);
				openSingleSelect = undefined;
			}
		}
	>
		<Select.Trigger
			{id}
			class="w-full max-md:data-[size=default]:h-auto max-md:data-[size=default]:min-h-11 @max-[359px]:text-left @max-[359px]:whitespace-normal @max-[359px]:data-[size=default]:h-auto"
		>
			<span class="truncate @max-[359px]:wrap-anywhere @max-[359px]:whitespace-normal">
				{options.find((o) => o.value === value)?.label ?? placeholder}
			</span>
		</Select.Trigger>
		<Select.Content>
			{#each options as option (option.value)}
				<Select.Item value={option.value} label={option.label}>
					{#if option.icon}<enhanced:img class="size-5" src={option.icon} alt="" />{/if}
					{option.label}
				</Select.Item>
			{/each}
		</Select.Content>
	</Select.Root>
{/snippet}

{#snippet multiSelect(
	id: string,
	options: Option[],
	value: string[],
	onChange: (value: string[]) => void
)}
	<Select.Root type="multiple" bind:value={() => value, onChange}>
		<Select.Trigger
			{id}
			class="w-full max-md:data-[size=default]:h-auto max-md:data-[size=default]:min-h-11"
		>
			<span class="truncate">
				{options
					.filter((o) => value.includes(o.value))
					.map((o) => o.label)
					.join(', ') || m.common_none()}
			</span>
		</Select.Trigger>
		<Select.Content>
			{#each options as option (option.value)}
				<Select.Item value={option.value} label={option.label}>
					{#if option.icon}<enhanced:img class="size-5" src={option.icon} alt="" />{/if}
					{option.label}
				</Select.Item>
			{/each}
		</Select.Content>
	</Select.Root>
{/snippet}

{#snippet sourceControl(source: SourceDef, id = source.id, min = 0)}
	{#if source.count}
		<Input
			{id}
			class="max-md:min-h-11 max-md:text-base"
			type="number"
			inputmode="numeric"
			{min}
			max={source.count.max}
			step={1}
			placeholder="0"
			title={label('data_label', source.count.label)}
			bind:value={
				() => (clearedSourceCounts[source.id] ? undefined : getCount(settings, source.id)),
				(v) => {
					setCount(settings, source, v);
					clearedSourceCounts[source.id] = v == null;
				}
			}
		/>
	{:else}
		<Checkbox
			{id}
			bind:checked={
				() => settings.sources[source.id] === true, (on) => setToggle(settings, source.id, on)
			}
		/>
	{/if}
{/snippet}

{#snippet sourceRow(row: SettingRow)}
	{@const fieldId = row.kind === 'options' ? `${row.id}-${row.source.options?.[0].id}` : row.id}
	<SettingField
		id={fieldId}
		label={row.kind === 'multiselect'
			? label('category', row.category)
			: settingSourceLabel(row.source.category, row.id, row.source.name)}
		icon={row.kind === 'multiselect'
			? categoryImage(row.category)
			: sourceImage(
					row.id,
					row.kind === 'select' &&
						['lucky-potion', 'mythic-potion', 'speed-potion', 'luck-rune', 'secret-rune'].includes(
							row.id
						)
						? selectValue(settings, row)
						: undefined
				)}
	>
		{#if row.kind === 'select'}
			{@const isRift = row.id === 'rift'}
			{@const noRiftValue = '__no-rift__'}
			{@const options = selectOptions(row).map((o) => ({
				value: o.value,
				label: o.label
					? settingOptionLabel(row.source.category, o.value, o.label)
					: m.common_none(),
				icon: o.level ? levelImage(row.id, o.level) : undefined
			}))}
			{@render singleSelect(
				row.id,
				isRift
					? [
							{
								value: noRiftValue,
								label: label('data_label', row.source.noneLabel!)
							},
							...options
						]
					: options,
				isRift ? selectValue(settings, row) || noRiftValue : selectValue(settings, row),
				(value) => {
					if (row.other) delete clearedSourceCounts[row.other.id];
					setSelectValue(settings, row, isRift && value === noRiftValue ? '' : value);
				},
				isRift
					? undefined
					: row.source.noneLabel
						? label('data_label', row.source.noneLabel)
						: m.common_none()
			)}
			{#if row.other && row.other.id in settings.sources}
				{@render sourceControl(row.other, `${row.id}-other`, 1)}
			{/if}
		{:else if row.kind === 'options'}
			{#each row.source.options ?? [] as option (option.id)}
				<label class="flex min-h-11 items-center gap-2 text-sm md:min-h-8">
					<Checkbox
						id="{row.id}-{option.id}"
						bind:checked={
							() => hasOption(settings, row.id, option.id),
							(on) => setOption(settings, row.source, option.id, on)
						}
					/>
					{settingOptionLabel(row.source.category, option.id, option.name)}
				</label>
			{/each}
		{:else if row.kind === 'multiselect'}
			{@render multiSelect(
				row.id,
				row.sources.map((s) => ({ value: s.id, label: s.name, icon: sourceImage(s.id) })),
				row.sources.filter((s) => settings.sources[s.id] === true).map((s) => s.id),
				(ids) => setToggles(settings, row.sources, ids)
			)}
		{:else}
			{@render sourceControl(row.source)}
		{/if}
	</SettingField>
{/snippet}

<h1 class="sr-only">{m.hatching_calculator_h1()}</h1>
<p class="sr-only">{m.hatching_calculator_seo_intro()}</p>

{#if storageWarning}
	<div class="px-3 pt-3 sm:px-4">
		<Alert.Root role="status"><Alert.Description>{storageWarning}</Alert.Description></Alert.Root>
	</div>
{/if}
{#if !cookieLoadStatus}
	<div class="flex justify-center p-16">
		<Spinner class="size-8 text-muted-foreground" aria-label={m.common_loading()} />
	</div>
{:else}
	<div class="grid grid-cols-1 gap-4 p-3 sm:p-4 xl:grid-cols-[26rem_minmax(0,1fr)]">
		<Card.Root class="min-w-0 self-start">
			<Tabs.Root bind:value={mode}>
				<Card.Header class="flex flex-wrap items-center justify-between gap-2">
					<Card.Title><h2>{m.settings_title()}</h2></Card.Title>
					<Card.Action>
						<Tabs.List class="group-data-horizontal/tabs:h-auto">
							<Tabs.Trigger class="flex-none" value="calculated">
								{m.settings_mode_calculated()}
							</Tabs.Trigger>
							<Tabs.Trigger class="flex-none" value="manual">
								{m.settings_mode_manual()}
							</Tabs.Trigger>
						</Tabs.List>
					</Card.Action>
				</Card.Header>

				<div class="flex flex-col gap-2 border-b border-border/60 px-6 py-3">
					<div class="flex flex-wrap items-center gap-2">
						{#if savedPresets.length > 0}
							<select
								aria-label="Select saved loadout"
								class="h-8 rounded-md border border-input bg-background px-2.5 text-xs font-medium text-foreground focus:ring-1 focus:ring-ring focus:outline-none"
								value={selectedPresetId}
								onchange={(e) => handleSelectPreset(e.currentTarget.value)}
							>
								{#each savedPresets as preset (preset.id)}
									<option value={preset.id}>{preset.name}</option>
								{/each}
							</select>
							<Button size="sm" variant="outline" onclick={loadSelectedPreset}>Load</Button>
						{/if}

						<Input
							type="text"
							placeholder="Loadout name (e.g. Alt Account)"
							class="h-8 w-40 text-xs"
							bind:value={presetNameInput}
						/>

						{#if selectedPresetId}
							<Button size="sm" variant="secondary" onclick={() => saveOrCreatePreset(false)}>
								Update
							</Button>
						{/if}

						<Button size="sm" variant="secondary" onclick={() => saveOrCreatePreset(true)}>
							Save New
						</Button>

						{#if selectedPresetId}
							<Button
								size="sm"
								variant="ghost"
								class="text-muted-foreground hover:text-destructive"
								onclick={deleteSelectedPreset}
							>
								Delete
							</Button>
						{/if}

						<Button
							size="sm"
							variant="ghost"
							class="ml-auto text-muted-foreground hover:text-destructive"
							onclick={resetAllSettings}
						>
							Reset All
						</Button>
					</div>

					{#if presetStatus}
						<span class="text-xs font-medium text-emerald-400">{presetStatus}</span>
					{/if}
				</div>

				<Card.Content>
					<SettingsSection title={m.settings_egg_selection()}>
						<SettingField id="egg" label={m.egg_label()} icon={eggImage(egg.id)}>
							<Popover.Root bind:open={eggOpen}>
								<Popover.Trigger bind:ref={eggTrigger}>
									{#snippet child({ props })}
										<Button
											{...props}
											id="egg"
											variant="outline"
											class="w-full justify-between font-normal max-md:min-h-11 @max-[359px]:h-auto @max-[359px]:text-left @max-[359px]:whitespace-normal"
											role="combobox"
											aria-expanded={eggOpen}
										>
											{egg.name}
											<ChevronDownIcon class="text-muted-foreground" />
										</Button>
									{/snippet}
								</Popover.Trigger>
								<Popover.Content
									class="w-(--bits-popover-anchor-width) max-w-[calc(100vw-2rem)] p-0"
								>
									<Command.Root label={m.egg_label()}>
										<Command.Input placeholder={m.egg_search_placeholder()} />
										<Command.List>
											<Command.Empty class="py-6 text-center text-sm">
												{m.egg_search_empty()}
											</Command.Empty>
											<Command.Group>
												{#each data.eggs.filter((e) => !e.disabled) as option (option.id)}
													{@const optionImage = eggImage(option.id)}
													<Command.Item
														value={option.name}
														data-checked={settings.egg === option.id}
														onSelect={() => {
															if (settings.egg !== option.id) settings.eggState = undefined;
															settings.egg = option.id;
															eggOpen = false;
															tick().then(() => eggTrigger?.focus());
														}}
													>
														{#if optionImage}
															<enhanced:img class="size-5" src={optionImage} alt="" />
														{/if}
														{option.name}
													</Command.Item>
												{/each}
											</Command.Group>
										</Command.List>
									</Command.Root>
								</Popover.Content>
							</Popover.Root>
						</SettingField>
						{#if egg.states?.length}
							<SettingField id="egg-state" label={m.egg_state()} icon={uiImage('events')}>
								{@render singleSelect(
									'egg-state',
									[
										{ value: '__normal_odds__', label: m.egg_state_default() },
										...egg.states.map((state) => ({ value: state.id, label: state.name }))
									],
									settings.eggState ?? '__normal_odds__',
									(state) => (settings.eggState = state === '__normal_odds__' ? undefined : state)
								)}
							</SettingField>
						{/if}
						{#if egg.infinity}
							<SettingField
								id="world"
								label={m.egg_world()}
								icon={worldImage(settings.infinityWorld)}
							>
								{@render singleSelect(
									'world',
									data.worlds.map((w) => ({ value: w.id, label: w.name, icon: worldImage(w.id) })),
									settings.infinityWorld,
									(id) => (settings.infinityWorld = id)
								)}
							</SettingField>
						{/if}

						{#each sectionRows(data, egg, eggCategories) as row (row.id)}
							{@render sourceRow(row)}
						{/each}

						<!-- Bounty Pets: self-contained; remove this block (and `bounties` in the settings) to drop it. -->
						{#if bounties.length}
							<SettingField id="bounty" label={m.egg_bounty_pets()} icon={uiImage('bounty-pets')}>
								{@render singleSelect(
									'bounty',
									bounties.map((p) => ({ value: p.id, label: p.name })),
									bountyFor(data, settings, egg, today) ?? '',
									(pet) => setBounty(data, settings, egg, today, pet || null),
									m.common_none()
								)}
							</SettingField>
						{/if}

						<SettingField
							id="eggs-per-hatch"
							label={m.egg_count_per_hatch()}
							icon={uiImage('eggs-per-hatch')}
						>
							<Input
								id="eggs-per-hatch"
								placeholder="1"
								class="max-md:min-h-11 max-md:text-base"
								type="number"
								inputmode="numeric"
								min={1}
								step={1}
								bind:value={
									() => (clearedEggsPerHatch ? undefined : settings.eggsPerHatch),
									(v) => {
										clearedEggsPerHatch = v == null;
										settings.eggsPerHatch = sanitizeEggsPerHatch(v);
									}
								}
							/>
						</SettingField>
					</SettingsSection>

					<Tabs.Content value="calculated">
						<Tabs.Root value={tabs[0].id}>
							<Tabs.List class="grid w-full grid-cols-3 group-data-horizontal/tabs:h-auto">
								{#each tabs as tab (tab.id)}
									<Tabs.Trigger class="flex-none" value={tab.id}>{tab.title()}</Tabs.Trigger>
								{/each}
								<Tabs.Trigger class="flex-none" value="enchants">
									{m.settings_enchants()}
								</Tabs.Trigger>
							</Tabs.List>
							{#each tabs as tab (tab.id)}
								<Tabs.Content value={tab.id}>
									{#each tab.sections as section (section.title)}
										{@const rows = sectionRows(data, egg, section.categories, section.multiselect)}
										{#if rows.length}
											<SettingsSection title={section.title()}>
												{#each rows as row (row.id)}
													{@render sourceRow(row)}
												{/each}
											</SettingsSection>
										{/if}
									{/each}
								</Tabs.Content>
							{/each}

							<Tabs.Content value="enchants">
								{#each enchants as group (group.id)}
									<SettingField
										id={group.plus ? `${group.id}-base` : group.id}
										label={group.base.name}
										icon={sourceImage(group.id)}
										showPlaceholder={false}
									>
										{#if group.plus}
											<label class="flex min-w-0 flex-1 flex-col gap-1 text-xs">
												{m.settings_source_base()}{@render sourceControl(
													group.base,
													`${group.id}-base`
												)}
											</label>
											<label class="flex min-w-0 flex-1 flex-col gap-1 text-xs">
												{m.settings_source_plus()}{@render sourceControl(group.plus)}
											</label>
										{:else}
											{@render sourceControl(group.base)}
										{/if}
									</SettingField>
								{/each}
							</Tabs.Content>
						</Tabs.Root>
					</Tabs.Content>

					<Tabs.Content value="manual">
						<SettingsSection title={m.settings_manual_stats()}>
							{#each manualFields as field (field.id)}
								<SettingField
									id={field.id}
									label={`${label('stat', field.id)} (${field.unit})`}
									icon={image(field.icon)}
								>
									<Input
										id={field.id}
										class="max-md:min-h-11 max-md:text-base"
										type="number"
										inputmode="numeric"
										min={1}
										step={1}
										placeholder="0"
										bind:value={
											() => manualValues[field.id],
											(v) => (manualValues[field.id] = sanitizeManualStat(v))
										}
									/>
								</SettingField>
							{/each}
						</SettingsSection>
					</Tabs.Content>
				</Card.Content>
			</Tabs.Root>
		</Card.Root>
		<Item.Group class="self-start">
			<StatsSummary {engine} {selection} {egg} {result} manualMode={mode === 'manual'} />
			<Card.Root role="listitem" class="w-full min-w-0" {@attach watchResults}>
				<Card.Header class="flex flex-wrap items-center justify-between gap-2">
					<Card.Title>
						<h2 id="pet-chances-heading" tabindex="-1">{m.pet_chances_title()}</h2>
					</Card.Title>
					<Card.Action class="flex w-full items-center gap-1 md:w-auto md:justify-end md:gap-2">
						<Toggle
							class="max-md:min-h-11 max-md:min-w-11"
							variant="outline"
							size="sm"
							bind:pressed={showXl}
						>
							{m.pet_variant_xl()}
						</Toggle>
						<Toggle
							class="max-md:min-h-11"
							variant="outline"
							size="sm"
							bind:pressed={showSuper}
							aria-label={m.pet_variant_super_legendary()}
						>
							<span class="min-[360px]:hidden">{m.variant_super()}</span>
							<span class="hidden min-[360px]:inline">{m.pet_variant_super_legendary()}</span>
						</Toggle>
						<Popover.Root>
							<Popover.Trigger>
								{#snippet child({ props })}
									<Button
										{...props}
										variant="ghost"
										size="icon-sm"
										class="relative max-md:size-11"
										aria-label={activePetFilterCount
											? `${m.pet_table_filters()} (${activePetFilterCount})`
											: m.pet_table_filters()}
										title={m.pet_table_filters()}
									>
										<FilterIcon />
										{#if activePetFilterCount}
											<Badge
												class="absolute -top-1 -right-1 size-4 p-0 text-[10px]"
												aria-hidden="true"
											>
												{activePetFilterCount}
											</Badge>
										{/if}
									</Button>
								{/snippet}
							</Popover.Trigger>
							<Popover.Content
								align="end"
								role="dialog"
								aria-label={m.pet_table_filters()}
								class="flex max-h-[min(24rem,var(--bits-popover-content-available-height))] w-72 max-w-[calc(100vw-2rem)] flex-col gap-2 overflow-y-auto"
							>
								<ToggleGroup.Root
									type="multiple"
									orientation="vertical"
									variant="outline"
									size="sm"
									spacing={1}
									class="w-full gap-1"
									aria-label={m.pet_table_filters()}
									bind:value={
										() =>
											[
												settings.hideNonSpecialPets && 'non-special',
												settings.hideLegendaryPets && 'legendary'
											].filter((value): value is string => typeof value === 'string'),
										(value) => {
											settings.hideNonSpecialPets = value.includes('non-special');
											settings.hideLegendaryPets = value.includes('legendary');
										}
									}
								>
									<ToggleGroup.Item
										value="non-special"
										class="h-auto min-h-11 whitespace-normal md:min-h-8"
									>
										{m.pet_filter_non_special()}
									</ToggleGroup.Item>
									<ToggleGroup.Item
										value="legendary"
										class="h-auto min-h-11 whitespace-normal md:min-h-8"
									>
										{m.pet_filter_legendary()}
									</ToggleGroup.Item>
								</ToggleGroup.Root>
							</Popover.Content>
						</Popover.Root>
						<PetTableSettings bind:settings bind:sessionMinutes />
					</Card.Action>
				</Card.Header>
				<Card.Content>
					{#if !petTableRows.length}
						<Empty.Root role="status">
							<Empty.Description>
								{sortedPets.length ? m.pet_filtered_out() : m.pet_no_results()}
							</Empty.Description>
						</Empty.Root>
					{:else}
						<div class="rarity-animation-clock">
							<Table.Root
								role="table"
								class="max-md:block md:table-fixed [&_td]:px-1 [&_th]:px-1"
								aria-labelledby="pet-chances-heading"
							>
								<Table.Header role="rowgroup" class="max-md:sr-only">
									<Table.Row role="row">
										<Table.Head scope="col" class="w-1/4 whitespace-normal">
											{m.pet_name()}
										</Table.Head>
										<Table.Head scope="col" class="text-center wrap-anywhere whitespace-normal">
											{m.pet_variant_normal()}
										</Table.Head>
										<Table.Head scope="col" class="text-center wrap-anywhere whitespace-normal">
											{m.variant_shiny()}
										</Table.Head>
										<Table.Head scope="col" class="text-center wrap-anywhere whitespace-normal">
											{m.variant_mythic()}
										</Table.Head>
										<Table.Head scope="col" class="text-center wrap-anywhere whitespace-normal">
											{m.variant_shiny_mythic()}
										</Table.Head>
									</Table.Row>
								</Table.Header>
								<Table.Body role="rowgroup" class="max-md:block max-md:[&_tr:last-child]:border">
									{#each petTableRows as row (`${row.type}-${row.type === 'pet' ? row.pet.id : row.aggregate.id}`)}
										{@const rarity = row.type === 'pet' ? petRarity(row.pet) : row.aggregate.id}
										{#if row.type === 'pet'}
											{@const pet = row.pet}
											{@const isSuper = row.isSuper}
											{@const suffix = `${showXl ? '-xl' : ''}${isSuper ? '-super' : ''}`}
											<Table.Row
												role="row"
												class="max-md:mb-2 max-md:grid max-md:grid-cols-2 max-md:rounded-lg max-md:border"
											>
												<Table.Cell
													role="cell"
													class="wrap-anywhere whitespace-normal max-md:col-span-2"
												>
													<div class="flex items-center gap-2">
														<PetImage petId={pet.id} xl={showXl} super={isSuper} />
														<div class="flex min-w-0 flex-col items-start gap-1">
															<span>{pet.name}</span>
															<Badge variant="outline" class={rarityBadgeClasses(rarity)}>
																{#if isSuper}<span>{m.variant_super()}</span>{/if}
																<span>
																	{label(
																		'rarity',
																		rarity,
																		rarity[0].toUpperCase() + rarity.slice(1)
																	)}
																</span>
																{#if showXl}<strong>{m.variant_xl()}</strong>{/if}
															</Badge>
														</div>
													</div>
												</Table.Cell>
												{@render chanceCell(
													suffix ? pet.combos[suffix.slice(1)] : pet.chance,
													m.pet_variant_normal()
												)}
												{@render chanceCell(pet.combos[`shiny${suffix}`], m.variant_shiny())}
												{@render chanceCell(pet.combos[`mythic${suffix}`], m.variant_mythic())}
												{@render chanceCell(
													pet.combos[`shiny-mythic${suffix}`],
													m.variant_shiny_mythic()
												)}
											</Table.Row>
										{:else}
											{@const aggregate = row.aggregate}
											<Table.Row
												role="row"
												class="max-md:mb-2 max-md:grid max-md:grid-cols-2 max-md:rounded-lg max-md:border"
											>
												<Table.Cell
													role="cell"
													class="wrap-anywhere whitespace-normal max-md:col-span-2"
												>
													<div class="flex items-center gap-2">
														<span
															aria-hidden="true"
															class={[
																`pet-rarity-badge--${rarity} grid size-10 shrink-0 place-items-center text-4xl leading-none`,
																{ 'text-[#f700ff]': rarity === 'secret' }
															]}
														>
															◯
														</span>
														<div class="flex min-w-0 flex-col items-start gap-1">
															<span>
																{showSuper && aggregate.id === 'legendary'
																	? m.pet_aggregate_super_legendary()
																	: petAggregateLabel(aggregate.id)()}
															</span>
															<Badge variant="outline" class={rarityBadgeClasses(rarity)}>
																{#if showSuper && aggregate.id === 'legendary'}<span>
																		{m.variant_super()}
																	</span>{/if}
																{label('rarity', rarity, rarity[0].toUpperCase() + rarity.slice(1))}
															</Badge>
														</div>
													</div>
												</Table.Cell>
												{@render chanceCell(aggregate.chance, m.pet_variant_normal())}
												{@render chanceCell(aggregate.shiny, m.variant_shiny())}
												{@render chanceCell(aggregate.mythic, m.variant_mythic())}
												{@render chanceCell(aggregate.shinyMythic, m.variant_shiny_mythic())}
											</Table.Row>
										{/if}
									{/each}
								</Table.Body>
							</Table.Root>
						</div>
					{/if}
				</Card.Content>
			</Card.Root>
		</Item.Group>
	</div>
	{#if !resultsInView}
		<Button
			size="icon-lg"
			class="fixed right-4 bottom-4 size-12 rounded-full shadow-lg"
			aria-label={m.pet_results_jump()}
			title={m.pet_results_jump()}
			onclick={scrollToResults}
		>
			<ArrowDownIcon />
		</Button>
	{/if}
{/if}

<style>
	@property --rarity-gradient-position {
		syntax: '<percentage>';
		inherits: true;
		initial-value: 0%;
	}

	@property --rarity-hue-angle {
		syntax: '<angle>';
		inherits: true;
		initial-value: 0deg;
	}

	.rarity-animation-clock {
		--rarity-gradient-position: 0%;
		--rarity-hue-angle: 0deg;
		animation:
			rarity-gradient-clock 8s linear infinite,
			rarity-hue-clock 6s linear infinite;
	}

	.rarity-animation-clock :global(.pet-rarity-badge--legendary) {
		color: hsl(var(--rarity-hue-angle) 100% 60%);
	}

	.rarity-animation-clock :global(.pet-rarity-badge--infinity),
	.rarity-animation-clock :global(.pet-rarity-badge--celestial),
	.rarity-animation-clock :global(.pet-rarity-badge--void) {
		background-position: var(--rarity-gradient-position) 0;
		background-size: 400% 100%;
		background-clip: text;
		border-color: #6666ff;
		color: transparent;
		-webkit-background-clip: text;
		-webkit-text-fill-color: transparent;
	}

	.rarity-animation-clock :global(.pet-rarity-badge--infinity) {
		background-image: linear-gradient(90deg, #ff0000, #6401ff, #ff0000);
	}

	.rarity-animation-clock :global(.pet-rarity-badge--celestial) {
		background-image: linear-gradient(90deg, #9ddffd, #ff9bf7, #9ddffd);
	}

	.rarity-animation-clock :global(.pet-rarity-badge--void) {
		background-image: linear-gradient(90deg, #2b00f7, #e400ff, #2b00f7);
	}

	@keyframes rarity-gradient-clock {
		to {
			--rarity-gradient-position: -400%;
		}
	}

	@keyframes rarity-hue-clock {
		to {
			--rarity-hue-angle: 360deg;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.rarity-animation-clock {
			animation: none;
		}
	}
</style>
