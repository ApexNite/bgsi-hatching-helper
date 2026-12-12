<script lang="ts">
	import type { Snippet } from 'svelte';
	import * as Collapsible from '#lib/components/ui/collapsible/index.js';
	import * as Marker from '#lib/components/ui/marker/index.js';
	import { Button } from '#lib/components/ui/button/index.js';

	let { title, children }: { title: string; children?: Snippet } = $props();

	let open = $state(true);
</script>

<Collapsible.Root bind:open>
	<h3>
		<Collapsible.Trigger>
			{#snippet child({ props })}
				<Button
					{...props}
					class="w-full aria-expanded:bg-transparent aria-expanded:text-inherit"
					variant="ghost"
				>
					<Marker.Root variant="separator">
						{#snippet child({ props: markerProps })}
							<span {...markerProps}>
								<Marker.Content class="inline-flex items-center gap-3">
									<span>{title}</span>
									<span aria-hidden="true">{open ? '−' : '+'}</span>
								</Marker.Content>
							</span>
						{/snippet}
					</Marker.Root>
				</Button>
			{/snippet}
		</Collapsible.Trigger>
	</h3>
	<Collapsible.Content class="flex flex-col gap-1 px-2 pb-2">
		{@render children?.()}
	</Collapsible.Content>
</Collapsible.Root>
