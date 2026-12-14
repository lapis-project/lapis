export function getDbScanIdentifiers(facsimiles: string, imageService: string) {
	const service = URL.canParse(imageService) ? new URL(imageService) : undefined;
	const servicePath = service ? `${service.pathname.replace(/\/+$/u, "")}/` : "";
	const identifiers = new Set<string>();
	const absolute = /^https?:\/\//iu;

	for (const token of facsimiles.trim().split(/\s+/u)) {
		try {
			let identifier = absolute.test(token) ? token : decodeURIComponent(token);
			if (absolute.test(identifier)) {
				const scan = new URL(identifier);
				if (
					!service ||
					scan.origin !== service.origin ||
					!scan.pathname.startsWith(servicePath) ||
					scan.username ||
					scan.password ||
					scan.search ||
					scan.hash
				)
					continue;

				// Stored IIIF image URLs include a rendition. The viewer sets its own size.
				const imagePath = scan.pathname.slice(servicePath.length);
				identifier = decodeURIComponent(
					imagePath.replace(/\/full\/[^/]+\/0\/default\.[a-z]+$/iu, ""),
				);
			}
			const segments = identifier.replace(/^\/+/, "").split("/");
			if (segments.some((segment) => !segment || segment === "." || segment === "..")) continue;
			identifiers.add(segments.map(encodeURIComponent).join("/"));
		} catch {
			// Ignore malformed references and keep any other scans on the record available.
		}
	}

	return [...identifiers];
}
