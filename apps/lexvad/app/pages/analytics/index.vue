<script lang="ts" setup>
definePageMeta({
	redirect: (to) => ({ path: `${to.path.replace(/\/$/, "")}/sankey`, query: to.query }),
});
</script>

<template>
	<div></div>
</template>
