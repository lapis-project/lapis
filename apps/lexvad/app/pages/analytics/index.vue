<script lang="ts" setup>
const t = useTranslations();

usePageMetadata({ title: t("AnalyticsPage.meta.title") });
definePageMeta({ layout: "analytics" });
</script>

<template>
	<UDashboardPanel id="home">
		<template #header>
			<UDashboardNavbar :title="t('AnalyticsPage.title')">
				<template #leading>
					<UDashboardSidebarCollapse />
				</template>
			</UDashboardNavbar>
		</template>
	</UDashboardPanel>
</template>
