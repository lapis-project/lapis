<script lang="ts" setup>
const t = useTranslations();

usePageMetadata({ title: t("NetworkPage.meta.title") });
definePageMeta({ layout: "analytics" });
</script>

<template>
	<UDashboardPanel id="home">
		<template #body>
			<NetworkView></NetworkView>
		</template>
	</UDashboardPanel>
</template>
