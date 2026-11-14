<script lang="ts">
	import { Popover } from 'bits-ui';
	import { cn } from '#lib/utils.js';

	let {
		ref = $bindable(null),
		class: className,
		sideOffset = 4,
		...props
	}: Popover.ContentProps = $props();
</script>

<Popover.Portal>
	<Popover.Content
		bind:ref
		{sideOffset}
		data-slot="popover-content"
		class={cn(
			'z-50 rounded-lg border bg-popover p-4 text-popover-foreground shadow-md outline-none',
			className
		)}
		{...props}
	/>
</Popover.Portal>
