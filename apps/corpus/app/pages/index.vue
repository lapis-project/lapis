<script setup lang="ts">
definePageMeta({
	layout: "tool",
});

const { $initLenis, $destroyLenis } = useNuxtApp();

let lenis: ReturnType<typeof $initLenis> | null = null;

const colorMode = useColorMode();
const isDark = computed(() => {
	return colorMode.value === "dark";
});

onMounted(() => {
	lenis = $initLenis();
});

onUnmounted(() => {
	$destroyLenis();
	lenis = null;
});
</script>

<template>
	<div class="relative">
		<ClientOnly>
			<Model3DScroll class="fixed inset-0 z-10 pointer-events-none" :is-dark="isDark" />
		</ClientOnly>

		<section class="min-h-screen flex items-center justify-center text-primary">
			<div class="z-20 container">
				<h1 class="text-xl uppercase text-livi-brand py-4">
					Linguistisches Interface für Verbale Inhalte
				</h1>
				<h2 class="text-7xl font-medium py-4 w-3/4">
					Transkripte lesen, Gespräche anhören und durchsuchen
				</h2>
				<div class="text-xl py-4 w-1/2 text-livi-neutral-300 tracking-wide font-light">
					Entdecken Sie authentische Gesprächsdaten für linguistische Forschung, Lehre und
					datenbasierte Analysen.
				</div>
			</div>
		</section>

		<section class="min-h-screen flex items-center justify-center bg-livi-slate text-primary">
			<div class="z-20 container"><h1 class="text-6xl">Statistiken</h1></div>
		</section>

		<section class="z-20 min-h-screen flex items-center justify-center bg-livi-blue text-primary">
			<div class="z-20 container"><h1 class="text-6xl">Alle Gesprächskorpora</h1></div>
		</section>
		<div
			class="fixed inset-0 z-20 pointer-events-none bg-gradient-to-t from-livi-brand/50 via-livi-brand/10 to-transparent"
		></div>
	</div>
</template>
