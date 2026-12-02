<script lang="ts" setup>
const t = useTranslations();

usePageMetadata({ title: t("SankeyPage.meta.title") });
definePageMeta({ layout: "analytics" });
</script>

<template>
	<UDashboardPanel id="home" :ui="{ root: 'min-h-full' }">
		<template #body>
			<ComparisonView></ComparisonView>
		</template>
	</UDashboardPanel>
</template>
