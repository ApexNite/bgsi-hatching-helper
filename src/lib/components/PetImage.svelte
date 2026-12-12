<script lang="ts">
	import { image } from '#lib/images/assets.js';
	import { petImageUrl, type PetImageVariant } from '#lib/images/pet-images.js';

	let {
		petId,
		variant = 'normal',
		super: isSuper = false,
		xl = false,
		fallback = ''
	}: {
		petId: string;
		variant?: PetImageVariant;
		super?: boolean;
		xl?: boolean;
		fallback?: string;
	} = $props();

	const src = $derived(petImageUrl(petId, variant));
	let loadedSource = $state('');
	let failedSource = $state('');
</script>

<span
	class="relative inline-block size-10 shrink-0 overflow-hidden rounded-md bg-muted align-middle after:pointer-events-none after:absolute after:inset-0 after:rounded-[inherit] after:border after:border-border after:mix-blend-darken after:content-[''] dark:after:mix-blend-lighten"
	data-slot="pet-image"
	aria-hidden="true"
>
	{#if fallback && loadedSource !== src}
		<span
			class="fallback absolute inset-0 grid place-items-center text-[0.875rem] text-muted-foreground"
		>
			{fallback}
		</span>
	{/if}
	<img
		class={['size-full object-contain', { '[transform:scale(2)]': xl }]}
		data-slot="pet-artwork"
		{src}
		alt=""
		loading="lazy"
		width="40"
		height="40"
		hidden={failedSource === src}
		onload={() => (loadedSource = src)}
		onerror={() => (failedSource = src)}
	/>
	{#if isSuper}
		<enhanced:img
			class="absolute right-0 bottom-0 size-4 object-contain"
			data-slot="pet-super-badge"
			src={image('icons/super-star')}
			alt=""
			loading="lazy"
		/>
	{/if}
</span>
