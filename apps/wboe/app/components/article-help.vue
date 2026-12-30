<script setup lang="ts">
const props = defineProps<{
	topic: string;
	label?: string;
	textLink?: boolean;
	reference?: string;
}>();
const { t } = useI18n();
const open = ref(false);
const title = computed(() => props.label || t("ArticlesPage.help"));
const { data, status, execute } = useLazyFetch("/api/article-help", {
	query: { topic: props.topic, reference: props.reference },
	immediate: false,
	server: false,
});
watch(open, (value) => {
	if (value && !data.value) void execute();
});
</script>

<template>
	<UModal v-model:open="open" :title="title" :ui="{ content: 'sm:max-w-2xl' }">
		<button
			v-if="reference"
			type="button"
			class="cursor-pointer hover:underline underline-offset-2"
		>
			<slot />
		</button>
		<ULink
			v-else-if="textLink"
			as="button"
			type="button"
			class="cursor-pointer text-primary hover:underline"
			>{{ title }}</ULink
		>
		<UButton
			v-else
			icon="i-lucide-info"
			size="sm"
			color="neutral"
			variant="ghost"
			:aria-label="t('ArticlesPage.info', { title })"
			class="text-muted print:hidden"
		/>
		<template #body>
			<div v-if="status === 'pending'" class="space-y-3">
				<USkeleton class="h-5 w-3/4" /><USkeleton class="h-20 w-full" />
			</div>
			<div v-else-if="data?.paragraphs.length" lang="de" class="article-font space-y-3">
				<p v-for="(block, i) in data.paragraphs" :key="i" :class="{ 'font-bold': block.heading }">
					{{ block.text }}
				</p>
			</div>
			<p v-else>{{ t("ArticlesPage.noHelp") }}</p>
		</template>
		<template v-if="data" #footer>
			<UButton
				:to="data.url"
				target="_blank"
				variant="outline"
				trailing-icon="i-lucide-external-link"
				:label="t('ArticlesPage.moreInfo')"
			/>
		</template>
	</UModal>
</template>
