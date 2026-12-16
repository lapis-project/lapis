<script setup lang="ts">
import interLatin from "@fontsource-variable/inter/files/inter-latin-standard-normal.woff2?url";
import { ClockIcon, UserIcon } from "@lucide/vue";

definePageMeta({
	layout: "tool",
});

const t = useTranslations();
const { $initLenis, $destroyLenis } = useNuxtApp();

const reducedMotion = usePreferredReducedMotion();
const heroEnvironmentMap = "/assets/env-maps/studio_blue_512.hdr";
const loadHero = ref(false);
const showHero = computed(() => loadHero.value && reducedMotion.value !== "reduce");
const heroReady = ref(false);
let heroFrame: number;

useHead(() => ({
	link: [
		{
			rel: "preload",
			as: "font",
			type: "font/woff2",
			crossorigin: "anonymous",
			href: interLatin,
		},
		...(showHero.value
			? [
					{
						rel: "preload",
						as: "fetch",
						crossorigin: "anonymous",
						href: heroEnvironmentMap,
					} as const,
				]
			: []),
	],
}));

watch(reducedMotion, (preference) => {
	if (preference === "reduce") heroReady.value = false;
});

const { data: statistics, status: statisticsStatus, execute: loadStatistics } = useStatistics(2);
const statisticsHeading = useTemplateRef("statisticsHeading");
const { stop: stopWatchingStatistics, isSupported: canObserveStatistics } = useIntersectionObserver(
	statisticsHeading,
	([entry]) => {
		if (entry?.isIntersecting) {
			stopWatchingStatistics();
			void loadStatistics();
		}
	},
	{ rootMargin: "0px 0px 96px 0px" },
);

const corpora = [
	{
		number: "01",
		title: "Freundesgespräche",
		description: "Authentische Gespräche aus alltäglichen Kommunikationssituationen.",
		access: "Offen",
		duration: "35 Std.",
		participants: "200",
	},
	{
		number: "02",
		title: "Interviews",
		description: "Gesprächsdaten aus Interviews und strukturierten Erhebungssituationen.",
		access: "Eingeschränkt",
		duration: "23 Std.",
		participants: "400",
	},
	{
		number: "03",
		title: "Lesetext",
		description:
			"Vorgelesene Texte zur Untersuchung von Aussprache, Sprachvariation und sprachlichen Merkmalen im Deutschen.",
		access: "Eingeschränkt",
		duration: "20 Std.",
		participants: "500",
	},
	{
		number: "04",
		title: "Zukunftskorpus",
		description: "Sprachliche Veränderungen und Entwicklungen im gesprochenen Deutsch.",
		access: "Eingeschränkt",
		duration: "30 Std.",
		participants: "150",
	},
];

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
	$initLenis();
	if (!canObserveStatistics.value) void loadStatistics();

	// Give the server-rendered hero a paint before importing Three.js.
	heroFrame = requestAnimationFrame(() => {
		heroFrame = requestAnimationFrame(() => {
			loadHero.value = true;
		});
	});
});

onUnmounted(() => {
	cancelAnimationFrame(heroFrame);
	$destroyLenis();
});
</script>

