export interface ArticleSummary {
	id: string;
	title: string;
	lemma: string;
	retro: boolean;
	initials: string;
	compounds: string[];
	references: string[];
}

export function articlePath(id: string) {
	return `/articles/${encodeURIComponent(id)}`;
}

// WBÖ sorts optional prefixes and diacritics separately from German umlauts.
export function articleSortKey(title: string) {
	return title
		.normalize("NFC")
		.replace(/\([^()]*\)/gu, "")
		.replace(/[^äöüÄÖÜß]+/gu, (part) => part.normalize("NFKD"))
		.replace(/[\p{M}\p{Lm}*<>;%†⚠()[\]"'–-]/gu, "")
		.trim();
}

export function articleSearchKey(text: string) {
	return text
		.toLowerCase()
		.normalize("NFD")
		.replace(/[^\p{L}\p{N}]/gu, "");
}

export function articleMatches(article: ArticleSummary, term: string) {
	const matches = (word: string) => articleSearchKey(word).includes(term);
	return {
		lemmas: [article.lemma].filter(matches),
		compounds: article.compounds.filter(matches),
		references: article.references.filter(matches),
	};
}
