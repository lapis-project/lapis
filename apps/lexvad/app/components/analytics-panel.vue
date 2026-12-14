<script setup lang="ts">
const props = defineProps<{
	title: string;
	description: string;
	/** Statistics and method, with paragraphs separated by line breaks. */
	method: string;
}>();

const t = useTranslations();
const titleId = useId();

const paragraphs = computed(() =>
	props.method
		.split("\n")
		.map((paragraph) => paragraph.trim())
		.filter((paragraph) => paragraph !== ""),
);
</script>

<template>
	<article :aria-labelledby="titleId" class="flex flex-col gap-4 sm:gap-6">
		<header class="container mx-auto px-4">
			<h1 :id="titleId" class="text-xl font-semibold my-2">{{ title }}</h1>
			<p class="max-w-[65ch] text-foreground">{{ description }}</p>
		</header>
		<slot></slot>

		<div class="container mx-auto px-4">
			<div class="w-full p-3.5 rounded-lg border">
				<details>
					<summary>
						<span class="font-semibold text-sm">{{ t("AnalyticsLayout.stats-details") }}</span>
					</summary>
					<slot name="statistics"></slot>
					<div class="text-sm/relaxed p-2 max-w-[75ch] flex flex-col gap-2">
						<p v-for="(paragraph, index) in paragraphs" :key="index">{{ paragraph }}</p>
					</div>
				</details>
			</div>
		</div>
	</article>
</template>
