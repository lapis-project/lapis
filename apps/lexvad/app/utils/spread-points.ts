const METRES_PER_DEGREE = 111_320;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));

export interface StackedPoint {
	/** Longitude and latitude. */
	coordinates: [number, number];
	/** Points of the same place end up next to each other in this order. */
	order: number;
}

export interface SpreadPoints {
	coordinates: Array<[number, number]>;
	/** How many places had more than one point. */
	stacks: number;
}

/**
 * Moves points that share their coordinates onto a disc around them, so that each one can be seen.
 * They are laid out like the seeds of a sunflower, about `spacing` metres from their neighbours,
 * and sorted by `order` around the centre, so that points of the same order form a slice.
 */
export function spreadStacked(points: Array<StackedPoint>, spacing: number): SpreadPoints {
	const stacks = new Map<string, Array<number>>();
	points.forEach(({ coordinates }, index) => {
		const key = coordinates.join(",");
		const stack = stacks.get(key);
		if (stack) stack.push(index);
		else stacks.set(key, [index]);
	});

	const coordinates = points.map((point) => point.coordinates);
	// In a sunflower pattern, neighbours are about √π times this apart.
	const step = spacing / Math.sqrt(Math.PI);
	let stacked = 0;
	stacks.forEach((members) => {
		if (members.length < 2) return;
		stacked++;
		const [longitude, latitude] = points[members[0]!]!.coordinates;
		const metresPerLongitude = METRES_PER_DEGREE * Math.cos((latitude * Math.PI) / 180);
		const offsets = members
			.map((_, seed) => {
				const radius = step * Math.sqrt(seed + 0.5);
				const angle = seed * GOLDEN_ANGLE;
				return { x: radius * Math.cos(angle), y: radius * Math.sin(angle) };
			})
			.toSorted((a, b) => Math.atan2(a.y, a.x) - Math.atan2(b.y, b.x));
		members
			.toSorted((a, b) => points[a]!.order - points[b]!.order)
			.forEach((member, index) => {
				const { x, y } = offsets[index]!;
				coordinates[member] = [
					longitude + x / metresPerLongitude,
					latitude + y / METRES_PER_DEGREE,
				];
			});
	});
	return { coordinates, stacks: stacked };
}
