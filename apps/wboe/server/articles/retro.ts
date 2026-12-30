import { ElementType } from "htmlparser2";

import type { ArticlePart } from "../../shared/types/article.ts";
import { text, type TeiElement } from "./tei.ts";

// Headings vary between the five printed volumes.
function headingHelp(title: string) {
	const label = title
		.toLowerCase()
		.replace(/[().:,]/gu, "")
		.trim();
	if (/^(urk|histor|hist |ältere spr|schreibungen in späterer zeit|belege in ält)/u.test(label))
		return "urkundlich-retro";
	if (/bestimmungswort|als bestw/u.test(label)) return "lemma-bestimmungswort-retro";
	if (/kompos|trikomposs/u.test(label)) return "wortbildungen-komposita-retro";
	if (/ableitung|abtlg/u.test(label)) return "wortbildungen-ableitungen-retro";
	if (label.startsWith("syn")) return "synonyme-retro";
	if (/rede|\braa\b/u.test(label)) return "redensarten-retro";
	if (label.includes("lautung")) return "lautung-retro";
	if (label === "bedeutung") return "bedeutung-retro";
	return undefined;
}

export function renderRetro(entry: TeiElement, volume?: string) {
	let intro = true;
	let previous = "";

	function render(parent: TeiElement): ArticlePart[] {
		const parts: ArticlePart[] = [];
		for (const node of parent.children) {
			if (node.type === ElementType.Text || node.type === ElementType.CDATA) {
				const value = text(node);
				if (!value) continue;
				const sourceSpace =
					volume === "5" && node.type === ElementType.Text && /^\s/u.test(node.data);
				if (!/^[,.;:)\]}\p{No}]/u.test(value) && (sourceSpace || !/[([{]$/u.test(previous)))
					parts.push(" ");
				parts.push(value === "Belegauswahl (Lautung)" ? "Lautung" : value);
				previous = value;
				continue;
			}
			if (node.type !== ElementType.Tag) continue;
			const {
				name,
				attribs: { type, subtype, n, opt },
			} = node;
			if (
				name === "pb" ||
				name === "respons" ||
				name === "ptr" ||
				(parent === entry && name === "form" && type === "lemma") ||
				(parent.name === "gramGrp" &&
					parent.parent === entry &&
					name === "gram" &&
					(type === "pos" || type === "gender"))
			)
				continue;
			if (name === "lb") {
				if (volume === "5") parts.push({ style: "break", children: [] });
				continue;
			}
			const classes: string[] = [];
			let help: string | undefined;
			if (name === "etym" && parent === entry) {
				parts.push({
					style: intro ? "heading first" : "heading",
					help: "etymologie-retro",
					children: ["Etymologie"],
				});
				intro = false;
			}
			if (name === "note" && parent === entry && intro) {
				help = "artikel-einleitung-retro";
				intro = false;
			}
			if (type === "header") {
				classes.push("heading");
				help = headingHelp(text(node));
				intro = false;
			}
			if (name === "re" || name === "note" || (name === "etym" && parent === entry))
				classes.push("line");
			if (name === "note") classes.push("intro");
			if (
				(name === "sense" && parent.name === "sense") ||
				(name === "def" && parent.name === "sense" && !parent.attribs.n && volume !== "2")
			)
				classes.push("line");
			if (
				(name === "form" && parent.attribs.n) ||
				(parent.name === "form" &&
					parent.parent === entry &&
					(name === "usg" || type === "diminutive"))
			)
				classes.push("line");
			if (
				(name === "usg" && parent.name === "sense" && parent.attribs.n) ||
				(name === "def" && parent.name === "re")
			)
				classes.push("spaced");
			if (type === "bibl" || opt === "true") classes.push("normal-spacing");
			if (
				["q", "pRef", "quote", "orth"].includes(name) ||
				subtype === "compound" ||
				(["2", "4", "5"].includes(volume ?? "") &&
					(name === "m" || name === "c" || (name === "ref" && parent.attribs.type === "synonym")))
			)
				classes.push("italic");
			if (
				subtype === "compound" &&
				volume !== "2" &&
				!parts.length &&
				!/^[,.;:]/u.test(text(node.next ?? undefined))
			)
				classes.push("compound");
			const children: ArticlePart[] = [];
			if (n) {
				if (name === "sense" || (name === "form" && (volume === "2" || volume === "5")))
					classes.push("numbered");
				children.push({ style: "number", children: [n] });
			}
			children.push(...render(node));
			if (name === "pc") children.push(" ");
			if (name === "def" && parent.name === "re" && previous.endsWith(","))
				children.push({ style: "break", children: [] });
			if (classes.length || help) parts.push({ style: classes.join(" "), children, help });
			else parts.push(...children);
		}
		return parts;
	}
	return render(entry);
}
