<script lang="ts">
	import * as Empty from '#lib/components/ui/empty/index.js';
	import { m } from '#lib/paraglide/messages.js';
</script>

<main class="flex flex-1 items-center justify-center px-4">
	<Empty.Root class="w-full min-w-0 flex-none text-center wrap-anywhere sm:w-auto sm:min-w-64">
		<Empty.Header>
			<Empty.Title>{m.macro_coming_soon_title()}</Empty.Title>
			<Empty.Description>{m.macro_coming_soon_description()}</Empty.Description>
		</Empty.Header>
	</Empty.Root>
</main>
