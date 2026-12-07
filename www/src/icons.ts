import type { Html } from "effect/ui/html"
import { sx } from "../../src/Sx.ts"
import type { Style } from "../../src/Sx.ts"

const paths = {
	arrow: "M5 12h14m-6-6 6 6-6 6",
	diagonal: "M7 17 17 7M7 7h10v10",
	search: "m21 21-4.35-4.35M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z",
	sun: "M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0Z",
	moon: "M20.99 13.22A9 9 0 1 1 10.78 3 7 7 0 0 0 21 13.22Z",
	plus: "M12 5v14M5 12h14",
	activity: "M3 12h4l3-7 4 14 3-7h4",
	table: "M4 6h16v12H4zm0 4h16m-11 0v8",
	form: "M6 4h12v16H6zm3 5h6m-6 4h6m-6 4h4",
	shield: "M12 22s7-3.5 7-11V5l-7-3-7 3v6c0 7.5 7 11 7 11Zm-3-10 2 2 4-4",
	check: "m5 12 4 4L19 6",
	desktop: "M4 5h16v12H4zm4 16h8m-4-4v4",
	mobile: "M8 3h8a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm3 14h2",
	refresh: "M20 11a8 8 0 1 0-2.1 5.4M20 4v7h-7",
	menu: "M4 7h16M4 12h16M4 17h16",
	close: "M6 6l12 12M18 6 6 18",
	copy: "M9 9V5.5A1.5 1.5 0 0 1 10.5 4h8A1.5 1.5 0 0 1 20 5.5v8a1.5 1.5 0 0 1-1.5 1.5H15M5.5 9h8A1.5 1.5 0 0 1 15 10.5v8a1.5 1.5 0 0 1-1.5 1.5h-8A1.5 1.5 0 0 1 4 18.5v-8A1.5 1.5 0 0 1 5.5 9Z",
	left: "m15 18-6-6 6-6",
	right: "m9 18 6-6-6-6",
	down: "m6 9 6 6 6-6",
	github: "M9 19c-4.3 1.4-4.3-2.5-6-3m12 5v-3.5c0-1 .1-1.4-.5-2 2.8-.3 5.5-1.4 5.5-6a4.6 4.6 0 0 0-1.3-3.2 4.2 4.2 0 0 0-.1-3.2s-1.1-.3-3.5 1.3a12.3 12.3 0 0 0-6.2 0C6.5 2.8 5.4 3.1 5.4 3.1a4.2 4.2 0 0 0-.1 3.2A4.6 4.6 0 0 0 4 9.5c0 4.6 2.7 5.7 5.5 6-.6.6-.6 1.2-.5 2V21",
	file: "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5Zm0 0v5h5",
	undo: "M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11",
	redo: "m15 14 5-5-5-5m5 5H9.5a5.5 5.5 0 0 0 0 11H13",
	download: "M12 4v11m-5-5 5 5 5-5M5 20h14",
	link: "M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7",
	sparkle: "M12 3v4m0 10v4M3 12h4m10 0h4M5.6 5.6l2.8 2.8m7.2 7.2 2.8 2.8m0-12.8-2.8 2.8m-7.2 7.2-2.8 2.8",
} as const

export const Icon = <M>(h: Html.H<M>, name: keyof typeof paths, size = 16, style?: Style) =>
	h.svg.attrs({
		viewBox: "0 0 24 24", width: String(size), height: String(size), fill: "none",
		stroke: "currentColor", "stroke-width": "1.65", "stroke-linecap": "round",
		"stroke-linejoin": "round", "aria-hidden": "true",
		...(style === undefined ? {} : sx(style)),
	}).children(h.path.attr("d", paths[name]))
