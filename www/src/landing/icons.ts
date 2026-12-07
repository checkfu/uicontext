import type { Html } from "effect/ui/html"
import { sx } from "../../../src/Sx.ts"
import type { Style } from "../../../src/Sx.ts"

// One glyph per app on the landing page, drawn on the site icons' 24px grid and stroke.
const paths = {
	tasks: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm-4-9 3 3 5-6",
	chat: "M4 5h16v11H9l-5 4V5Zm4 5h8m-8 3h5",
	brain: "M5 4h10l4 4v12H5V4Zm9 0v5h5M8 13h8m-8 3h6",
	flow: "M4 5h6v5H4zm10 9h6v5h-6zM7 10v3a2 2 0 0 0 2 2h5",
	sparkle: "M12 3c.6 4.3 4.7 8.4 9 9-4.3.6-8.4 4.7-9 9-.6-4.3-4.7-8.4-9-9 4.3-.6 8.4-4.7 9-9Z",
	work: "M4 8h16v11H4zm5 0V5h6v3M4 13h16",
	code: "m9 8-4 4 4 4m6-8 4 4-4 4",
	bot: "M6 8h12a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2Zm6 0V4m-3 9v1m6-1v1",
	pen: "m4 20 4-1 11-11-3-3L5 16l-1 4Zm10-13 3 3",
	shapes: "M4 4h7v7H4zm13 0a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7ZM7.5 14 11 20H4l3.5-6Zm6.5 1h6v5h-6z",
	dashboard: "M4 4h16v16H4zm4 12v-4m4 4V8m4 8v-6",
	people: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Zm-6 9a6 6 0 0 1 12 0m1-9a3 3 0 1 0 0-6m2 15h3a5 5 0 0 0-4-5",
	chart: "M4 4v16h16M7 15l4-4 3 3 5-6",
	mail: "M4 6h16v12H4zm0 0 8 7 8-7",
	calendar: "M5 5h14v15H5zm0 5h14M9 3v4m6-4v4",
	help: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm-2.5-11.5a2.5 2.5 0 1 1 3.3 2.4c-.5.2-.8.6-.8 1.1v.5m0 3v.01",
	bag: "M6 8h12l-1 12H7L6 8Zm3 0V6a3 3 0 0 1 6 0v2",
	grid: "M4 4h16v16H4zm0 6h16M4 15h16M10 4v16",
	assistant: "M12 21a9 9 0 1 0-8-4.9L3 21l4.9-1A9 9 0 0 0 12 21Zm-4-9h.01M12 12h.01M16 12h.01",
} as const

export type AppIconName = keyof typeof paths

export const AppIcon = <M>(h: Html.H<M>, name: AppIconName, size = 16, style?: Style) =>
	h.svg.attrs({
		viewBox: "0 0 24 24", width: String(size), height: String(size), fill: "none",
		stroke: "currentColor", "stroke-width": "1.65", "stroke-linecap": "round",
		"stroke-linejoin": "round", "aria-hidden": "true",
		...(style === undefined ? {} : sx(style)),
	}).children(h.path.attr("d", paths[name]))
