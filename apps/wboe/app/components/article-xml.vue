<script setup lang="ts">
const props = defineProps<{ xml: string; filename: string }>();
const { t } = useI18n();
const name = computed(() => props.filename + ".xml");
const xmlUrl = useObjectUrl(
	computed(() => new Blob([props.xml], { type: "application/xml;charset=utf-8" })),
);
const parts = computed(() => props.xml.split(/(<[^>]+>)/gu));
</script>

<template>
	<UModal :title="name" :ui="{ content: 'sm:max-w-5xl', body: 'bg-[#342f40]' }">
		<UButton label="XML/TEI" variant="ghost" color="neutral" size="sm" />
		<template #body>
			<pre
				class="text-sm text-neutral-300"
			><template v-for="(part,i) in parts" :key="i"><b v-if="i%2" class="text-white">{{part}}</b><template v-else>{{part}}</template></template></pre>
		</template>
		<template #footer>
			<UButton
				:href="xmlUrl"
				:download="name"
				:label="t('ArticlesPage.download')"
				icon="i-lucide-download"
				external
			/>
		</template>
	</UModal>
</template>
