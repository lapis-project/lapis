type Headword = [lemma: string, article: string];

interface Point {
	x: number;
	y: number;
	along: number;
	across: number;
}

interface PlacedWord extends Point {
	halfWidth: number;
	halfHeight: number;
	fontSize: number;
	reach: number;
}

// Fiduz Bold advance widths in thousandths of an em. Decomposed accents share the base width.
const capitals = [
	689, 637, 696, 720, 586, 569, 723, 724, 294, 566, 696, 577, 942, 718, 784, 604, 784, 641, 569,
	679, 718, 682, 1068, 702, 658, 608,
];
const lowercase = [
	539, 557, 484, 556, 541, 399, 551, 552, 235, 250, 541, 245, 842, 547, 557, 552, 552, 373, 464,
	404, 547, 545, 836, 537, 545, 516,
];
const otherWidths: Record<string, number> = { ß: 616, "-": 469, " ": 310 };

function measureHeadword(lemma: string) {
	let width = 0;
	for (const char of lemma.normalize("NFD").replace(/\p{M}/gu, "")) {
		const code = char.charCodeAt(0);
		width += capitals[code - 65] ?? lowercase[code - 97] ?? otherWidths[char] ?? 1000;
	}
	return width / 1000;
}

function createPlot(width: number, height: number, minSize: number, maxSize: number) {
	const points: Point[] = [];
	for (let y = 0; y < height; y += 8) {
		for (let x = 0; x < width; x += 8) {
			points.push({ x, y, along: (x - y) * Math.SQRT1_2, across: (x + y) * Math.SQRT1_2 });
		}
	}

	const distance = ({ x, y }: Point) => (x / width - 0.5) ** 2 + (y / height - 0.5) ** 2;
	points.sort((a, b) => distance(a) - distance(b));
	return { width, height, minSize, maxSize, points };
}

// Match the canvas aspect ratios in the homepage component.
const desktopPlot = createPlot(960, 380, 23, 73);
const mobilePlot = createPlot(400, 390, 14, 43);

const roundPosition = (value: number) => Number(value.toFixed(2));

function placeWord(
	plot: ReturnType<typeof createPlot>,
	placed: PlacedWord[],
	widthInEm: number,
	weight: number,
): PlacedWord {
	let fontSize = plot.minSize + weight * (plot.maxSize - plot.minSize);

	// In the tilted coordinate system, word bounds are ordinary non-overlapping rectangles.
	for (;;) {
		const halfWidth = (widthInEm * fontSize * 1.05) / 2 + 2;
		const halfHeight = (fontSize * 1.05) / 2 + 2;
		const reach = (halfWidth + halfHeight) * Math.SQRT1_2;
		const point = plot.points.find(({ x, y, along, across }) => {
			return (
				x >= reach &&
				y >= reach &&
				x <= plot.width - reach &&
				y <= plot.height - reach &&
				placed.every(
					(word) =>
						Math.abs(word.along - along) >= word.halfWidth + halfWidth ||
						Math.abs(word.across - across) >= word.halfHeight + halfHeight,
				)
			);
		});
		if (point) return { ...point, halfWidth, halfHeight, fontSize, reach };
		fontSize *= 0.9;
	}
}

function pack(words: { advance: number; weight: number }[], plot: ReturnType<typeof createPlot>) {
	const placed: PlacedWord[] = [];
	for (const { advance, weight } of words) {
		placed.push(placeWord(plot, placed, advance, weight));
	}

	const left = Math.min(...placed.map(({ x, reach }) => x - reach));
	const right = Math.max(...placed.map(({ x, reach }) => x + reach));
	const top = Math.min(...placed.map(({ y, reach }) => y - reach));
	const bottom = Math.max(...placed.map(({ y, reach }) => y + reach));
	const scale = Math.min(plot.width / (right - left), plot.height / (bottom - top));
	return placed.map(({ x, y, fontSize }) => ({
		x: roundPosition(50 + ((x - (left + right) / 2) * scale * 100) / plot.width),
		y: roundPosition(50 + ((y - (top + bottom) / 2) * scale * 100) / plot.height),
		size: roundPosition((fontSize * scale * 100) / plot.width),
	}));
}

export function layoutWordCloud(headwords: Headword[]) {
	const words = headwords
		.map(([lemma, article]) => ({
			lemma,
			article,
			advance: measureHeadword(lemma),
			weight: Math.random(),
		}))
		.toSorted((a, b) => b.weight - a.weight);
	const desktop = pack(words, desktopPlot);
	const mobile = pack(words, mobilePlot);

	return words.flatMap(({ lemma, article }, index) => {
		const wide = desktop[index];
		const narrow = mobile[index];
		return wide && narrow ? [{ lemma, article, wide, narrow }] : [];
	});
}
