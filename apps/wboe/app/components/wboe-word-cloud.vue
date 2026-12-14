<script setup lang="ts">
import fiduzFontUrl from "~/assets/fonts/fiduz-bold.woff2?url";

// Keep a single font face across SSR and hydration, and avoid swapping a late font into visible words.
useHead({
	link: [
		{
			rel: "preload",
			as: "font",
			type: "font/woff2",
			href: fiduzFontUrl,
			crossorigin: "anonymous",
		},
	],
	style: [
		{
			key: "wboe-fiduz-font-face",
			textContent: `@font-face {
				font-family: Fiduz;
				font-style: normal;
				font-weight: 800;
				font-display: optional;
				src: url("${fiduzFontUrl}") format("woff2");
			}`,
		},
	],
});

// Article detail pages are currently served by the legacy WBÖ frontend.
const articleBaseUrl = "https://wboe.lapis-online.at/articles/";
const { data: cloud, refresh } = await useFetch("/api/word-cloud");
const visit = ref(0);

useEventListener("pageshow", async (event) => {
	if (event.persisted) {
		await refresh();
		visit.value++;
	}
});
</script>

<template>
	<section
		v-if="cloud"
		:aria-label="$t('LandingPage.word-cloud-title')"
		class="mx-auto max-w-6xl px-5 text-center"
	>
		<div :key="visit" class="word-cloud" lang="de">
			<a
				v-for="(word, index) in cloud.words"
				:key="word.lemma"
				:href="articleBaseUrl + word.article"
				:style="{
					'--wide-x': `${word.wide.x}%`,
					'--wide-y': `${word.wide.y}%`,
					'--wide-size': word.wide.size,
					'--narrow-x': `${word.narrow.x}%`,
					'--narrow-y': `${word.narrow.y}%`,
					'--narrow-size': word.narrow.size,
					'--word-order': index,
				}"
				class="word-cloud-link"
			>
				<span class="word-cloud-text">{{ word.lemma }}</span>
			</a>
		</div>

		<p class="word-cloud-count mt-4 sm:mt-6">
			{{ $t("LandingPage.word-cloud-count", { count: cloud.count }) }}
		</p>
	</section>
</template>

<style scoped>
.word-cloud {
	container-type: inline-size;
	position: relative;
	aspect-ratio: 960 / 380;
}

.word-cloud-link {
	position: absolute;
	top: var(--wide-y);
	left: var(--wide-x);
	color: rgb(59 137 160);
	font-weight: 800;
	font-size: calc(var(--wide-size) * 1cqw);
	font-family: Fiduz, Arial, sans-serif;
	line-height: 1;
	white-space: nowrap;
	opacity: 60%;
	transform: translate(-50%, -50%) rotate(-45deg);
}

.word-cloud-link:hover,
.word-cloud-link:focus-visible {
	opacity: 100%;
}

.word-cloud-link:focus-visible {
	outline: 2px solid currentColor;
	outline-offset: 3px;
}

.word-cloud-text {
	display: block;
}

.word-cloud-count {
	color: rgb(158 158 158);
}

:global(.dark .word-cloud-link) {
	color: rgb(164 199 211);
}

@media (width < 40rem) {
	.word-cloud {
		aspect-ratio: 400 / 390;
	}

	.word-cloud-link {
		top: var(--narrow-y);
		left: var(--narrow-x);
		font-size: calc(var(--narrow-size) * 1cqw);
	}
}

@media (prefers-reduced-motion: no-preference) {
	.word-cloud-text {
		--word-delay: calc(var(--word-order) * 32ms);

		animation: word-cloud-reveal 360ms ease-out var(--word-delay) backwards;
	}

	.word-cloud-link:is(:hover, :focus-visible) .word-cloud-text {
		--reveal-opacity: 100%;
	}
}

@keyframes word-cloud-reveal {
	from {
		opacity: var(--reveal-opacity, 0%);
	}
}
</style>
