<script lang="ts">
	import { onMount, tick } from 'svelte';
	import PlusIcon from '@lucide/svelte/icons/plus';
	import RotateCcwIcon from '@lucide/svelte/icons/rotate-ccw';
	import XIcon from '@lucide/svelte/icons/x';
	import CircleAlertIcon from '@lucide/svelte/icons/circle-alert';
	import { m } from '#lib/paraglide/messages.js';
	import { getLocale } from '#lib/paraglide/runtime.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import * as Field from '#lib/components/ui/field/index.js';
	import * as Item from '#lib/components/ui/item/index.js';
	import * as Avatar from '#lib/components/ui/avatar/index.js';
	import * as Alert from '#lib/components/ui/alert/index.js';
	import * as Empty from '#lib/components/ui/empty/index.js';
	import * as ToggleGroup from '#lib/components/ui/toggle-group/index.js';
	import { Badge } from '#lib/components/ui/badge/index.js';
	import { Button } from '#lib/components/ui/button/index.js';
	import { Input } from '#lib/components/ui/input/index.js';
	import { Spinner } from '#lib/components/ui/spinner/index.js';
	import { label } from '#lib/i18n/labels.js';
	import PetImage from '#lib/components/PetImage.svelte';
	import { petImageVariant } from '#lib/images/pet-images.js';
	import { uiImage } from '#lib/images/assets.js';
	import type { Picture } from '@sveltejs/enhanced-img';
	import {
		DEFAULT_BGSI_API_BASE,
		BgsiApiError,
		fetchPlayer,
		type BgsiProfile
	} from '#lib/team/bgsi-api.js';
	import {
		DEFAULT_SUPER_EQUIPS,
		TEAM_STATS,
		activeConstraints,
		baseStats,
		enchantColor,
		enchantLabel,
		optimizeTeam,
		parseInventory,
		emptyTeamConstraints,
		removeTeamConstraintKey,
		sanitizeTeamConstraints,
		type ParsedInventory,
		type TeamPet,
		type TeamConstraints,
		type TeamStat
	} from '#lib/team/team.js';

	const STORAGE_KEY = 'team-calculator';
	const FALLBACK_EQUIPS = 15;
	const MAX_EQUIPS = 19;
	const MAX_SUPER_EQUIPS = DEFAULT_SUPER_EQUIPS + 1; // Milestone unlock.
	const SHOW_TEAM_TOTALS = false;
	const apiBase = import.meta.env.VITE_BGSI_API_BASE || DEFAULT_BGSI_API_BASE;

	interface Account {
		profile: BgsiProfile;
		observedAt?: number;
		inventory: ParsedInventory | null;
	}

	const statLabels: Record<TeamStat, () => string> = {
		Bubbles: m.team_stat_bubbles,
		Gems: m.team_stat_gems,
		Coins: m.team_stat_coins,
		Tickets: m.team_stat_tickets,
		Pearls: m.team_stat_pearls,
		Candycanes: m.team_stat_candycanes,
		IceCrystal: m.team_stat_iceshards,
		HolidayBells: m.team_stat_holidaybells
	};
	const statDisplayOrder = Object.keys(statLabels) as TeamStat[];

	const statIcons: Record<TeamStat, Picture> = {
		Coins: uiImage('coins'),
		Gems: uiImage('gems'),
		Tickets: uiImage('tickets'),
		Pearls: uiImage('pearls'),
		Candycanes: uiImage('candycanes'),
		IceCrystal: uiImage('iceshards'),
		Bubbles: uiImage('bubbles'),
		HolidayBells: uiImage('holidaybells')
	};

	let queries = $state<string[]>(['']);
	let stat = $state<TeamStat>(TEAM_STATS[0]);
	let constraints = $state(emptyTeamConstraints());
	let equipsOverride = $state<number | null>(null);
	let superEquips = $state(DEFAULT_SUPER_EQUIPS);
	let clearedEquips = $state(false);
	let clearedSuperEquips = $state(false);
	let accounts = $state.raw<Account[]>([]);
	let errors = $state.raw<string[]>([]);
	let loading = $state(false);
	let ready = $state(false);
	let storageWarning = $state(false);

	const pool = $derived(accounts.flatMap((a) => a.inventory?.pets ?? []));
	const active = $derived(activeConstraints(pool, constraints, MAX_EQUIPS, superEquips));
	const maxLockedCount = $derived(Math.max(0, ...TEAM_STATS.map((s) => active[s].locked.length)));
	const defaultEquips = $derived(
		Math.min(MAX_EQUIPS, Math.max(0, ...accounts.map((a) => a.inventory?.largestTeam ?? 0))) ||
			FALLBACK_EQUIPS
	);
	const equips = $derived(Math.max(equipsOverride ?? defaultEquips, maxLockedCount));
	const lockedKeys = $derived(new Set(active[stat].locked));
	const ignoredCount = $derived(constraints[stat].ignored.length);
	const excludedKeys = $derived([
		...active[stat].ignored,
		...TEAM_STATS.filter((s) => s !== stat).flatMap((s) => active[s].locked)
	]);
	const result = $derived(
		pool.length
			? optimizeTeam(
					pool,
					stat,
					equips,
					{ locked: active[stat].locked, ignored: excludedKeys } satisfies TeamConstraints,
					superEquips
				)
			: null
	);
	const blockedByExclusions = $derived(
		result?.pets.length === 0 &&
			excludedKeys.length > 0 &&
			optimizeTeam(pool, stat, equips, undefined, superEquips).pets.length > 0
	);
	const accountNames = $derived(
		new Map(accounts.map((a) => [String(a.profile.user_id), a.profile.username]))
	);

	const locale = getLocale();
	const numberFormat = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
	const compactFormat = new Intl.NumberFormat(locale, {
		notation: 'compact',
		maximumFractionDigits: 2
	});

	function formatTotal(value: number): string {
		const text = value >= 1e6 ? compactFormat.format(value) : numberFormat.format(value);
		return stat === 'Bubbles' ? text : m.format_multiplier_prefix({ value: text });
	}

	function formatAmount(value: number): string {
		const text = value >= 1e6 ? compactFormat.format(value) : numberFormat.format(value);
		return stat === 'Bubbles'
			? m.format_bonus({ value: text })
			: m.format_multiplier_prefix({ value: text });
	}

	function variants(pet: TeamPet): string[] {
		return [
			pet.shiny && 'shiny',
			pet.mythic && 'mythic',
			pet.xl && 'xl',
			pet.super && 'super'
		].filter((v): v is string => !!v);
	}

	function initials(name: string): string {
		return name
			.split(/\s+/)
			.map((w) => w[0] ?? '')
			.join('')
			.slice(0, 2)
			.toUpperCase();
	}

	function errorMessage(error: unknown, query: string): string {
		const code = error instanceof BgsiApiError ? error.code : 'network';
		if (code === 'not-found') return m.team_error_not_found({ query });
		if (code === 'http') return m.team_error_http({ query });
		return m.team_error_network({ query });
	}

	function toggleLock(pet: TeamPet) {
		if (lockedKeys.has(pet.key)) {
			removeTeamConstraintKey(constraints, pet.key);
			return;
		}
		removeTeamConstraintKey(constraints, pet.key);
		const updated = constraints[stat];
		updated.ignored = updated.ignored.filter((key) => key !== pet.key);
		updated.locked = [...updated.locked, pet.key];
	}

	async function ignorePet(pet: TeamPet, index: number) {
		const current = constraints[stat];
		current.locked = current.locked.filter((key) => key !== pet.key);
		if (!current.ignored.includes(pet.key)) current.ignored = [...current.ignored, pet.key];
		await tick();
		const count = result?.pets.length ?? 0;
		const target = count ? `team-ignore-${Math.min(index, count - 1)}` : 'team-reset-ignored';
		document.getElementById(target)?.focus();
	}

	function lockDisabled(pet: TeamPet): boolean {
		if (lockedKeys.has(pet.key)) return false;
		if (active[stat].locked.length >= equips) return true;
		return (
			pet.super &&
			(result?.pets.filter((candidate) => lockedKeys.has(candidate.key) && candidate.super)
				.length ?? 0) >= superEquips
		);
	}

	async function load() {
		const list = [...new Set(queries.map((q) => q.trim()).filter(Boolean))];
		if (!list.length) return;
		loading = true;
		const settled = await Promise.allSettled(list.map((q) => fetchPlayer(q, { base: apiBase })));
		const loaded: Account[] = [];
		const failed: string[] = [];
		settled.forEach((s, i) => {
			if (s.status === 'rejected') {
				failed.push(errorMessage(s.reason, list[i]));
				return;
			}
			const { profile, inventory } = s.value;
			if (loaded.some((a) => a.profile.user_id === profile.user_id)) return;
			const observed = Number(inventory?.observed_at);
			loaded.push({
				profile,
				observedAt: Number.isFinite(observed) && observed > 0 ? observed : undefined,
				inventory: inventory?.data ? parseInventory(String(profile.user_id), inventory.data) : null
			});
		});
		accounts = loaded;
		errors = failed;
		loading = false;
	}

	function setEquips(value: unknown) {
		clearedEquips = value == null;
		const n = Math.round(Number(value));
		equipsOverride =
			Number.isFinite(n) && n > 0 ? Math.max(maxLockedCount, Math.min(n, MAX_EQUIPS)) : null;
	}

	function setSuperEquips(value: unknown) {
		clearedSuperEquips = value == null;
		superEquips =
			typeof value === 'number' && Number.isFinite(value)
				? Math.max(0, Math.min(MAX_SUPER_EQUIPS, Math.round(value)))
				: DEFAULT_SUPER_EQUIPS;
	}

	function isRecord(value: unknown): value is Record<string, unknown> {
		return typeof value === 'object' && value !== null && !Array.isArray(value);
	}

	function isStringArray(value: unknown): value is string[] {
		return Array.isArray(value) && value.every((item) => typeof item === 'string');
	}

	function validConstraints(value: unknown): boolean {
		return (
			isRecord(value) &&
			Object.entries(value).every(
				([key, entry]) =>
					(TEAM_STATS.some((s) => s === key) || key === 'Iceshards') &&
					isRecord(entry) &&
					isStringArray(entry.locked) &&
					isStringArray(entry.ignored)
			)
		);
	}

	function restoreSettings(raw: string): boolean {
		const saved: unknown = JSON.parse(raw);
		if (!isRecord(saved) || !isStringArray(saved.queries) || !saved.queries.length) return false;
		const savedStat = TEAM_STATS.find(
			(s) => s === (saved.stat === 'Iceshards' ? 'IceCrystal' : saved.stat)
		);
		if (saved.stat !== undefined && !savedStat) return false;
		const savedConstraints = saved.constraints;
		if (savedConstraints !== undefined && !validConstraints(savedConstraints)) return false;
		if (
			saved.equips != null &&
			(typeof saved.equips !== 'number' ||
				!Number.isInteger(saved.equips) ||
				saved.equips < 1 ||
				saved.equips > MAX_EQUIPS)
		)
			return false;
		if (
			saved.superEquips !== undefined &&
			(typeof saved.superEquips !== 'number' ||
				!Number.isInteger(saved.superEquips) ||
				saved.superEquips < 0 ||
				saved.superEquips > MAX_SUPER_EQUIPS)
		)
			return false;

		queries = saved.queries;
		if (savedStat) stat = savedStat;
		equipsOverride = saved.equips ?? null;
		superEquips = saved.superEquips ?? DEFAULT_SUPER_EQUIPS;
		clearedEquips = saved.clearedEquips === true && equipsOverride === null;
		clearedSuperEquips = saved.clearedSuperEquips === true && superEquips === DEFAULT_SUPER_EQUIPS;
		constraints = sanitizeTeamConstraints(savedConstraints);
		return true;
	}

	onMount(() => {
		try {
			const raw = localStorage.getItem(STORAGE_KEY);
			if (raw !== null) storageWarning = !restoreSettings(raw);
		} catch {
			storageWarning = true;
		}
		ready = true;
		if (queries.some((q) => q.trim())) load();
	});

	function persistSettings() {
		if (!ready || storageWarning) return;
		try {
			localStorage.setItem(
				STORAGE_KEY,
				JSON.stringify({
					queries,
					stat,
					equips: equipsOverride,
					superEquips,
					constraints,
					clearedEquips,
					clearedSuperEquips
				})
			);
		} catch {
			storageWarning = true;
		}
	}

	$effect(persistSettings);
