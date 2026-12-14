<script setup lang="ts">
definePageMeta({
	layout: "tool",
});

const { $initLenis, $destroyLenis } = useNuxtApp();

let lenis: ReturnType<typeof $initLenis> | null = null;

const { data, pending } = await useStatistics(2);

const statistics = computed(() => {
	return data.value ?? null;
});

const colorMode = useColorMode();
const isDark = computed(() => {
	return colorMode.value === "dark";
});

const handleKorporaWheel = (event: WheelEvent) => {
	const track = event.currentTarget as HTMLElement;

	// Only convert vertical wheel gestures.
	if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;

	const maxScroll = track.scrollWidth - track.clientWidth;

	if (maxScroll <= 0) return;

	const canScrollRight = track.scrollLeft < maxScroll - 1;
	const canScrollLeft = track.scrollLeft > 1;

	// Let the page scroll normally at the horizontal boundaries.
	if ((event.deltaY > 0 && !canScrollRight) || (event.deltaY < 0 && !canScrollLeft)) {
		return;
	}

	event.preventDefault();
	event.stopPropagation();

	track.scrollLeft += event.deltaY;
};

const formatNumber = (value: number) => value.toLocaleString("de-DE");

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

		<section id="statistics" class="relative z-20 min-h-screen flex items-center pt-32 pb-50">
			<div class="container w-full">
				<!-- Header -->
				<div class="top-24 w-full z-30 mb-24">
					<span class="text-sm uppercase tracking-[0.25em] text-livi-brand"> Datenübersicht </span>

					<h2 class="text-5xl md:text-6xl font-medium mt-6 tracking-tight">
						LIVI in Zahlen<span class="text-livi-brand">.</span>
					</h2>
				</div>

				<!-- Two balanced columns -->
				<div class="flex justify-between w-full gap-150">
					<!-- LEFT COLUMN -->
					<div class="w-[45%] flex flex-col gap-20">
						<!-- Age -->
						<div class="border-t border-primary/20 pt-8">
							<div class="flex justify-between items-center mb-10">
								<span class="text-xs uppercase tracking-[0.2em] text-livi-neutral-300">
									01 / Altersverteilung
								</span>
								<span class="text-xs text-livi-neutral-300">Personen</span>
							</div>

							<div class="grid grid-cols-3 gap-4">
								<div>
									<div class="text-4xl md:text-5xl font-medium text-livi-brand">
										<CountUp
											:value="Number(statistics?.age?.bucket_0_30 ?? 0)"
											:ready="!pending && !!statistics"
											:format="formatNumber"
											:duration="1000"
										/>
									</div>
									<p class="text-sm mt-3">0–30 Jahre</p>
								</div>

								<div>
									<div class="text-4xl md:text-5xl font-medium text-livi-brand">
										<CountUp
											:value="Number(statistics?.age?.bucket_30_50 ?? 0)"
											:ready="!pending && !!statistics"
											:format="formatNumber"
											:duration="1000"
										/>
									</div>
									<p class="text-sm mt-3">30–50 Jahre</p>
								</div>

								<div>
									<div class="text-4xl md:text-5xl font-medium text-livi-brand">
										<CountUp
											:value="Number(statistics?.age?.bucket_50_100 ?? 0)"
											:ready="!pending && !!statistics"
											:format="formatNumber"
											:duration="1000"
										/>
									</div>
									<p class="text-sm mt-3">50–100 Jahre</p>
								</div>
							</div>

							<!-- Age distribution -->
							<div class="flex h-1.5 w-full rounded-full overflow-hidden mt-10 bg-primary/10">
								<div
									class="bg-livi-brand"
									:style="{
										width: `${
											(Number(statistics?.age?.bucket_0_30 ?? 0) /
												(Number(statistics?.age?.bucket_0_30 ?? 0) +
													Number(statistics?.age?.bucket_30_50 ?? 0) +
													Number(statistics?.age?.bucket_50_100 ?? 0) || 1)) *
											100
										}%`,
									}"
								></div>

								<div
									class="bg-livi-brand/60"
									:style="{
										width: `${
											(Number(statistics?.age?.bucket_30_50 ?? 0) /
												(Number(statistics?.age?.bucket_0_30 ?? 0) +
													Number(statistics?.age?.bucket_30_50 ?? 0) +
													Number(statistics?.age?.bucket_50_100 ?? 0) || 1)) *
											100
										}%`,
									}"
								></div>

								<div
									class="bg-livi-brand/30"
									:style="{
										width: `${
											(Number(statistics?.age?.bucket_50_100 ?? 0) /
												(Number(statistics?.age?.bucket_0_30 ?? 0) +
													Number(statistics?.age?.bucket_30_50 ?? 0) +
													Number(statistics?.age?.bucket_50_100 ?? 0) || 1)) *
											100
										}%`,
									}"
								></div>
							</div>
						</div>

						<!-- Gender -->
						<div class="border-t border-primary/20 pt-8">
							<span class="text-xs uppercase tracking-[0.2em] text-livi-neutral-300">
								02 / Geschlecht
							</span>

							<div class="grid grid-cols-2 gap-12 mt-8">
								<div>
									<div class="text-5xl md:text-6xl font-medium text-livi-brand">
										<CountUp
											:value="Number(statistics?.gender?.[0]?.total ?? 0)"
											:ready="!pending && !!statistics"
											:format="formatNumber"
											:duration="1000"
										/>
									</div>
									<p class="text-sm mt-3">Männlich</p>
								</div>

								<div>
									<div class="text-5xl md:text-6xl font-medium text-livi-brand">
										<CountUp
											:value="Number(statistics?.gender?.[1]?.total ?? 0)"
											:ready="!pending && !!statistics"
											:format="formatNumber"
											:duration="1000"
										/>
									</div>
									<p class="text-sm mt-3">Weiblich</p>
								</div>
							</div>
						</div>

						<!-- Informants -->
						<div class="border-t border-primary/20 pt-8">
							<span class="text-xs uppercase tracking-[0.2em] text-livi-neutral-300">
								03 / Informant:innen
							</span>

							<div class="text-6xl md:text-7xl font-medium text-livi-brand mt-8">
								<CountUp
									:value="Number(statistics?.inf?.[0]?.total ?? 0)"
									:ready="!pending && !!statistics"
									:format="formatNumber"
									:duration="1000"
								/>
							</div>

							<p class="text-sm text-livi-neutral-300 mt-4">Erfasste Informant:innen</p>
						</div>

						<!-- Places -->
						<div class="border-t border-primary/20 pt-8">
							<span class="text-xs uppercase tracking-[0.2em] text-livi-neutral-300">
								04 / Geografie
							</span>

							<div class="text-6xl md:text-7xl font-medium text-livi-brand mt-8">
								<CountUp
									:value="Number(statistics?.place?.[0]?.total ?? 0)"
									:ready="!pending && !!statistics"
									:format="formatNumber"
									:duration="1000"
								/>
							</div>

							<p class="text-sm text-livi-neutral-300 mt-4">Erfasste Orte</p>
						</div>
					</div>

					<!-- RIGHT COLUMN -->
					<div class="w-[45%] flex flex-col gap-20">
						<!-- Transcripts -->
						<div class="border-t border-primary/20 pt-8">
							<span class="text-xs uppercase tracking-[0.2em] text-livi-neutral-300">
								05 / Transkripte
							</span>

							<div class="text-6xl md:text-7xl font-medium text-livi-brand mt-8">
								<CountUp
									:value="Number(520)"
									:ready="!pending && !!statistics"
									:format="formatNumber"
									:duration="1000"
								/>
							</div>

							<p class="text-sm text-livi-neutral-300 mt-4">Trankripierte Erhebungen</p>
						</div>

						<!-- Token  -->
						<div class="border-t border-primary/20 pt-8">
							<span class="text-xs uppercase tracking-[0.2em] text-livi-neutral-300">
								06 / Sprachkorpus
							</span>

							<div class="text-6xl md:text-7xl font-medium text-livi-brand mt-8">
								<CountUp
									:value="Number(statistics?.response?.[0]?.total ?? 0)"
									:ready="!pending && !!statistics"
									:format="formatNumber"
									:duration="1000"
								/>
							</div>

							<p class="text-sm text-livi-neutral-300 mt-4">Transkripierte Worttoken</p>
						</div>

						<!-- Korpora -->
						<div class="border-t border-primary/20 pt-8">
							<span class="text-xs uppercase tracking-[0.2em] text-livi-neutral-300">
								07 / Korpora
							</span>

							<div class="text-6xl md:text-7xl font-medium text-livi-brand mt-8">
								<CountUp
									:value="4"
									:ready="!pending && !!statistics"
									:format="formatNumber"
									:duration="500"
								/>
							</div>

							<p class="text-sm text-livi-neutral-300 mt-4">Transkripierte Korpora</p>
						</div>
					</div>
				</div>
			</div>
		</section>

		<section id="corpora" ref="corporaSection" class="relative z-20 text-primary h-screen">
			<div class="top-0 flex flex-col justify-center overflow-hidden my-12">
				<div class="container w-full">
					<!-- Section Header -->
					<div class="mb-20">
						<span class="text-sm uppercase tracking-[0.25em] text-livi-brand">
							Sammlung erkunden
						</span>

						<h2 class="text-5xl md:text-7xl font-medium mt-6 tracking-tight">
							Gesprächskorpora<span class="text-livi-brand">.</span>
						</h2>

						<div class="flex justify-between items-end mt-8">
							<p class="text-lg text-livi-neutral-300 font-light max-w-lg">
								Entdecken Sie unterschiedliche Gesprächssammlungen und erkunden Sie Sprache in
								authentischen Kommunikationssituationen.
							</p>

							<span class="text-xs uppercase tracking-widest text-livi-neutral-300">
								Scrollen, um zu entdecken →
							</span>
						</div>
					</div>

					<!-- Horizontal Cards -->
					<div class="flex gap-6 overflow-x-auto overflow-y-hidden">
						<article
							class="group relative flex-none w-[80vw] md:w-[42vw] lg:w-[32vw] min-h-[480px] border border-primary/15 rounded-2xl p-8 flex flex-col justify-between transition-colors duration-500 hover:bg-primary/5"
						>
							<div>
								<span class="text-xs tracking-widest text-livi-brand"> KORPUS / 01 </span>
								<h3 class="text-4xl font-medium mt-10">Alltagsgespräche</h3>
								<p class="text-base text-livi-neutral-300 mt-6 leading-relaxed">
									Authentische Gespräche aus alltäglichen Kommunikationssituationen.
								</p>
							</div>

							<div class="flex justify-between items-end">
								<span class="text-sm text-livi-neutral-300"> Gesprächskorpus </span>
								<span
									class="text-3xl text-livi-brand transition-transform group-hover:translate-x-2"
								>
									↗
								</span>
							</div>
						</article>

						<!-- Card 02 -->
						<article
							class="group relative flex-none w-[80vw] md:w-[42vw] lg:w-[32vw] min-h-[480px] border border-primary/15 rounded-2xl p-8 flex flex-col justify-between transition-colors duration-500 hover:bg-primary/5"
						>
							<div>
								<span class="text-xs tracking-widest text-livi-brand"> KORPUS / 02 </span>
								<h3 class="text-4xl font-medium mt-10">Interviews</h3>
								<p class="text-base text-livi-neutral-300 mt-6 leading-relaxed">
									Gesprächsdaten aus Interviews und strukturierten Erhebungssituationen.
								</p>
							</div>

							<div class="flex justify-between items-end">
								<span class="text-sm text-livi-neutral-300"> Gesprächskorpus </span>
								<span
									class="text-3xl text-livi-brand transition-transform group-hover:translate-x-2"
								>
									↗
								</span>
							</div>
						</article>

						<!-- Card 03 -->
						<article
							class="group relative flex-none w-[80vw] md:w-[42vw] lg:w-[32vw] min-h-[480px] border border-primary/15 rounded-2xl p-8 flex flex-col justify-between transition-colors duration-500 hover:bg-primary/5"
						>
							<div>
								<span class="text-xs tracking-widest text-livi-brand"> KORPUS / 03 </span>
								<h3 class="text-4xl font-medium mt-10">Regionale Sprache</h3>
								<p class="text-base text-livi-neutral-300 mt-6 leading-relaxed">
									Regionale Sprachvarianten und sprachliche Besonderheiten im Vergleich.
								</p>
							</div>

							<div class="flex justify-between items-end">
								<span class="text-sm text-livi-neutral-300"> Gesprächskorpus </span>
								<span
									class="text-3xl text-livi-brand transition-transform group-hover:translate-x-2"
								>
									↗
								</span>
							</div>
						</article>

						<!-- Card 04 -->
						<article
							class="group relative flex-none w-[80vw] md:w-[42vw] lg:w-[32vw] min-h-[480px] border border-primary/15 rounded-2xl p-8 flex flex-col justify-between transition-colors duration-500 hover:bg-primary/5"
						>
							<div>
								<span class="text-xs tracking-widest text-livi-brand"> KORPUS / 04 </span>
								<h3 class="text-4xl font-medium mt-10">Sprachwandel</h3>
								<p class="text-base text-livi-neutral-300 mt-6 leading-relaxed">
									Sprachliche Veränderungen und Entwicklungen im gesprochenen Deutsch.
								</p>
							</div>

							<div class="flex justify-between items-end">
								<span class="text-sm text-livi-neutral-300"> Gesprächskorpus </span>
								<span
									class="text-3xl text-livi-brand transition-transform group-hover:translate-x-2"
								>
									↗
								</span>
							</div>
						</article>
					</div>
				</div>
			</div>
		</section>

		<div
			class="fixed inset-0 z-20 pointer-events-none bg-gradient-to-t from-livi-brand/50 via-livi-brand/10 to-transparent"
		></div>
	</div>
</template>
