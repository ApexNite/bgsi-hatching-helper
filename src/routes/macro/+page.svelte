<script lang="ts">
	import * as Empty from '#lib/components/ui/empty/index.js';
	import { m } from '#lib/paraglide/messages.js';
</script>

<main class="flex min-h-[calc(100vh-57px)] items-center justify-center px-4">
	<Empty.Root class="w-auto min-w-64 flex-none">
		<Empty.Header>
			<Empty.Title>{m.macro_coming_soon_title()}</Empty.Title>
			<Empty.Description>{m.macro_coming_soon_description()}</Empty.Description>
		</Empty.Header>
	</Empty.Root>
</main>