<template>
	<div class="relative">
		<LazyModel3DScroll
			v-if="showHero"
			class="fixed inset-0 z-10 pointer-events-none"
			:class="{ invisible: !heroReady }"
			:environment-map="heroEnvironmentMap"
			:is-dark="isDark"
			aria-hidden="true"
			@ready="heroReady = true"
		/>

		<section class="min-h-screen flex items-center justify-center text-primary">
			<div class="z-20 container">
				<h1 class="text-xl uppercase text-livi-brand py-4 font-medium dark:font-normal">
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

		<section
			id="statistics"
			class="relative z-20 min-h-screen flex items-center pt-32 pb-50"
			:aria-busy="statisticsStatus === 'pending'"
		>
			<div class="container w-full">
				<!-- Header -->
				<div ref="statisticsHeading" class="top-24 w-full z-30 mb-24">
					<span class="text-sm uppercase tracking-[0.25em] text-livi-brand"> Datenübersicht </span>

					<h2 class="text-5xl md:text-6xl font-medium mt-6 tracking-tight">
						LIVI in Zahlen<span class="text-livi-brand">.</span>
					</h2>
					<div v-if="statisticsStatus === 'error'" class="mt-4 flex flex-wrap items-center gap-3">
						<p role="status">{{ t("HomePage.statistics.unavailable") }}</p>
						<Button variant="outline" @click="loadStatistics()">
							{{ t("HomePage.statistics.retry") }}
						</Button>
					</div>
				</div>

				<!-- Two balanced columns -->
				<div class="flex justify-between w-full gap-150">
					<!-- LEFT COLUMN -->
					<div class="w-[45%] flex flex-col gap-20">
						<!-- Audio -->
						<div class="border-t border-primary/20 pt-8">
							<span class="text-xs uppercase tracking-[0.2em] text-livi-neutral-300">
								01 / Audio
							</span>

							<div class="text-5xl md:text-6xl font-medium text-livi-brand mt-8">
								<CountUp
									:value="statistics?.audio_duration ?? null"
									:format="formatNumber"
									:duration="500"
								/>
							</div>
							<p class="text-sm text-livi-neutral-300 mt-4">Aufgezeichnete Gesprächsminuten</p>
						</div>

						<!-- Informants -->
						<div class="border-t border-primary/20 pt-8">
							<span class="text-xs uppercase tracking-[0.2em] text-livi-neutral-300">
								02 / Sprecher:innen
							</span>

							<div class="text-5xl md:text-6xl font-medium text-livi-brand mt-8">
								<CountUp
									:value="statistics?.inf?.[0]?.total ?? null"
									:format="formatNumber"
									:duration="1000"
								/>
							</div>

							<p class="text-sm text-livi-neutral-300 mt-4">Teilnehmende Sprecher:innen</p>
						</div>

						<!-- Age -->
						<div class="border-t border-primary/20 pt-8">
							<div class="flex justify-between items-center mb-10">
								<span class="text-xs uppercase tracking-[0.2em] text-livi-neutral-300">
									03 / Altersverteilung
								</span>
								<span class="text-xs text-livi-neutral-300">Personen</span>
							</div>

							<div class="grid grid-cols-3 gap-4">
								<div>
									<div class="text-4xl md:text-5xl font-medium text-livi-brand">
										<CountUp
											:value="statistics?.age?.bucket_0_30 ?? null"
											:format="formatNumber"
											:duration="1000"
										/>
									</div>
									<p class="text-sm mt-3">0–30 Jahre</p>
								</div>

								<div>
									<div class="text-4xl md:text-5xl font-medium text-livi-brand">
										<CountUp
											:value="statistics?.age?.bucket_30_50 ?? null"
											:format="formatNumber"
											:duration="1000"
										/>
									</div>
									<p class="text-sm mt-3">30–50 Jahre</p>
								</div>

								<div>
									<div class="text-4xl md:text-5xl font-medium text-livi-brand">
										<CountUp
											:value="statistics?.age?.bucket_50_100 ?? null"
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
								04 / Geschlecht
							</span>

							<div class="grid grid-cols-2 gap-12 mt-8">
								<div>
									<div class="text-5xl md:text-6xl font-medium text-livi-brand">
										<CountUp
											:value="statistics?.gender?.[0]?.total ?? null"
											:format="formatNumber"
											:duration="1000"
										/>
									</div>
									<p class="text-sm mt-3">Männlich</p>
								</div>

								<div>
									<div class="text-5xl md:text-6xl font-medium text-livi-brand">
										<CountUp
											:value="statistics?.gender?.[1]?.total ?? null"
											:format="formatNumber"
											:duration="1000"
										/>
									</div>
									<p class="text-sm mt-3">Weiblich</p>
								</div>
							</div>
						</div>
					</div>

					<!-- RIGHT COLUMN -->
					<div class="w-[45%] flex flex-col gap-20">
						<!-- Token  -->
						<div class="border-t border-primary/20 pt-8">
							<span class="text-xs uppercase tracking-[0.2em] text-livi-neutral-300">
								05 / Sprachkorpus
							</span>

							<div class="text-5xl md:text-6xl font-medium text-livi-brand mt-8">
								<CountUp
									:value="statistics?.tokens ?? null"
									:format="formatNumber"
									:duration="1000"
								/>
							</div>

							<p class="text-sm text-livi-neutral-300 mt-4">Transkripierte Worttoken</p>
						</div>

						<!-- Transcripts -->
						<div class="border-t border-primary/20 pt-8">
							<span class="text-xs uppercase tracking-[0.2em] text-livi-neutral-300">
								06 / Transkripte
							</span>

							<div class="text-5xl md:text-6xl font-medium text-livi-brand mt-8">
								<CountUp :value="520" :format="formatNumber" :duration="1000" />
							</div>

							<p class="text-sm text-livi-neutral-300 mt-4">Trankripierte Erhebungen</p>
						</div>

						<!-- Places -->
						<div class="border-t border-primary/20 pt-8">
							<span class="text-xs uppercase tracking-[0.2em] text-livi-neutral-300">
								07 / Geografie
							</span>

							<div class="text-5xl md:text-6xl font-medium text-livi-brand mt-8">
								<CountUp
									:value="statistics?.place?.[0]?.total ?? null"
									:format="formatNumber"
									:duration="1000"
								/>
							</div>

							<p class="text-sm text-livi-neutral-300 mt-4">Erhebungsorte</p>
						</div>
					</div>
				</div>
			</div>
		</section>

		<section
			id="corpora"
			ref="corporaSection"
			class="relative z-20 text-primary h-screen overflow-hidden"
		>
			<div class="h-full flex flex-col justify-center pt-12">
				<div class="container w-full">
					<!-- Header -->
					<div class="mb-10">
						<span class="text-sm uppercase tracking-[0.25em] text-livi-brand">
							Sammlung erkunden
						</span>

						<h2 class="text-5xl md:text-7xl font-medium mt-4 tracking-tight">
							Gesprächskorpora<span class="text-livi-brand">.</span>
						</h2>

						<div class="flex justify-between items-end mt-5">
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
					<div
						class="flex gap-5 overflow-x-auto overflow-y-hidden pb-3"
						@wheel="handleKorporaWheel"
					>
						<article
							v-for="corpus in corpora"
							:key="corpus.number"
							class="group relative flex-none w-[80vw] md:w-[42vw] lg:w-[32vw] h-[min(390px,48vh)] rounded-2xl p-6 md:p-7 flex flex-col justify-between border border-livi-border transition-all duration-500 hover:bg-livi-surface-hover"
						>
							<div>
								<div class="flex justify-between items-center gap-3">
									<span class="text-xs tracking-widest text-livi-brand">
										KORPUS / {{ corpus.number }}
									</span>

									<span class="text-xs px-3 py-1.5 rounded-full bg-livi-brand text-white">
										{{ corpus.access }}
									</span>
								</div>

								<h3 class="text-3xl md:text-4xl font-medium mt-5">
									{{ corpus.title }}
								</h3>

								<p class="text-sm text-livi-neutral-300 mt-3 leading-relaxed">
									{{ corpus.description }}
								</p>
							</div>

							<!-- Metadata -->
							<div class="border-t border-primary/15 pt-4 mt-5">
								<div class="flex flex-wrap gap-2">
									<span
										class="inline-flex items-center gap-1.5 text-xs px-3 py-2 rounded-lg bg-primary/5 text-livi-neutral-300"
									>
										<ClockIcon class="size-4" />
										{{ corpus.duration }}
									</span>

									<span
										class="inline-flex items-center gap-1.5 text-xs px-3 py-2 rounded-lg bg-primary/5 text-livi-neutral-300"
									>
										<UserIcon class="size-4" />
										{{ corpus.participants }}
									</span>
								</div>

								<div class="flex justify-between items-center mt-5">
									<span class="text-sm text-livi-neutral-300"> Gesprächskorpus </span>

									<span
										class="text-2xl text-livi-brand transition-transform group-hover:translate-x-2"
									>
										↗
									</span>
								</div>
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
