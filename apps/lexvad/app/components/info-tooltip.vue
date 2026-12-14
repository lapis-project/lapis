<script lang="ts" setup>
import { InfoIcon } from "@lucide/vue";

defineProps<{
	text: string;
}>();
</script>

<template>
	<UTooltip :content="{ side: 'top' }" :ui="{ content: 'h-auto max-w-72 py-1.5' }">
		<button
			:aria-label="text"
			class="inline-flex rounded-full align-middle text-muted-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
			type="button"
		>
			<InfoIcon aria-hidden="true" class="size-4"></InfoIcon>
		</button>
		<template #content>{{ text }}</template>
	</UTooltip>
</template>
