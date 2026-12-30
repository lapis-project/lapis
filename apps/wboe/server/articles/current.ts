import { ElementType, DomUtils } from "htmlparser2";

import type { ArticlePart, ArticleSection, DictionaryArticle } from "../../shared/types/article.ts";
import { regions } from "./regions.ts";
import { elements, joinParts, linked, text, type TeiElement, type TeiNode } from "./tei.ts";

const variants: Record<string, string> = {
	diminutive: "Diminutiv",
	movierung: "",
	shortform: "Kurzform",
	kurzform: "Kurzform",
	"diminuiertes kurzwort": "diminuiertes Kurzwort",
	kurzwort: "Kurzwort",
	"diminuierte kurzform": "diminuierte Kurzform",
	nebenform: "Nebenform",
};

function grammar(group: TeiElement) {
	const parts: string[] = [];
	for (const item of elements(group)) {
		const value = text(item);
		if (!value) continue;
		if (item.attribs.type === "gender" || item.name === "iType") {
			const previous = DomUtils.prevElementSibling(item);
			if (previous && previous.name === item.name && previous.attribs.type === item.attribs.type) {
				parts.push(`${parts.pop()?.slice(0, -1)}, ${value})`);
			} else parts.push(`(${value})`);
		} else parts.push(item.attribs.type === "number" ? `(${value})` : value);
	}
	return parts.join(" ");
}

function topMatter(entry: TeiElement): ArticlePart[] {
	const parts: ArticlePart[] = elements(entry, "gramGrp").map((group) => ({
		style: "line",
		children: [grammar(group)],
	}));
	const forms = elements(entry, "form", "variant");
	for (const [type, label] of Object.entries(variants)) {
		const items = forms.filter((form) => form.attribs.subtype === type);
		if (!items.length) continue;
		const rows = items.map((item, index): ArticlePart => {
			const children: ArticlePart[] = [
				{ style: "italic", children: [elements(item, "orth").map(text).join(", ")] },
			];
			const group = elements(item, "gramGrp")[0];
			const next = items[index + 1];
			if (
				group &&
				!(type === "diminutive" && next && text(group) === text(elements(next, "gramGrp")[0]))
			) {
				const details = [label, ...elements(group).map(text)].filter(Boolean);
				if (details.length) children.push(` (${details.join(", ")})`);
			}
			return { id: item.attribs["xml:id"], children };
		});
		parts.push({
			style: "line",
			children: joinParts(rows, ", ", type === "diminutive" ? " und " : ", "),
		});
	}
	return parts;
}

function senseLabel(index: number, level: number) {
	if (level === 0) {
		let roman = "";
		for (const [value, glyph] of [
			[1000, "M"],
			[900, "CM"],
			[500, "D"],
			[400, "CD"],
			[100, "C"],
			[90, "XC"],
			[50, "L"],
			[40, "XL"],
			[10, "X"],
			[9, "IX"],
			[5, "V"],
			[4, "IV"],
			[1, "I"],
		] as const) {
			roman += glyph.repeat(Math.floor(index / value));
			index %= value;
		}
		return roman + ".";
	}
	if (level === 1) return index + ".";
	const alphabet = level === 2 ? "abcdefghijklmnopqrstuvwxyz" : "αβγδεζηθικλμνξοπρστυφχψω";
	let label = "";
	while (index > 0) {
		index--;
		label = alphabet[index % alphabet.length] + label;
		index = Math.floor(index / alphabet.length);
	}
	return label + ")";
}

function place(node: TeiElement): ArticlePart {
	const { ref, type } = node.attribs;
	const sigle = ref?.split("#p")[1];
	if (!sigle) return text(node);
	// In the printed compound list an additional region is omitted.
	let region: string | undefined;
	if (type === "gemeinde" || type === "kleinregion") {
		region = regions[sigle.replace(/[a-z].*$/u, "")];
		for (let parent = node.parent; parent?.type === ElementType.Tag; parent = parent.parent) {
			if (
				parent.name === "re" &&
				elements(parent, "form").some((form) => form.attribs.subtype === "compound")
			) {
				region = undefined;
				break;
			}
		}
	}
	return {
		link: { type: "place", value: sigle },
		children: [text(node) + (region ? ", " + region : "")],
	};
}

