<script setup lang="ts">
import { de, en } from "@nuxt/ui/locale";

const { locale, setLocale } = useI18n();

const handleLocaleChange = (value: string) => {
	setLocale(value as "de" | "en");
};
</script>

<template>
	<USelectMenu
		:items="[de, en]"
		label-key="name"
		value-key="code"
		:search-input="false"
		:model-value="locale"
		name="Sprache"
		size="xl"
		:ui="{ base: 'pl-4 w-32' }"
		@update:model-value="handleLocaleChange($event)"
	/>
</template>
