export default defineNuxtConfig({
	$meta: {
		name: "ui",
	},

	vite: {
		ssr: {
			// Let Node load the UMD bundle so its CommonJS require calls work.
			external: ["vuedraggable"],
		},
	},
});
