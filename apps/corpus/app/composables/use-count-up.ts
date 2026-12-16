export function useCountUp(targetValue: MaybeRefOrGetter<number | null>, duration = 1000) {
	const count = ref<number | null>(null);
	const elementRef = ref<HTMLElement | null>(null);
	const reducedMotion = usePreferredReducedMotion();
	const isVisible = useElementVisibility(elementRef, {
		threshold: 0.5,
		once: true,
	});

	watchEffect((onCleanup) => {
		const target = toValue(targetValue);
		if (target === null || !isVisible.value || reducedMotion.value === "reduce" || duration <= 0) {
			count.value = target;
			return;
		}

		count.value = 0;

		let startTime: number | undefined;
		let frame = requestAnimationFrame(function updateCount(timestamp) {
			startTime ??= timestamp;
			const progress = Math.min((timestamp - startTime) / duration, 1);
			const easedProgress = progress * (2 - progress);
			count.value = Math.floor(easedProgress * target);
			if (progress < 1) frame = requestAnimationFrame(updateCount);
		});

		onCleanup(() => cancelAnimationFrame(frame));
	});

	return { count, elementRef };
}