</script>

<h1 class="sr-only">{m.team_calculator_h1()}</h1>
<p class="sr-only">{m.team_calculator_seo_intro()}</p>

{#if !ready}
	<div class="flex justify-center p-16">
		<Spinner class="size-8 text-muted-foreground" aria-label={m.common_loading()} />
	</div>
{:else}
	<div
		class="mx-auto grid w-full grid-cols-1 gap-4 p-4 max-sm:gap-3 max-sm:p-3 lg:grid-cols-[24rem_minmax(0,1fr)]"
	>
		<div class="flex flex-col gap-4 self-start">
			<Card.Root>
				<Card.Header>
					<Card.Title><h2>{m.team_accounts()}</h2></Card.Title>
					<Card.Description>{m.team_accounts_description()}</Card.Description>
				</Card.Header>
				<Card.Content>
					<form
						onsubmit={(e) => {
							e.preventDefault();
							load();
						}}
					>
						<Field.FieldGroup>
							<Field.Field>
								{#each queries, i (i)}
									<div class="flex gap-2 max-sm:min-w-0">
										<Input
											id="account-{i}"
											class="max-sm:min-h-11 max-sm:min-w-0 max-sm:text-base"
											autocomplete="off"
											data-1p-ignore
											data-lpignore="true"
											data-bwignore
											data-form-type="other"
											placeholder={m.team_account_placeholder()}
											bind:value={queries[i]}
										/>
										<Button
											variant="ghost"
											size="icon"
											class="max-sm:size-11"
											aria-label={m.team_remove_account()}
											disabled={queries.length === 1}
											onclick={() => queries.splice(i, 1)}
										>
											<XIcon />
										</Button>
									</div>
								{/each}
							</Field.Field>
							<div
								class="flex gap-2 max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] max-[25rem]:grid-cols-1"
							>
								<Button
									class="max-sm:h-auto max-sm:min-h-11 max-sm:min-w-0 max-sm:py-2 max-sm:whitespace-normal"
									variant="outline"
									onclick={() => queries.push('')}
								>
									<PlusIcon data-icon="inline-start" />
									{m.team_add_account()}
								</Button>
								<Button
									type="submit"
									class="flex-1 max-sm:h-auto max-sm:min-h-11 max-sm:min-w-0 max-sm:py-2 max-sm:whitespace-normal"
									disabled={loading}
								>
									{#if loading}<Spinner data-icon="inline-start" />{/if}
									{m.team_load()}
								</Button>
							</div>
						</Field.FieldGroup>
					</form>
				</Card.Content>
			</Card.Root>

			{#if storageWarning}
				<Alert.Root role="status">
					<CircleAlertIcon />
					<Alert.Description>{m.team_storage_warning()}</Alert.Description>
				</Alert.Root>
			{/if}

			{#each errors as error (error)}
				<Alert.Alert variant="destructive">
					<CircleAlertIcon />
					<Alert.AlertTitle>{m.team_error_title()}</Alert.AlertTitle>
					<Alert.AlertDescription>{error}</Alert.AlertDescription>
				</Alert.Alert>
			{/each}

			{#each accounts as account (account.profile.user_id)}
				<Card.Root size="sm">
					<Card.Header>
						<div class="flex items-center gap-3">
							<Avatar.Avatar>
								{#if account.profile.avatar_url}
									<Avatar.AvatarImage
										src={account.profile.avatar_url}
										alt={account.profile.username}
									/>
								{/if}
								<Avatar.AvatarFallback>{initials(account.profile.username)}</Avatar.AvatarFallback>
							</Avatar.Avatar>
							<div class="flex min-w-0 flex-col">
								<Card.Title>
									<h3 class="truncate">
										{account.profile.display_name || account.profile.username}
									</h3>
								</Card.Title>
								<Card.Description class="truncate">@{account.profile.username}</Card.Description>
							</div>
						</div>
					</Card.Header>
					<Card.Content class="flex flex-col gap-2 text-sm text-muted-foreground">
						{#if !account.inventory}
							<p>{m.team_no_inventory({ name: account.profile.username })}</p>
						{:else}
							{#if account.observedAt}
								<p>
									{m.team_updated({
										date: new Date(account.observedAt * 1000).toLocaleString(locale)
									})}
								</p>
							{/if}
							{#if account.inventory.unknownNames.length}
								<p>{m.team_unknown_pets({ count: account.inventory.unknownNames.length })}</p>
							{/if}
						{/if}
					</Card.Content>
				</Card.Root>
			{/each}
		</div>

		<Card.Root class="min-w-0 self-start">
			<Card.Header class="flex flex-wrap items-center justify-between gap-3">
				<Card.Title><h2>{m.team_best_team()}</h2></Card.Title>
				{#if result}
					<Card.Description class="flex flex-wrap items-center gap-x-4 gap-y-2 sm:ml-auto">
						{#if SHOW_TEAM_TOTALS}
							<span class="flex items-center gap-1">
								{stat === 'Bubbles' ? m.team_pet_bubbles() : m.team_total()}:
								<enhanced:img class="size-5" src={statIcons[stat]} alt="" />
								<strong class="text-foreground">{formatTotal(result.total)}</strong>
							</span>
							{#if stat === 'Bubbles' && result.bubblesPerSecond !== null}
								<span class="flex items-center gap-1">
									{m.team_bubbles_per_second()}:
									<strong class="text-foreground">{formatTotal(result.bubblesPerSecond)}</strong>
								</span>
							{/if}
							{#if stat === 'Bubbles' && result.context.bubbleSpeed > 0}
								<Badge variant="secondary">
									{m.team_bubble_speed()} +{numberFormat.format(result.context.bubbleSpeed * 100)}%
								</Badge>
							{/if}
						{/if}
					</Card.Description>
				{/if}
			</Card.Header>
			<Card.Content class="flex flex-col gap-4">
				<div class="flex flex-wrap items-start gap-4 max-sm:grid max-sm:grid-cols-1 sm:flex-nowrap">
					<Field.Field class="w-auto min-w-0 gap-1">
						<Field.FieldLabel id="stat-label">{m.team_optimize_for()}</Field.FieldLabel>
						<ToggleGroup.ToggleGroup
							type="single"
							variant="outline"
							spacing={1}
							class="w-auto flex-wrap"
							aria-labelledby="stat-label"
							bind:value={() => stat, (v) => v && (stat = v as TeamStat)}
						>
							{#each statDisplayOrder as s (s)}
								<ToggleGroup.ToggleGroupItem value={s} class="max-sm:min-h-11">
									<enhanced:img class="size-5" src={statIcons[s]} alt="" />
									{statLabels[s]()}
								</ToggleGroup.ToggleGroupItem>
							{/each}
						</ToggleGroup.ToggleGroup>
					</Field.Field>
					<Field.FieldGroup
						class="grid w-48 max-w-full min-w-0 grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-2 sm:flex-none"
					>
						<Field.Field class="min-w-0 gap-1">
							<Field.FieldLabel for="equips">
								{m.team_total_equips()}
							</Field.FieldLabel>
							<Input
								id="equips"
								placeholder="15"
								class="max-sm:min-h-11 max-sm:min-w-0 max-sm:text-base"
								type="number"
								inputmode="numeric"
								min={1}
								max={MAX_EQUIPS}
								step={1}
								aria-label="{m.team_total_equips()} {m.team_pet_equips()}"
								bind:value={() => (clearedEquips ? undefined : equips), setEquips}
							/>
						</Field.Field>
						<Field.Field class="min-w-0 gap-1">
							<Field.FieldLabel for="super-equips">{m.variant_super()}</Field.FieldLabel>
							<Input
								id="super-equips"
								placeholder="3"
								class="max-sm:min-h-11 max-sm:min-w-0 max-sm:text-base"
								type="number"
								inputmode="numeric"
								min={0}
								max={MAX_SUPER_EQUIPS}
								step={1}
								aria-label={m.team_super_pet_equips()}
								bind:value={() => (clearedSuperEquips ? undefined : superEquips), setSuperEquips}
							/>
						</Field.Field>
						<Button
							id="team-reset-ignored"
							variant="outline"
							size="icon"
							class="max-sm:size-11"
							aria-label="{m.team_reset_ignored()} ({ignoredCount})"
							title="{m.team_reset_ignored()} ({ignoredCount})"
							disabled={!ignoredCount}
							onclick={() => (constraints[stat].ignored = [])}
						>
							<RotateCcwIcon />
						</Button>
					</Field.FieldGroup>
				</div>

				{#if !result && loading}
					<div class="flex justify-center p-16">
						<Spinner class="size-8 text-muted-foreground" aria-label={m.common_loading()} />
					</div>
				{:else if !result && !accounts.some((a) => a.inventory !== null)}
					<Empty.Empty class="border">
						<Empty.EmptyHeader>
							<Empty.EmptyTitle>{m.team_empty_title()}</Empty.EmptyTitle>
							<Empty.EmptyDescription>{m.team_empty_description()}</Empty.EmptyDescription>
						</Empty.EmptyHeader>
					</Empty.Empty>
				{:else if !result || !result.pets.length}
					<Empty.Empty class="border">
						<Empty.EmptyHeader>
							<Empty.EmptyTitle>
								{#if !result}
									{m.team_no_inventory_pets()}
								{:else if blockedByExclusions}
									{m.team_no_available_pets()}
								{:else}
									{m.team_no_pets()}
								{/if}
							</Empty.EmptyTitle>
						</Empty.EmptyHeader>
					</Empty.Empty>
				{:else}
					<Item.ItemGroup aria-label={m.team_best_team()} class="grid gap-2 xl:grid-cols-2">
						{#each result.pets as pet, i (pet.key)}
							{@const tags = variants(pet)}
							{@const gives = baseStats(pet.petId)[stat] !== undefined}
							<Item.Item
								role="listitem"
								variant="outline"
								class="min-w-0 max-sm:grid max-sm:grid-cols-[auto_minmax(0,1fr)]"
							>
								<Item.ItemMedia>
									<PetImage
										petId={pet.petId}
										variant={petImageVariant(tags)}
										super={pet.super}
										xl={pet.xl}
										fallback={initials(pet.name)}
									/>
								</Item.ItemMedia>
								<Item.ItemContent class="min-w-0">
									<Item.ItemTitle class="line-clamp-none block w-auto min-w-0 wrap-break-word">
										{#if tags.length}
											{#each tags as tag, index (tag)}
												{#if index > 0}&nbsp;{/if}{label('variant', tag)}
											{/each}
										{/if}
										{pet.name}
									</Item.ItemTitle>
									{#if accounts.length > 1}
										<Item.ItemDescription>@{accountNames.get(pet.account)}</Item.ItemDescription>
									{/if}
									{#if pet.enchants.length}
										<div class="flex flex-wrap gap-1" data-badge-group="enchants">
											{#each pet.enchants as enchant, j (j)}
												<Badge
													variant="outline"
													style={`color: ${enchantColor(enchant.id) ?? 'inherit'}`}
												>
													{enchantLabel(enchant)}
												</Badge>
											{/each}
										</div>
									{/if}
								</Item.ItemContent>
								<Item.ItemActions
									class="flex-col items-end gap-1 max-sm:col-span-full max-sm:flex-row max-sm:flex-wrap max-sm:items-center max-sm:justify-between"
								>
									{#if gives}
										<span
											class="flex items-center gap-1 font-semibold whitespace-nowrap tabular-nums"
										>
											<enhanced:img class="size-5" src={statIcons[stat]} alt={statLabels[stat]()} />
											{formatAmount(result.values[i])}
										</span>
									{:else}
										<span class="text-xs text-muted-foreground">{m.team_boosts_team()}</span>
									{/if}
									<div class="flex gap-1">
										<Button
											variant="ghost"
											size="icon-xs"
											class="max-sm:size-11"
											aria-label={lockedKeys.has(pet.key)
												? m.team_unlock_pet({ name: pet.name, stat: statLabels[stat]() })
												: m.team_lock_pet({ name: pet.name, stat: statLabels[stat]() })}
											aria-pressed={lockedKeys.has(pet.key)}
											disabled={lockDisabled(pet)}
											onclick={() => toggleLock(pet)}
										>
											<enhanced:img
												class="size-4"
												src={uiImage(lockedKeys.has(pet.key) ? 'locked' : 'unlocked')}
												alt=""
											/>
										</Button>
										<Button
											id="team-ignore-{i}"
											variant="ghost"
											size="icon-xs"
											class="max-sm:size-11"
											aria-label={m.team_ignore_pet({ name: pet.name, stat: statLabels[stat]() })}
											onclick={() => ignorePet(pet, i)}
										>
											<XIcon />
										</Button>
									</div>
								</Item.ItemActions>
							</Item.Item>
						{/each}
					</Item.ItemGroup>
				{/if}
			</Card.Content>
		</Card.Root>
	</div>
{/if}
