<script lang="ts">
	import type { Snippet } from 'svelte';
	import { m } from '#lib/paraglide/messages.js';
	import * as Card from '#lib/components/ui/card/index.js';
	import * as Tabs from '#lib/components/ui/tabs/index.js';
	import * as Marker from '#lib/components/ui/marker/index.js';
	import * as Collapsible from '#lib/components/ui/collapsible/index.js';
	import { Button } from '#lib/components/ui/button/index.js';

	let mode = $state<'calculated' | 'manual'>('calculated');
	let collapsedSections = $state<Record<string, boolean>>({
		eggSelection: true,
		manualStats: true,
		events: true,
		potions: true,
		runes: true,
		environment: true,
		milestones: true,
		mastery: true,
		leveledBuffs: true,
		fragments: true,
		paid: true
	});
</script>

{#snippet section(key: string, label: string, content?: Snippet)}
	<Collapsible.Root bind:open={collapsedSections[key]}>
		<Collapsible.Trigger>
			{#snippet child({ props })}
				<Button
					{...props}
					class="w-full aria-expanded:bg-transparent aria-expanded:text-inherit"
					variant="ghost"
				>
					<Marker.Root variant="separator">
						<Marker.Content class="inline-flex items-center gap-3">
							<span>{label}</span>
							<span>{collapsedSections[key] ? '−' : '+'}</span>
						</Marker.Content>
					</Marker.Root>
				</Button>
			{/snippet}
		</Collapsible.Trigger>
		<Collapsible.Content>{@render content?.()}</Collapsible.Content>
	</Collapsible.Root>
{/snippet}

<div class="grid grid-cols-2 gap-4 p-4">
	<Card.Root>
		<Tabs.Root bind:value={mode}>
			<Card.Header>
				<Card.Title>{m.hatching_settings()}</Card.Title>
				<Card.Action>
					<Tabs.List>
						<Tabs.Trigger value="calculated">{m.calculated()}</Tabs.Trigger>
						<Tabs.Trigger value="manual">{m.manual()}</Tabs.Trigger>
					</Tabs.List>
				</Card.Action>
			</Card.Header>

			<Card.Content>
				{@render section('eggSelection', m.egg_selection())}

				<Tabs.Content value="calculated">
					<Tabs.Root value="boosts">
						<Tabs.List class="w-full">
							<Tabs.Trigger value="boosts">{m.boosts()}</Tabs.Trigger>
							<Tabs.Trigger value="progress">{m.progress()}</Tabs.Trigger>
							<Tabs.Trigger value="enchants">{m.enchants()}</Tabs.Trigger>
						</Tabs.List>
						<Tabs.Content value="boosts">
							{@render section('events', m.events())}

							{@render section('potions', m.potions())}

							{@render section('runes', m.runes())}

							{@render section('environment', m.environment())}
						</Tabs.Content>

						<Tabs.Content value="progress">
							{@render section('milestones', m.milestones())}

							{@render section('mastery', m.mastery())}

							{@render section('leveledBuffs', m.leveled_buffs())}

							{@render section('fragments', m.fragments())}

							{@render section('paid', m.paid())}
						</Tabs.Content>
					</Tabs.Root>
				</Tabs.Content>

				<Tabs.Content value="manual">
					{@render section('manualStats', m.manual_stats())}
				</Tabs.Content>
			</Card.Content>
		</Tabs.Root>
	</Card.Root>
</div>
