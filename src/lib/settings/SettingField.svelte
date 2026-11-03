<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { Picture } from '@sveltejs/enhanced-img';
	import { uiImage } from '#lib/images/assets.js';

	let {
		id,
		label,
		icon,
		children
	}: { id: string; label: string; icon?: Picture; children: Snippet } = $props();
</script>

<div class="grid grid-cols-2 items-center gap-3 py-1">
	<label for={id} class="flex min-w-0 items-center gap-2 text-sm font-medium">
		<enhanced:img class="size-8 shrink-0" src={icon ?? uiImage('icon-placeholder')} alt="" />
		<span class="wrap-anywhere">{label}</span>
	</label>
	<div class="flex min-w-0 gap-2">{@render children()}</div>
</div>
