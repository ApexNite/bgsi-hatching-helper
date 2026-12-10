<script lang="ts">
	import { Command } from 'bits-ui';
	import SearchIcon from '@lucide/svelte/icons/search';
	import { cn } from '#lib/utils.js';

	let { ref = $bindable(null), class: className, ...props }: Command.InputProps = $props();
</script>

<div class="flex items-center gap-2 border-b px-3">
	<SearchIcon class="size-4 shrink-0 text-muted-foreground" />
	<Command.Input
		bind:ref
		data-slot="command-input"
		class={cn(
			'h-9 w-full bg-transparent text-base outline-none placeholder:text-muted-foreground md:text-sm',
			className
		)}
		{...props}
	/>
</div>
