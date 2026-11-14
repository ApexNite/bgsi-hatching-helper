<script lang="ts">
	import { Command } from 'bits-ui';
	import { cn } from '#lib/utils.js';

	let { ref = $bindable(null), class: className, ...props }: Command.ListProps = $props();
</script>

<Command.List
	bind:ref
	data-slot="command-list"
	class={cn('max-h-72 overflow-x-hidden overflow-y-auto p-1', className)}
	{...props}
/>
