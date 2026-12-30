import { ElementType, DomUtils, parseDocument } from "htmlparser2";

import type { DictionaryArticle } from "../../shared/types/article.ts";
import { renderCurrent } from "./current.ts";
import { renderRetro } from "./retro.ts";
import { collectionId, elements, text } from "./tei.ts";

const retroAuthors: Record<string, string> = {
	"A.E.": "Etz, Albrecht",
	"E.G.": "Groschopf, Elisabeth",
	"E.K.": "Kranzmayer, Eberhard",
	"E.Kü.": "Kühn, Erika",
	"E.S.": "Schuster, Elisabeth",
	"G.L.": "Lipold, Günter",
	"H.T.": "Tatzreiter, Herbert",
	"I.G.": "Geyer, Ingeborg",
	"I.M.": "Marschall, Ingrid",
	"I.S.": "Schönhuber, Ingeborg",
	"M.H.": "Hornung, Maria",
	"W.B.": "Bauer, Werner",
	"W.S.": "Schabus, Wilfried",
};

export function parseArticle(xml: string, retro: boolean): DictionaryArticle | null {
	const doc = parseDocument(xml, { xmlMode: true });
	const header = DomUtils.getElementsByTagName("teiHeader", doc)[0];
	const entry = DomUtils.getElementsByTagName("entry", doc)[0];
	if (!entry || !header) throw new Error("Missing WBÖ article or header");

	const changes = DomUtils.getElementsByTagName("listChange", header).flatMap((list) =>
		elements(list, "change"),
	);
	if (
		!retro &&
		!changes.some(({ attribs }) => ["finished", "proofed", "retro"].includes(attribs.status ?? ""))
	)
		return null;

	const lemmas = elements(entry, "form", "lemma").map((form) => ({
		title: elements(form, "orth").map(text).join(", "),
		id: form.attribs["xml:id"],
		collection: collectionId(elements(form, "ptr", "collection")[0]?.attribs.target),
	}));
	if (!lemmas.length) throw new Error("Missing WBÖ headword");

	if (retro) {
		const pageBreak = elements(entry, "pb")[0]?.attribs.n;
		const [, volume, page] = pageBreak?.match(/WBÖ\s+(\d+),\s*(\d+)/iu) ?? [];
		const authors = DomUtils.getElementsByTagName("respons", entry).find(
			({ attribs }) => attribs.locus === "name value",
		)?.attribs.resp;
		const grammar = elements(entry, "gramGrp").flatMap((group) =>
			["pos", "gender"].flatMap((type) =>
				elements(group, "gram", type).map((gram) => ({ style: "line", children: [text(gram)] })),
			),
		);
		return {
			xml,
			lemmas,
			grammar,
			kind: "retro",
			volume,
			page,
			sections: [],
			author:
				authors
					?.split(",")
					.map((name) => retroAuthors[name.trim()] ?? name.trim())
					.join("/") ?? "",
			initials: volume
				? `WBÖ Band ${volume}, S. ${page}`
				: text(DomUtils.getElementsByTagName("title", header)[0]),
			body: renderRetro(entry, volume),
			published: "",
			noteAuthor: "",
		};
	}

	const parser = doc.children.find(
		(node) => node.type === ElementType.Directive && node.name === "?parser",
	);
	const version =
		parser?.type === ElementType.Directive
			? parser.data.match(/\bsubversion\s*=\s*["']([^"']+)["']/iu)?.[1]?.trim()
			: undefined;
	const note = elements(entry, "note", "collection")[0];
	const isBeleg =
		version === "Belegartikel" ||
		(!version &&
			note &&
			elements(entry).every(
				(item) => item === note || item.name === "form" || item.name === "gramGrp",
			));
	const kind = isBeleg ? "Belegartikel" : version === "Grundlagenartikel" ? version : "Vollartikel";
	const names = DomUtils.getElementsByTagName("name", header);
	const editor = names.find(({ attribs }) => attribs.ref);
	const initials = editor?.attribs.ref?.replace(/^#/u, "") ?? "";
	const published =
		xml
			.match(/\d{4}-\d{2}-\d{2}/gu)
			?.toSorted()
			.at(-1) ?? "";
	const noteId = elements(entry, "note", "kommentar")[0]?.attribs.resp?.slice(1);
	const noteAuthor = noteId ? text(names.find(({ attribs }) => attribs["xml:id"] === noteId)) : "";
	return {
		xml,
		kind,
		lemmas,
		published,
		initials: initials === "PhS" ? "PS" : initials,
		author: text(editor),
		...renderCurrent(entry, kind, noteAuthor),
	};
}
