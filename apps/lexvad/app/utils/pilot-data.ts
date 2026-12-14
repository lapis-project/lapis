import pilotVariables from "@/assets/data/DWA_Pilot_Variablen.json";
import { type DataEntry, locateEntry } from "@/utils/dataset";
import { createRandom } from "@/utils/random";

export const PILOT_DATASET_ID = "dwa-pilot";

function shiftEntry(entry: DataEntry, dLong: number, dLat: number): DataEntry {
	return {
		...entry,
		Latitude: String(Number(entry.Latitude) + dLat),
		Longitude: String(Number(entry.Longitude) + dLong),
	};
}

function hashString(value: string) {
	let hash = 0;
	for (const char of value) hash = (Math.imul(hash, 31) + char.charCodeAt(0)) | 0;
	return hash;
}

export function isPilotCopy({ iddoc, Id }: DataEntry) {
	return Id !== String(iddoc);
}

export const pilotEntries = (pilotVariables as Array<DataEntry>)
	.flatMap((entry) => {
		const random = createRandom(hashString(`${entry.Latitude},${entry.Longitude}`));
		const id = String(entry.iddoc);
		return [
			{ ...entry, Id: id },
			...Array.from({ length: 15 }, (_, copy) => ({
				...shiftEntry(entry, 0.5 * (random() - 0.5), 0.5 * (random() - 0.5)),
				Id: `${id}-${String(copy + 1)}`,
			})),
		];
	})
	.map((entry) => locateEntry(entry))
	.filter((entry) => entry.region !== undefined);
