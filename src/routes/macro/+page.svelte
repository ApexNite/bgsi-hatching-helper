<script lang="ts">
	import * as Empty from '#lib/components/ui/empty/index.js';
	import { m } from '#lib/paraglide/messages.js';
</script>

<svelte:head>
	<title>{m.nav_macro()}</title>
</svelte:head>

<div class="flex flex-1 items-center justify-center px-4">
	<Empty.Root class="w-full min-w-0 flex-none text-center wrap-anywhere sm:w-auto sm:min-w-64">
		<Empty.Header>
			<Empty.Title><h1>{m.macro_coming_soon_title()}</h1></Empty.Title>
			<Empty.Description>{m.macro_coming_soon_description()}</Empty.Description>
		</Empty.Header>
	</Empty.Root>
</div>
