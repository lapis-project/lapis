<script lang="ts" setup>
import type { NavigationMenuItem } from "@nuxt/ui";
const t = useTranslations();
const { ignoreNonAnswers } = useNonAnswers();

const links = computed(
	() =>
		[
			{
				label: t("AnalyticsLayout.navigation.sankey.label"),
				to: "/analytics/sankey",
				description: t("AnalyticsLayout.navigation.sankey.description"),
			},
			{
				label: t("AnalyticsLayout.navigation.network.label"),
				to: "/analytics/network",
				description: t("AnalyticsLayout.navigation.network.description"),
			},
		] satisfies Array<NavigationMenuItem>,
);
</script>

<template>
	<div>
		<SkipLink target-id="main-content">{{ t("DefaultLayout.skip-to-main-content") }}</SkipLink>

		<AppHeader />
		<UMain id="main-content" :tabindex="-1" :ui="{ base: 'min-h-0' }">
			<UDashboardGroup unit="rem" :ui="{ base: 'static h-[calc(100svh-var(--ui-header-height))]' }">
				<UDashboardSidebar id="default" collapsible resizable class="bg-elevated/25">
					<template #header="{ collapsed }" class="float-left">
						<span v-if="!collapsed" class="font-semibold">{{
							t("AnalyticsLayout.sidebar-title")
						}}</span>
						<UDashboardSidebarCollapse class="ml-auto float-left" />
					</template>
					<template #default="{ collapsed }">
						<UNavigationMenu
							:aria-label="t('AnalyticsLayout.sidebar-title')"
							:collapsed="collapsed"
							:items="links"
							:ui="{
								list: 'grid gap-2',
								link: 'rounded-lg px-4 py-2.5 before:rounded-lg',
								linkLabel: 'flex flex-col gap-0.5',
							}"
							orientation="vertical"
							tooltip
							popover
						>
							<template #item-label="{ item }">
								<span class="font-semibold text-foreground whitespace-normal">{{
									item.label
								}}</span>
								<span class="text-xs font-normal text-muted-foreground whitespace-normal">
									{{ item.description }}
								</span>
							</template>
						</UNavigationMenu>
						<template v-if="!collapsed">
							<USeparator class="my-2" />
							<USwitch
								v-model="ignoreNonAnswers"
								class="px-4"
								color="neutral"
								:description="t('AnalyticsLayout.ignore-non-answers.description')"
								:label="t('AnalyticsLayout.ignore-non-answers.label')"
								size="sm"
							/>
						</template>
					</template>
				</UDashboardSidebar>

				<slot />
			</UDashboardGroup>
		</UMain>
	</div>
</template>
