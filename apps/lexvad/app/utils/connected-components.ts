import type { QuestionnairePair } from "@/utils/questionnaire-similarity";

type Link = Pick<QuestionnairePair, "source" | "target">;

/** Questionnaires that are linked directly or through others, largest group first. */
export function connectedComponents(count: number, links: Array<Link>): Array<Array<number>> {
	const parents = Array.from({ length: count }, (_, index) => index);
	function root(index: number) {
		let current = index;
		while (parents[current] !== current) {
			parents[current] = parents[parents[current]!]!;
			current = parents[current]!;
		}
		return current;
	}
	links.forEach(({ source, target }) => {
		parents[root(source)] = root(target);
	});

	const groups = new Map<number, Array<number>>();
	parents.forEach((_, index) => {
		const key = root(index);
		groups.set(key, [...(groups.get(key) ?? []), index]);
	});
	return [...groups.values()]
		.filter((group) => group.length > 1)
		.toSorted((a, b) => b.length - a.length);
}
