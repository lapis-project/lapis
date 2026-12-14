import { isSpecialLexeme } from "@/utils/dataset";

/** Whether the analysis views leave out answers such as "Sonstige" or "keine Angabe". */
export function useNonAnswers() {
	const ignoreNonAnswers = useState("ignore-non-answers", () => true);

	function isIgnored(variant: string) {
		return ignoreNonAnswers.value && isSpecialLexeme(variant);
	}

	function withoutNonAnswers(variants: Array<string>) {
		return variants.filter((variant) => !isIgnored(variant));
	}

	return { ignoreNonAnswers, isIgnored, withoutNonAnswers };
}