function is(node: TeiNode | undefined, name: string, type?: string) {
	return (
		node?.type === ElementType.Tag && node.name === name && (!type || node.attribs.type === type)
	);
}

// The WBÖ editor stores many adjacent words without whitespace. Insert separators
// from the TEI context, retaining punctuation and hyphenated phonetic forms.
function separator(parent: TeiElement, previous: TeiNode, node: TeiNode) {
	if (is(node, "ptr")) return " ";
	if (is(node, "citedRange")) return ": ";
	if (is(previous, "usg", "geo") && is(node, "usg", "geo"))
		return parent.name === "form" ? ", " : "; ";
	if (is(previous, "ref", "bibl") && (is(node, "ref", "bibl") || is(node, "usg", "geo")))
		return "; ";
	if (
		(is(previous, "ref") && is(node, "ref")) ||
		(is(previous, "pron") && is(node, "pron")) ||
		(is(previous, "form") && is(node, "form"))
	)
		return ", ";
	if (is(node, "quote") && parent.attribs.type === "example") return " ";
	if (/^[.,;:)\]}>]/u.test(text(node)) || /[([{<]$/u.test(text(previous))) return "";
	if (
		((is(node, "c") || node.type === ElementType.Text) && text(node).startsWith("-")) ||
		text(previous).endsWith("-")
	)
		return "";
	return " ";
}

function childrenOf(parent: TeiElement, level = 0): ArticlePart[] {
	const nodes = parent.children.filter(
		(node) =>
			node.type === ElementType.Tag ||
			((node.type === ElementType.Text || node.type === ElementType.CDATA) && text(node)),
	);
	const parts: ArticlePart[] = [];
	const senses = elements(parent, "sense");
	let index = 0;
	for (const [i, node] of nodes.entries()) {
		const prev = nodes[i - 1];
		const next = nodes[i + 1];
		if (prev) parts.push(separator(parent, prev, node));
		if (node.type !== ElementType.Tag) {
			parts.push(text(node));
			continue;
		}
		const {
			name,
			attribs: { type },
		} = node;
		if (name === "sense") {
			const numbered = senses.length > 1;
			// A compound wraps the numbered senses in one extra <sense>.
			const wrapper =
				parent.name === "re" &&
				elements(parent, "form").some((form) => form.attribs.subtype === "compound");
			const content = childrenOf(node, wrapper ? level : level + 1);
			if (numbered) content.unshift({ style: "number", children: [senseLabel(++index, level)] });
			parts.push({
				style: numbered ? "numbered" : undefined,
				id: node.attribs["xml:id"],
				children: content,
			});
		} else if (name === "usg" && type === "geo") {
			const bracket = parent.name === "form" || parent.name === "cit";
			if (bracket && !is(prev, "usg", "geo") && !is(prev, "ref", "bibl")) parts.push("(");
			parts.push(...joinParts(elements(node, "placeName").map(place), ", "));
			if (bracket && !is(next, "usg", "geo")) parts.push(")");
		} else if (name === "gramGrp") {
			parts.push(grammar(node));
		} else if (name === "ptr") {
			if (type === "collection") parts.push(linked(node, []));
		} else if (name === "ref" && type === "bibl") {
			const grouped = parent.name !== "xr" && parent.attribs.type !== "translation";
			if (grouped && !is(prev, "ref", "bibl")) parts.push("(");
			parts.push(linked(node, childrenOf(node)));
			if (grouped && !is(next, "ref", "bibl") && !(parent.name === "cit" && is(next, "usg", "geo")))
				parts.push(")");
		} else if (name === "ref" || name === "oRef") {
			parts.push(linked(node, [{ style: "italic", children: childrenOf(node) }]));
		} else if (name === "def") {
			const translation = parent.attribs.type === "translation";
			const quote = type !== "umschreibung" && !translation ? "'" : "";
			parts.push({
				style: translation ? "italic" : "definition",
				children: [quote, ...childrenOf(node), quote],
			});
			if (translation && next) parts.push(";");
		} else if (name === "quote" && parent.attribs.type === "example") {
			parts.push("– ", { style: "italic", children: childrenOf(node) });
		} else if (
			(name === "cit" && type === "translation") ||
			(name === "date" && type === "accessed")
		) {
			parts.push("[", ...childrenOf(node), "]");
		} else if (
			name === "xr" &&
			!type &&
			(parent.name === "note" || elements(node, "ref", "bibl").length)
		) {
			parts.push("(", ...childrenOf(node), ")");
		} else if (["orth", "pron", "c", "q", "pRef"].includes(name)) {
			parts.push({ style: "italic", children: childrenOf(node) });
		} else if (name === "form" && node.attribs.subtype === "MWE" && prev) {
			parts.push({ style: "new-line", children: childrenOf(node) });
		} else if (name === "re") {
			parts.push({ style: "line", children: childrenOf(node) });
		} else {
			parts.push(...childrenOf(node, level));
		}
	}
	return parts;
}

export function renderCurrent(
	entry: TeiElement,
	kind: DictionaryArticle["kind"],
	noteAuthor: string,
) {
	const grammar = topMatter(entry);
	const sections: ArticleSection[] = [];
	const body: ArticlePart[] = [];
	if (kind === "Belegartikel") {
		const note = elements(entry, "note", "collection")[0];
		for (const node of note?.children ?? []) {
			if (node.type === ElementType.Tag)
				body.push(node.name === "ref" ? linked(node, [text(node)]) : text(node));
			else if (node.type === ElementType.Text || node.type === ElementType.CDATA)
				body.push(DomUtils.textContent(node));
		}
		return { grammar, body, sections, noteAuthor: "" };
	}
	const basic = kind === "Grundlagenartikel";
	const senses = elements(entry, "sense");
	const meanings: ArticlePart[] = senses.map((sense) => ({
		style: basic ? "definition" : "line",
		children: childrenOf(sense),
	}));
	const places = elements(entry, "usg", "geo").map((usage) => ({
		children: joinParts(elements(usage, "placeName").map(place), ", "),
	}));
	if (!basic && places.length)
		sections.push({ name: "verbreitung", content: joinParts(places, "; ") });
	if (basic && meanings.length) sections.push({ name: "bedeutung", content: meanings });

	const notes = elements(entry, "note", "kommentar");
	const overview = notes.map((node) => ({ style: "line", children: childrenOf(node) }));
	const noteLength = notes.map(text).join(" ").length;
	const dialects = elements(entry, "form", "dialect").filter((node) => !node.attribs.subtype);
	if (dialects.length || noteLength >= 20) {
		sections.push({
			name: "lautung",
			overview: noteLength >= 20 ? overview : undefined,
			content: joinParts(
				dialects.map((node) => ({ children: childrenOf(node) })),
				"; ",
			),
		});
	}
	const etymology = elements(entry, "etym");
	if (etymology.length)
		sections.push({ name: "etymologie", content: etymology.flatMap((node) => childrenOf(node)) });
	if (!basic && meanings.length) sections.push({ name: "bedeutung", content: meanings });
	for (const name of ["wortbildung", "redewendungen"] as const) {
		const content = elements(entry, "re")
			.filter((node) => {
				const idiom =
					node.attribs.type === "redewendung" ||
					elements(node, "form").some((form) => form.attribs.subtype === "MWE");
				return name === "redewendungen" ? idiom : !idiom;
			})
			.map((node) => ({ style: "line", children: childrenOf(node) }));
		if (content.length) sections.push({ name, content });
	}
	return {
		grammar,
		body,
		sections,
		noteAuthor,
		noteInitials: notes[0]?.attribs.resp?.slice(1),
		citeNote: notes[0] && DomUtils.getOuterHTML(notes[0]).length > 100,
	};
}
