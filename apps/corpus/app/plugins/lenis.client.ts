import "lenis/dist/lenis.css";

import Lenis from "lenis";

export default defineNuxtPlugin(() => {
	let lenis: Lenis | null = null;

	return {
		provide: {
			initLenis: () => {
				if (lenis) return lenis;

				lenis = new Lenis({
					autoRaf: true,

					orientation: "vertical",
					gestureOrientation: "vertical",

					duration: 1.2,
					smoothWheel: true,
					wheelMultiplier: 1,
					touchMultiplier: 2,

					anchors: true,
					allowNestedScroll: "smooth",
				});

				return lenis;
			},

			destroyLenis: () => {
				lenis?.destroy();
				lenis = null;
			},
		},
	};
});
