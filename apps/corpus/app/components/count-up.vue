<script lang="ts" setup>
const props = defineProps<{
	value: number | null;
	duration?: number;
	format?: (value: number) => string;
}>();

const { count, elementRef } = useCountUp(() => props.value, props.duration ?? 1000);
const displayCount = computed(() => {
	const value = count.value;
	return value === null ? "–" : (props.format?.(value) ?? value);
});
</script>

<template>
	<span ref="elementRef">{{ displayCount }}</span>
</template>
