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
					duration: 1.2,
					smoothWheel: true,
					wheelMultiplier: 1,
					touchMultiplier: 2,
					anchors: true,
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
