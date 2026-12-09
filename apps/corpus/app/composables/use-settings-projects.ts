import type { APIFilter } from "@/types/api";

export function useSettingsProjectsFilter() {
	const env = useRuntimeConfig();

	const response = ref<APIFilter | null>(null);
	const status = ref<"pending" | "success" | "error">("pending");
	const load = async () => {
		try {
			const { data, error } = await useFetch<APIFilter>(`/corpus/filters`, {
				baseURL: env.public.apiBaseUrl,
				method: "GET",
				credentials: "include",
			});

			if (error.value) {
				status.value = "error";
				console.error("Error loading transcripts:", error.value);
				return;
			}

			// oxlint-disable-next-line eslint/no-console -- Useful development output
			console.log("backend filter", data.value);

			response.value = data.value as APIFilter;
			status.value = "success";
		} catch (err) {
			console.error(err);
			status.value = "error";
		}
	};

	void load();

	const isPending = computed(() => status.value === "pending");
	const hasError = computed(() => status.value === "error");

	return {
		response,
		isPending,
		hasError,
	};
}
