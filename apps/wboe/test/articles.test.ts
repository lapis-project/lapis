import assert from "node:assert/strict";
import { test } from "node:test";

import { parseArticle } from "../server/articles/parse.ts";
import type { ArticlePart } from "../shared/types/article.ts";
import {
	articleMatches,
	articlePath,
	articleSearchKey,
	articleSortKey,
} from "../shared/utils/articles.ts";

function tei(content: string, version = "") {
	return `<?parser version="0.9.4" subversion="${version}"?>
	<TEI xmlns="http://www.tei-c.org/ns/1.0">
		<teiHeader>
			<fileDesc><titleStmt>
				<respStmt><name ref="#PhS">Philipp Stöckle</name></respStmt>
				<respStmt><name xml:id="FF">Fabian Fleißner</name></respStmt>
			</titleStmt></fileDesc>
			<revisionDesc><listChange>
				<change status="proofed" when="2020-10-05"/>
				<change status="draft" when="2018-09-01"/>
			</listChange></revisionDesc>
		</teiHeader>
		<text><body><entry>
			<form type="lemma" xml:id="Fabel"><orth>Fabel</orth><ptr type="collection" target="/collections-wboe.xml#c359"/></form>
			<gramGrp><gram type="pos">Substantiv</gram><gram type="gender">Femininum</gram></gramGrp>
			${content}
		</entry></body></text>
	</TEI>`;
}

function plain(parts: ArticlePart[]): string {
	return parts.map((part) => (typeof part === "string" ? part : plain(part.children))).join("");
}

await test("headwords retain German umlauts, remove optional affixes and encode volume fragments once", () => {
	assert.equal(articleSortKey("(Ge-)Fȧckach"), "Fackach");
	assert.equal(articleSortKey("(ge)deicht(e)"), "deicht");
	assert.equal(articleSortKey("†Äpfel"), "Äpfel");
	assert.equal(articlePath("lieferung1-2#Abend_1"), "/articles/lieferung1-2%23Abend_1");
	assert.equal(articlePath("Fleiß"), "/articles/Flei%C3%9F");
	const matches = articleMatches(
		{
			id: "Apfel",
			lemma: "Apfel",
			initials: "Ap",
			title: "Apfel",
			retro: false,
			compounds: ["Äp-felbaum", "Birne"],
			references: ["Ápfel"],
		},
		articleSearchKey("apfel"),
	);
	assert.deepEqual(matches, {
		lemmas: ["Apfel"],
		compounds: ["Äp-felbaum"],
		references: ["Ápfel"],
	});
});

await test("current articles preserve mixed content, pronunciation, nesting and links", () => {
	const xml = tei(`
		<usg type="geo"><placeName ref="/geodata-wboe.xml#p1A">STir.</placeName></usg>
		<note type="kommentar" resp="#FF">Neben <c>a</c>-Verdumpfung auch <xr><ref>ƒo̩wl̥</ref></xr>.</note>
		<form type="dialect"><pron>vå̄fl</pron><usg type="geo"><placeName type="gemeinde" ref="#p2.2c03">Trebesing</placeName></usg></form>
		<etym><cit type="etymon"><lang>lat.</lang><form><orth>fābula</orth></form><def>Rede</def></cit>
		<ref type="bibl" target="#Kluge2011"><lbl>vgl.</lbl>Kluge 2011<citedRange>270</citedRange></ref></etym>
		<sense><sense><def>Geschichte</def><ptr type="collection" target="/collections-wboe.xml#c360"/></sense>
			<sense><sense><def>Sage</def></sense><sense><ref target="fahren.xml#fahren">fahren</ref></sense></sense>
		</sense>
		<re><form subtype="compound"><orth>Fabeltier</orth></form><sense><sense><def>Tier</def></sense><sense><def>Wesen</def></sense></sense></re>
		<re type="redewendung"><form subtype="MWE"><orth>eine Fabel</orth></form></re>`);
	const article = parseArticle(xml, false)!;
	assert.equal(article.xml, xml);
	assert.equal(article.kind, "Vollartikel");
	assert.equal(article.initials, "PS");
	assert.equal(article.noteAuthor, "Fabian Fleißner");
	assert.equal(article.published, "2020-10-05");
	assert.equal(article.lemmas[0]?.collection, "359");
	assert.equal(plain(article.grammar), "Substantiv (Femininum)");
	assert.deepEqual(
		article.sections.map(({ name }) => name),
		["verbreitung", "lautung", "etymologie", "bedeutung", "wortbildung", "redewendungen"],
	);
	const [, pronunciation, etymology, meanings, compounds] = article.sections;
	assert.equal(plain(pronunciation.overview!), "Neben a-Verdumpfung auch (ƒo̩wl̥).");
	assert.equal(plain(pronunciation.content), "vå̄fl (Trebesing, MKtn.)");
	assert.equal(plain(etymology.content), "lat. fābula 'Rede' (vgl. Kluge 2011: 270)");
	assert.match(plain(meanings.content), /I\..*II\.1\..*2\./u);
	assert.match(plain(compounds.content), /I\..*II\./u);
	for (const [type, value] of [
		["place", "2.2c03"],
		["collection", "360"],
		["bibliography", "Kluge2011"],
		["article", "fahren"],
	]) {
		assert.ok(JSON.stringify(article.sections).includes(JSON.stringify({ type, value })));
	}
});

await test("basic articles lead with the short meaning", () => {
	const article = parseArticle(
		tei("<etym>lat.</etym><sense>Erzählung &amp; Sage</sense>", "Grundlagenartikel"),
		false,
	)!;
	assert.deepEqual(
		article.sections.map(({ name }) => name),
		["bedeutung", "etymologie"],
	);
	assert.equal(plain(article.sections[0].content), "Erzählung & Sage");
});

await test("collection-only articles keep inline references with or without the parser directive", () => {
	for (const version of ["Belegartikel", ""]) {
		const article = parseArticle(
			tei(
				'<note type="collection">Siehe <ref target="collections-wboe.xml#c123">Belege</ref> hier.</note>',
				version,
			),
			false,
		)!;
		assert.equal(article.kind, "Belegartikel");
		assert.equal(plain(article.body), "Siehe Belege hier.");
		assert.deepEqual(article.body[1], {
			link: { type: "collection", value: "123" },
			children: ["Belege"],
		});
		assert.deepEqual(article.sections, []);
	}
});

await test("digitised entries preserve print metadata, headings, numbering and volume 5 line breaks", () => {
	const article = parseArticle(
		tei(`
		<note>Angabe.</note><etym>mhd. <q>fabel</q>, lat.</etym>
		<lbl type="header">Belegauswahl (Lautung)</lbl>
		<sense n="1."><usg>Text<lb/>Wort</usg></sense>
		<respons locus="name value" resp="E.K., A.E."/><pb n="WBÖ 5, 409." facs="lieferung35.pdf#page=7"/>`),
		true,
	)!;
	assert.equal(article.initials, "WBÖ Band 5, S. 409");
	assert.equal(article.author, "Kranzmayer, Eberhard/Etz, Albrecht");
	assert.match(plain(article.body), /Etymologie mhd\. fabel, lat\. Lautung1\. Text Wort/u);
	assert.ok(JSON.stringify(article.body).includes('"style":"break"'));
	assert.ok(!plain(article.body).includes("Fabel"));
});

await test("withhold unpublished articles and reject non-TEI responses", () => {
	assert.equal(
		parseArticle(tei("<sense>Entwurf</sense>").replace("proofed", "draft"), false),
		null,
	);
	assert.throws(() => parseArticle("<html>Unavailable</html>", false));
});
