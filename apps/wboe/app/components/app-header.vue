<script lang="ts" setup>
import type { NavigationMenuItem } from "@nuxt/ui";

const route = useRoute();
const localePath = useLocalePath();

const items = computed<Array<NavigationMenuItem>>(() => [
	{
		label: $t("AppHeader.links.home"),
		to: localePath("/"),
		active: route.path === localePath("/"),
		class: "lg:hidden",
	},
	{
		label: $t("AppHeader.links.articles"),
		to: localePath("/articles"),
		active: route.path.includes("/articles"),
	},
	{
		label: $t("AppHeader.links.db"),
		to: localePath("/db"),
		active: route.path.includes("/db"),
	},
	{
		label: $t("AppHeader.links.resources"),
		to: localePath("/resources"),
		active: route.path.includes("/resources"),
	},
]);
</script>

<template>
	<UHeader toggle-side="left">
		<template #left>
			<LapisBrandWrapper class="hidden lg:block">
				<ULink raw to="/">
					<LazySvgoWboe class="h-10" />
				</ULink>
			</LapisBrandWrapper>
		</template>

		<UNavigationMenu :items="items" />

		<template #right>
			<ClientOnly>
				<ColorSchemeSwitcher />
			</ClientOnly>
			<LocaleSwitcher />
		</template>

		<template #body>
			<UNavigationMenu class="-mx-2.5" :items="items" orientation="vertical" />
		</template>
	</UHeader>
</template>
