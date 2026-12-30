export type ArticlePart =
	| string
	| {
			children: ArticlePart[];
			style?: string;
			id?: string;
			help?: string;
			link?: {
				type: "collection" | "article" | "place" | "bibliography" | "anchor";
				value: string;
			};
	  };

export type SectionName =
	| "verbreitung"
	| "lautung"
	| "etymologie"
	| "bedeutung"
	| "wortbildung"
	| "redewendungen";

export interface ArticleSection {
	name: SectionName;
	content: ArticlePart[];
	overview?: ArticlePart[];
}

export interface DictionaryArticle {
	xml: string;
	kind: "Vollartikel" | "Grundlagenartikel" | "Belegartikel" | "retro";
	lemmas: { title: string; collection?: string; id?: string }[];
	grammar: ArticlePart[];
	sections: ArticleSection[];
	body: ArticlePart[];
	author: string;
	initials: string;
	published: string;
	noteAuthor: string;
	noteInitials?: string;
	citeNote?: boolean;
	volume?: string;
	page?: string;
}
