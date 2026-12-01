<script lang="ts" setup>
const t = useTranslations();

usePageMetadata({ title: t("SankeyPage.meta.title") });
definePageMeta({ layout: "analytics" });
</script>

<template>
	<UDashboardPanel id="home" :ui="{ root: 'min-h-full' }">
		<template #body>
			<div class="container mx-auto px-4">
				<h1 class="text-xl font-semibold mb-2">{{ t("SankeyPage.title") }}</h1>
				<p class="max-w-[65ch] text-foreground">{{ t("SankeyPage.description") }}</p>
			</div>

			<ComparisonView></ComparisonView>
		</template>
	</UDashboardPanel>
</template>
