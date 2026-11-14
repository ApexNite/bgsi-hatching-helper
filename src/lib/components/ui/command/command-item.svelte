<script lang="ts">
	import { Command } from 'bits-ui';
	import { cn } from '#lib/utils.js';

	let { ref = $bindable(null), class: className, ...props }: Command.ItemProps = $props();
</script>

<Command.Item
	bind:ref
	data-slot="command-item"
	class={cn(
		'relative flex cursor-default items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-none data-selected:bg-accent data-selected:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50',
		className
	)}
	{...props}
/>
