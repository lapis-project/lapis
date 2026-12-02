<script setup lang="ts">
defineProps<{
	title: string;
	description: string;
}>();

const t = useTranslations();
</script>

<template>
	<div class="container mx-auto px-4">
		<h1 class="text-xl font-semibold my-2">{{ title }}</h1>
		<p class="max-w-[65ch] text-foreground">{{ description }}</p>
	</div>
	<slot></slot>

	<div class="container mx-auto px-4">
		<div class="w-full p-3.5 rounded-lg border">
			<details>
				<summary>
					<span class="font-semibold text-sm">{{ t("AnalyticsLayout.stats-details") }}</span>
				</summary>
				<slot name="statistics"></slot>
			</details>
		</div>
	</div>
</template>
