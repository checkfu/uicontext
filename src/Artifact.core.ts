// Artifact's core, on any host: each kind's mark, drawn on a 16-pixel grid with a 1.5 stroke (a
// page, a slide, a grid, bars), so a card in the browser and a row on a phone draw the same one.

const PAGE = "M4 1.75h5.5l2.75 2.75v9.75H4z M9.5 1.75V4.5h2.75"
const kindPaths: ReadonlyMap<string, string> = new Map([
	["document", `${PAGE} M6 8h4 M6 10.5h4`],
	["page", "M2.25 2.75h11.5v10.5H2.25z M2.25 5.75h11.5 M4.25 4.25h.01 M5.75 4.25h.01 M4.75 8.25h6.5 M4.75 10.5h4"],
	["report", `${PAGE} M6.25 12V10 M8 12V8 M9.75 12V9`],
	["file", PAGE],
	["deck", "M2 2.75h12v8.5H2z M8 11.25v2.5 M5.5 13.75h5"],
	["spreadsheet", "M2.25 2.75h11.5v10.5H2.25z M2.25 6.25h11.5 M2.25 9.75h11.5 M6.25 2.75v10.5"],
	["model", "M8 1.75l5.5 3v6.5l-5.5 3-5.5-3v-6.5z M2.5 4.75l5.5 3 5.5-3 M8 7.75v6.5"],
	["chart", "M2.5 13.25h11 M4.75 10.75V8 M8 10.75V4.5 M11.25 10.75V6.5"],
	["dashboard", "M2.5 2.5h4.5v6H2.5z M9 2.5h4.5v3.5H9z M9 8h4.5v5.5H9z M2.5 10.5h4.5v3H2.5z"],
	["image", "M2.25 2.75h11.5v10.5H2.25z M10.75 6a1 1 0 1 1-2 0 1 1 0 0 1 2 0z M2.5 11.5l3.5-3.75 3 3 1.75-1.5 2.75 2.25"],
	["video", "M2.25 3.25h11.5v9.5H2.25z M6.75 6v4l3.5-2z"],
	["pull-request", "M6 4a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0z M6 12a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0z M13 12a1.5 1.5 0 1 1-3 0 1.5 1.5 0 0 1 3 0z M4.5 5.5v5 M11.5 10.5v-4a2 2 0 0 0-2-2H8 M9.5 3 8 4.5 9.5 6"],
	["code", "M5.5 4.5 2 8l3.5 3.5 M10.5 4.5 14 8l-3.5 3.5"],
	["app", "M2.5 2.5h11v11h-11z M2.5 5.5h11"],
])

/** The mark for an artifact's kind; a plain page for a kind it doesn't know. */
export const artifactKindPath = (kind: string): string => kindPaths.get(kind) ?? PAGE
