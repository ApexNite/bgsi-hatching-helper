<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { Picture } from '@sveltejs/enhanced-img';
	import { uiImage } from '#lib/images/assets.js';

	let {
		id,
		label,
		icon,
		showPlaceholder = true,
		children
	}: {
		id: string;
		label: string;
		icon?: Picture;
		showPlaceholder?: boolean;
		children: Snippet;
	} = $props();
</script>

<div class="@container">
	<div
		class="setting-row grid grid-cols-1 items-center gap-2 py-1.5 @min-[360px]:grid-cols-2 @min-[360px]:gap-3"
	>
		<label for={id} class="flex min-w-0 items-center gap-2 self-stretch text-sm font-medium">
			{#if icon || showPlaceholder}
				<enhanced:img class="size-8 shrink-0" src={icon ?? uiImage('icon-placeholder')} alt="" />
			{/if}
			<span class="wrap-anywhere">{label}</span>
		</label>
		<div
			class="setting-controls flex min-w-0 items-center gap-2 has-[>label]:flex-wrap has-[>label]:gap-x-4"
		>
			{@render children()}
		</div>
	</div>
</div>

<style>
	.setting-row:has(> .setting-controls > :global([data-slot='checkbox']:only-child)) {
		min-height: 2.75rem;
		grid-template-columns: minmax(0, 1fr) auto;
	}
</style>
