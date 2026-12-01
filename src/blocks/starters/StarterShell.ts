import type { Html } from "@effect/ui/html"
import type { View } from "@effect/ui"
import * as stylex from "@stylexjs/stylex"
import { sx } from "../../Sx.ts"
import { color, font, motion, radius, shadow, space } from "../../tokens.stylex.ts"

const narrow = "@container (max-width: 700px)"
export const starter = stylex.create({
	root: { containerType: "inline-size", color: color.fg, backgroundColor: color.app, minWidth: 0 },
	frame: { display: "grid", gridTemplateColumns: { default: "13rem minmax(0, 1fr)", [narrow]: "minmax(0, 1fr)" }, minHeight: 540 },
	side: { display: "flex", flexDirection: "column", gap: space.lg, minWidth: 0, padding: space.lg,
		borderInlineEndWidth: { default: 1, [narrow]: 0 }, borderInlineEndStyle: "solid", borderInlineEndColor: color.line,
		borderBlockEndWidth: { default: 0, [narrow]: 1 }, borderBlockEndStyle: "solid", borderBlockEndColor: color.line },
	brand: { display: "flex", alignItems: "center", gap: space.md, fontSize: font.base, fontWeight: 600, letterSpacing: "-0.01em", paddingInline: space.sm, minHeight: 32 },
	mark: { display: "grid", placeItems: "center", flexShrink: 0, width: 24, height: 24, borderRadius: radius.sm, color: color.accentFg, backgroundColor: color.accent, fontSize: font.xs, fontWeight: 600 },
	ink: {},
	violet: {},
	pine: {},
	nav: { display: "flex", flexDirection: { default: "column", [narrow]: "row" }, flexWrap: "wrap", gap: space.xxs },
	navLabel: { display: { default: "block", [narrow]: "none" }, color: color.faint, fontSize: font.xs, fontWeight: 500, paddingInline: space.md, paddingTop: space.xs },
	navButton: { display: "flex", alignItems: "center", gap: space.md, minWidth: 0, minHeight: 32, textAlign: "start", overflowWrap: "anywhere", borderWidth: 0, borderRadius: radius.md,
		paddingInline: space.md, backgroundColor: { default: "transparent", ":hover": color.hover }, color: { default: color.muted, ":hover": color.fg }, fontFamily: "inherit", fontSize: font.sm, fontWeight: 500, cursor: "pointer",
		transitionProperty: "background-color, color", transitionDuration: motion.fast, transitionTimingFunction: motion.ease },
	navActive: { backgroundColor: { default: color.selected, ":hover": color.selected }, color: color.fg },
	navCount: { marginInlineStart: "auto", fontSize: font.xs, fontVariantNumeric: "tabular-nums", color: color.faint },
	// a segmented toggle: the chosen option is a lifted chip on a quiet track
	segmented: { display: "inline-flex", alignItems: "center", gap: space.xxs, padding: 3, borderRadius: radius.md, backgroundColor: color.raised, boxShadow: `inset 0 0 0 1px ${color.line}` },
	segment: { display: "inline-flex", alignItems: "center", gap: space.sm, height: 26, paddingInline: space.md, borderWidth: 0, borderRadius: radius.sm,
		backgroundColor: "transparent", color: { default: color.muted, ":hover": color.fg }, fontFamily: "inherit", fontSize: font.sm, fontWeight: 500, cursor: "pointer",
		transitionProperty: "background-color, color, box-shadow", transitionDuration: motion.fast, transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` }, outlineOffset: 1 },
	segmentOn: { backgroundColor: color.panel, color: color.fg, boxShadow: `${shadow.sm}, 0 0 0 1px ${color.line}` },
	sideFooter: { display: { default: "flex", [narrow]: "none" }, alignItems: "center", gap: space.sm, marginTop: "auto", color: color.muted, fontSize: font.sm, padding: space.sm },
	main: { display: "flex", flexDirection: "column", minWidth: 0, backgroundColor: color.panel },
	bar: { display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: space.md, minHeight: 51, padding: `${space.sm} ${space.xl}`,
		borderBottomWidth: 1, borderBottomStyle: "solid", borderBottomColor: color.line },
	trail: { display: "flex", alignItems: "center", gap: space.sm, color: color.muted, fontSize: font.sm },
	trailCurrent: { color: color.fg, fontWeight: 500 },
	body: { flexGrow: 1, minWidth: 0, minHeight: 0, display: "flex", flexDirection: "column" },
	heading: { display: "flex", flexWrap: "wrap", alignItems: "end", justifyContent: "space-between", gap: space.md, padding: `${space.xl} ${space.xl} ${space.md}` },
	title: { fontSize: font.xl, lineHeight: 1.2, fontWeight: 600, letterSpacing: "-0.01em", margin: 0 },
	hint: { color: color.muted, fontSize: font.sm, margin: 0, lineHeight: 1.55 },
	row: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm, minWidth: 0 },
	tools: { display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: space.md, padding: `${space.sm} ${space.xl}`,
		borderBottomWidth: 1, borderBottomStyle: "solid", borderBottomColor: color.line },
	pill: { display: "inline-flex", alignItems: "center", gap: space.xs, height: 20, borderRadius: radius.full, paddingInline: space.md, fontSize: font.xs, fontWeight: 500, whiteSpace: "nowrap", color: color.muted, backgroundColor: color.selected },
	// toolbar controls sit at the 32px control height, next to the segmented toggles
	control: { minBlockSize: 32, blockSize: 32, paddingBlock: 0, fontSize: font.sm },
	search: { width: "min(100%, 13rem)", minWidth: 0 },
	select: { width: "9.5rem", maxWidth: "100%" },
	stage: { height: 380, minWidth: 0, overflow: "hidden", position: "relative" },
	tall: { height: 426 },
	modal: { display: "grid", gap: space.xl },
})

const icons = {
	issues: "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01",
	board: "M4 5h5v14H4zm5 0h11v14H9m6-14v14",
	person: "M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z",
	check: "m5 12 4 4L19 6",
	plus: "M12 5v14M5 12h14",
	pulse: "M3 12h4l3-7 4 14 3-7h4",
	flow: "M9 3h6v6H9zm-6 12h6v6H3zm12 0h6v6h-6zM12 9v3M6 15v-3h12v3",
	grid: "M3 4h18v16H3zm0 5h18m-18 5h18M10 4v16",
	building: "M5 21V5l14-2v18M3 21h18M9 8h1m4 0h1m-6 4h1m4 0h1m-6 4h1m4 0h1",
	clock: "M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM12 6v6l4 2",
	branch: "M6 8v8m0-8a2 2 0 1 0 0-4 2 2 0 0 0 0 4Zm0 8a2 2 0 1 0 0 4 2 2 0 0 0 0-4ZM18 8v1a6 6 0 0 1-6 6H6m12-7a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z",
	chat: "M4 5h16v11H9l-5 4V5Zm4 4h8m-8 3h5",
	sun: "M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2m-17.1 7.1 1.4-1.4M17.7 6.3l1.4-1.4M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0Z",
} as const
export type StarterIconName = keyof typeof icons
export const StarterIcon = <M>(h: Html.H<M>, name: StarterIconName, size = 15) => h.svg.attrs({
	width: String(size), height: String(size), viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "1.65",
	"stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true",
}).children(h.path.attr("d", icons[name]))

export const StarterLink = <M>(h: Html.H<M>, options: {
	readonly id: string; readonly label: string; readonly icon: StarterIconName; readonly active: boolean; readonly select: M; readonly count?: number | undefined;
}) => h.button.key(options.id).attrs({ type: "button", "aria-pressed": String(options.active), ...sx(starter.navButton, options.active && starter.navActive) })
	.on("click", options.select).children(StarterIcon(h, options.icon), options.label,
		options.count !== undefined && h.span.attrs(sx(starter.navCount)).children(String(options.count)))

export const StarterShell = <M, R>(h: Html.H<M>, options: {
	readonly name: string; readonly breadcrumb: string; readonly current: string; readonly tone: "ink" | "violet" | "pine";
	readonly navLabel?: string;
	readonly nav: View.Children<M, never>; readonly actions?: View.Children<M, never>; readonly children: View.Children<M, R>;
}) => h.section.attrs({ "aria-label": `${options.name} workspace`, ...sx(starter.root) }).children(
	h.div.attrs(sx(starter.frame)).children(
		h.aside.attrs(sx(starter.side)).children(
			h.div.attrs(sx(starter.brand)).children(h.span.attrs({ "aria-hidden": "true", ...sx(starter.mark, starter[options.tone]) }).children(options.name[0]), options.name),
			h.span.attrs(sx(starter.navLabel)).children(options.navLabel ?? "Workspace"),
			h.nav.attrs({ "aria-label": options.navLabel ?? `${options.name} views`, ...sx(starter.nav) }).children(options.nav),
			h.div.attrs(sx(starter.sideFooter)).children(StarterIcon(h, "person"), "Maya Chen"),
		),
		h.div.attrs(sx(starter.main)).children(
			h.header.attrs(sx(starter.bar)).children(
				h.div.attrs(sx(starter.trail)).children(options.breadcrumb, h.span.attr("aria-hidden", "true").children("/"), h.span.attrs(sx(starter.trailCurrent)).children(options.current)),
				h.div.attrs(sx(starter.row)).children(options.actions),
			),
			h.div.attrs(sx(starter.body)).children(options.children),
		),
	),
)
