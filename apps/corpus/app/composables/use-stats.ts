import type { InferResponseType } from "hono/client";

export const useStatistics = (
	projectId: MaybeRefOrGetter<number> = 1,
	buckets: number[] = [30, 50, 100],
) => {
	const { apiClient } = useApiClient();
	const env = useRuntimeConfig();

	const getStatistics = apiClient.stat.$get;

	type Statistics = InferResponseType<typeof getStatistics, 200>;

	return useFetch<Statistics>("stat", {
		baseURL: env.public.apiBaseUrl,
		method: "GET",
		credentials: "include",
		key: `statistics-${toValue(projectId)}`,
		server: false,
		immediate: false,
		timeout: 15_000,
		query: computed(() => ({
			projectId: toValue(projectId),
			buckets: JSON.stringify(buckets),
		})),
	});
};
