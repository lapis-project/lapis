import { ElementType, DomUtils, type parseDocument } from "htmlparser2";

import type { ArticlePart } from "../../shared/types/article.ts";

export type TeiElement = ReturnType<typeof DomUtils.getElementsByTagName>[number];
export type TeiNode = ReturnType<typeof parseDocument>["children"][number];

export function elements(parent: TeiElement, name?: string, type?: string) {
	return parent.children.filter(
		(node): node is TeiElement =>
			node.type === ElementType.Tag &&
			(!name || node.name === name) &&
			(!type || node.attribs.type === type),
	);
}

export function text(node?: TeiNode) {
	return node ? DomUtils.textContent(node).trim().replace(/\s+/gu, " ") : "";
}

export function collectionId(target?: string) {
	return target?.trim().match(/^\/?collections-wboe\.xml#c([1-9]\d*)$/u)?.[1];
}

export function linked(node: TeiElement, children: ArticlePart[]): ArticlePart {
	const { target, type } = node.attribs;
	const collection = collectionId(target);
	if (collection) return { link: { type: "collection", value: collection }, children };
	if (target?.startsWith("#")) {
		return {
			link: { type: type === "bibl" ? "bibliography" : "anchor", value: target.slice(1) },
			children,
		};
	}
	const file = target?.match(/^(?:\.\.\/|\.\/|\/)?([^/#]+)\.xml(?:#(.*))?$/u);
	if (file?.[1]) {
		const value = file[1] + (file[1].startsWith("lieferung") && file[2] ? "#" + file[2] : "");
		return { link: { type: "article", value }, children };
	}
	return { children };
}

export function joinParts(parts: ArticlePart[], separator: string, last = separator) {
	return parts.flatMap((part, index) =>
		index ? [index === parts.length - 1 ? last : separator, part] : [part],
	);
}
