import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { contrastLevel, contrastRatio, formatContrast } from "./contrast.ts"
import { type Style, sx } from "./Sx.ts"
import { specPlot } from "./themeSpec.stylex.ts"
import { scheme } from "./themes.stylex.ts"
import type { ThemeValues, TypeRoleName } from "./themeValues.ts"
import { typeRoleNames } from "./themeValues.ts"
import { color, corner, density, elevation, family, icon, motion, signal, space, stroke, typography, weight, leading } from "./tokens.stylex.ts"
import { labels, localeSource } from "./Locale.ts"
import { themeSpecLabels } from "./locale/en/themeSpec.ts"

const { t } = labels(themeSpecLabels)

// ThemeSpec: a design language on one sheet, in nine sections: surfaces and ink with their contrast,
// the type scale, the language's signature piece, elevation, geometry and density, icons, and
// motion. Everything comes from the theme: the colors, sizes and curve are its CSS variables, and the
// numbers printed beside them are its values, so a sheet can't disagree with the theme it shows.
//
//   ThemeSpec(h, { values: themeValues.midnight, mode: "dark", theme: midnight, signature: ThemeSignature(h, { props: { signature: "command-menu" } }) })
//
// Pass the theme's StyleX themes in `theme`, or leave it out and set the variables on an ancestor (a
// theme editor writes them as custom properties). Newsreader, Space Grotesk and Space Mono load from
// the app's own @font-face rules, as Inter and JetBrains Mono do.

export type Mode = "light" | "dark"

export { contrastLevel, contrastRatio, formatContrast } from "./contrast.ts"

// ---- curves ------------------------------------------------------------------------------------------

/** The four control points of a `cubic-bezier()`, or a plain ease-out when the value isn't one. */
export const bezierOf = (curve: string): readonly [number, number, number, number] => {
	const points = /^cubic-bezier\(([^)]+)\)$/u.exec(curve.trim())?.[1]?.split(",").map(Number)
	return points?.length === 4 && points.every(Number.isFinite) ? (points as unknown as [number, number, number, number]) : [0, 0, 0.58, 1]
}

const px = (value: string) => Number.parseFloat(value)
const firstFamily = (stack: string) => stack.split(",")[0]?.trim().replace(/^"|"$/gu, "") ?? stack

/** "24 · 600 · 32 / -0.5": size, weight, line height and tracking, the way a spec sheet prints them. */
export const typeSpec = (role: ThemeValues["typography"][TypeRoleName]) => {
	const line = role.lineHeight.endsWith("px") ? String(px(role.lineHeight)) : role.lineHeight
	const tracking = px(role.tracking) === 0 ? "" : ` / ${px(role.tracking)}`
	return `${px(role.size)} · ${role.weight} · ${line}${tracking}`
}

// ---- styles ------------------------------------------------------------------------------------------


const slide = stylex.keyframes({ "0%": { transform: "translateX(0)" }, "70%, 100%": { transform: "translateX(100%)" } })
const rise = stylex.keyframes({ "0%": { transform: "translateY(100%)" }, "70%, 100%": { transform: "translateY(0)" } })

const text = stylex.create({
	display: { fontFamily: typography.displayFamily, fontSize: typography.displaySize, fontWeight: typography.displayWeight, lineHeight: typography.displayLineHeight, letterSpacing: typography.displayTracking },
	pageTitle: { fontFamily: typography.pageTitleFamily, fontSize: typography.pageTitleSize, fontWeight: typography.pageTitleWeight, lineHeight: typography.pageTitleLineHeight, letterSpacing: typography.pageTitleTracking },
	section: { fontFamily: typography.sectionFamily, fontSize: typography.sectionSize, fontWeight: typography.sectionWeight, lineHeight: typography.sectionLineHeight, letterSpacing: typography.sectionTracking },
	cardTitle: { fontFamily: typography.cardTitleFamily, fontSize: typography.cardTitleSize, fontWeight: typography.cardTitleWeight, lineHeight: typography.cardTitleLineHeight, letterSpacing: typography.cardTitleTracking },
	body: { fontFamily: typography.bodyFamily, fontSize: typography.bodySize, fontWeight: typography.bodyWeight, lineHeight: typography.bodyLineHeight, letterSpacing: typography.bodyTracking },
	control: { fontFamily: typography.controlFamily, fontSize: typography.controlSize, fontWeight: typography.controlWeight, lineHeight: typography.controlLineHeight, letterSpacing: typography.controlTracking },
	meta: { fontFamily: typography.metaFamily, fontSize: typography.metaSize, fontWeight: typography.metaWeight, lineHeight: typography.metaLineHeight, letterSpacing: typography.metaTracking },
	figure: { fontFamily: typography.figureFamily, fontSize: typography.figureSize, fontWeight: typography.figureWeight, lineHeight: typography.figureLineHeight, letterSpacing: typography.figureTracking, fontVariantNumeric: "tabular-nums" },
	code: { fontFamily: typography.codeFamily, fontSize: typography.codeSize, fontWeight: typography.codeWeight, lineHeight: typography.codeLineHeight, letterSpacing: typography.codeTracking },
})

/** A type role's text style, for a signature piece or anything else drawn in a language. */
export const typeStyle = (role: TypeRoleName): Style => text[role]

const styles = stylex.create({
	sheet: {
		display: "grid",
		// a size container has no width of its own: in a row or a centering parent it would collapse
		inlineSize: "100%",
		boxSizing: "border-box",
		gap: space.xl,
		padding: { default: space.xxl, "@media (max-width: 639px)": space.lg },
		containerType: "inline-size",
		backgroundColor: color.app,
		color: color.fg,
		fontFamily: typography.bodyFamily,
		fontSize: typography.bodySize,
		lineHeight: typography.bodyLineHeight,
		minWidth: 0,
	},
	head: { display: "grid", gap: space.sm, maxWidth: "62ch" },
	kicker: { color: color.muted, margin: 0 },
	title: { margin: 0 },
	lede: { margin: 0, color: color.muted },
	grid: {
		display: "grid",
		gap: space.xl,
		gridTemplateColumns: { default: "1fr", "@container (min-width: 880px)": "repeat(2, minmax(0, 1fr))" },
		alignItems: "stretch",
	},
	wide: { gridColumn: { default: null, "@container (min-width: 880px)": "1 / -1" } },
	card: {
		display: "grid",
		gap: space.lg,
		alignContent: "start",
		minWidth: 0,
		padding: { default: space.xl, "@container (max-width: 560px)": space.lg },
		backgroundColor: color.panel,
		borderRadius: corner.card,
		boxShadow: elevation.card,
	},
	cardHead: { display: "flex", alignItems: "baseline", gap: space.md, margin: 0 },
	number: { color: color.muted, fontVariantNumeric: "tabular-nums" },
	muted: { color: color.muted },
	stack: { display: "grid", gap: space.lg, minWidth: 0 },

	// surfaces
	// every swatch spans four shared rows (chip, name, badge, hex), so the labels line up across a row
	swatches: { display: "grid", columnGap: space.md, rowGap: space.lg, gridTemplateColumns: "repeat(auto-fit, minmax(112px, 1fr))" },
	swatchCell: { display: "grid", gridRow: "span 4", gridTemplateRows: "subgrid", rowGap: space.xs, minWidth: 0, alignItems: "start" },
	swatch: { display: "grid", gap: space.xs, minWidth: 0 },
	chip: {
		display: "grid",
		placeItems: "center",
		blockSize: "64px",
		borderRadius: corner.control,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
		fontWeight: weight.semibold,
	},
	chipFill: (fill: string, ink: string) => ({ backgroundColor: fill, color: ink }),
	swatchName: { minWidth: 0 },
	hex: { fontFamily: family.mono, color: color.muted, textTransform: "uppercase" },
	badge: {
		justifySelf: "start",
		paddingInline: space.xs,
		borderRadius: corner.tag,
		fontVariantNumeric: "tabular-nums",
		whiteSpace: "nowrap",
		backgroundColor: color.hover,
		color: color.fg,
	},
	fail: { backgroundColor: "transparent", boxShadow: `inset 0 0 0 1px ${color.muted}` },
	signals: { display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: space.md },
	signal: { blockSize: "28px", borderRadius: corner.tag },

	// type
	families: { display: "grid", gap: space.md, gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))" },
	family: { display: "grid", gap: space.xxs, padding: space.lg, borderRadius: corner.control, backgroundColor: color.hover, minWidth: 0 },
	familySample: { fontSize: "28px", lineHeight: leading.title },
	sans: { fontFamily: family.sans },
	mono: { fontFamily: family.mono },
	serif: { fontFamily: family.serif },
	specimen: { display: "grid", margin: 0, padding: 0, listStyle: "none" },
	specimenRow: {
		display: "grid",
		gridTemplateColumns: { default: "8rem minmax(0, 1fr) auto", "@container (max-width: 560px)": "minmax(0, 1fr) auto" },
		alignItems: "baseline",
		gap: space.lg,
		paddingBlock: space.md,
		borderBlockEnd: `${stroke.hairline} solid ${color.line}`,
		minWidth: 0,
	},
	specimenSample: {
		minWidth: 0,
		overflow: "hidden",
		textOverflow: "ellipsis",
		whiteSpace: "nowrap",
		gridColumn: { default: null, "@container (max-width: 560px)": "1 / -1" },
		gridRow: { default: null, "@container (max-width: 560px)": "2" },
	},
	spec: { fontFamily: family.mono, color: color.muted, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" },
	weights: { display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: space.md },
	weight: { display: "grid", gap: space.xxs, padding: space.md, borderRadius: corner.control, boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}` },
	weightSample: (value: string) => ({ fontWeight: value, fontSize: "20px" }),

	// signature
	signature: { display: "grid", placeItems: "center", minWidth: 0, paddingBlock: space.lg },

	// elevation
	elevations: {
		display: "grid",
		gap: space.xl,
		gridTemplateColumns: { default: "1fr", "@container (min-width: 560px)": "repeat(auto-fit, minmax(140px, 1fr))" },
		padding: space.xl,
		borderRadius: corner.card,
		backgroundColor: color.app,
		backgroundImage: `radial-gradient(circle at 20% 30%, color-mix(in srgb, ${signal.accent} 35%, transparent), transparent 40%), radial-gradient(circle at 80% 70%, color-mix(in srgb, ${signal.info} 30%, transparent), transparent 45%)`,
	},
	level: {
		display: "grid",
		gap: space.xs,
		alignContent: "start",
		minBlockSize: "120px",
		padding: space.lg,
		minWidth: 0,
		backgroundColor: color.panel,
	},
	levelControl: { borderRadius: corner.control, boxShadow: elevation.control },
	levelCard: { borderRadius: corner.card, boxShadow: elevation.card },
	levelRaised: { borderRadius: corner.card, boxShadow: elevation.raised },
	levelMenu: {
		borderRadius: corner.popover,
		boxShadow: elevation.menu,
		backgroundColor: `color-mix(in srgb, ${color.overlay} calc(${elevation.opacity} * 100%), transparent)`,
		backdropFilter: `blur(${elevation.blur})`,
	},
	levelModal: {
		borderRadius: corner.modal,
		boxShadow: elevation.modal,
		backgroundColor: `color-mix(in srgb, ${color.overlay} calc(${elevation.opacity} * 100%), transparent)`,
		backdropFilter: `blur(${elevation.blur})`,
	},
	recipe: { fontFamily: family.mono, fontSize: "11px", lineHeight: leading.body, color: color.muted, overflowWrap: "anywhere" },

	// geometry
	radii: { display: "grid", gap: space.md, gridTemplateColumns: "repeat(auto-fill, minmax(88px, 1fr))" },
	radius: { display: "grid", gap: space.xs, justifyItems: "start" },
	geometry: {
		display: "grid",
		gap: space.xl,
		alignItems: "start",
		minWidth: 0,
		gridTemplateColumns: { default: "minmax(0, 1fr)", "@container (min-width: 880px)": "minmax(0, 1.1fr) minmax(0, 0.8fr) minmax(0, 1.3fr)" },
	},
	radiusOf: (value: string) => ({ borderStartStartRadius: value }),
	radiusShape: {
		inlineSize: "56px",
		blockSize: "40px",
		borderWidth: stroke.control,
		borderStyle: "solid",
		borderColor: color.fg,
		borderInlineEndWidth: 0,
		borderBlockEndWidth: 0,
		backgroundColor: color.hover,
	},
	spacing: { display: "grid", gap: space.xs },
	spacingRow: { display: "grid", gridTemplateColumns: "3rem minmax(0, 1fr)", alignItems: "center", gap: space.md },
	// drawn at four times the step, so the smallest still reads
	// fixed shape: a measure on the sheet, not a piece of the theme
	spacingBar: (width: string) => ({ inlineSize: `calc(${width} * 4)`, blockSize: "10px", borderRadius: "2px", backgroundColor: signal.accent }),
	dimensions: { display: "grid", gap: space.md, gridTemplateColumns: "repeat(auto-fill, minmax(120px, 1fr))" },
	dimension: { display: "grid", gap: space.xxs, padding: space.md, borderRadius: corner.control, backgroundColor: color.hover, minWidth: 0 },
	dimensionValue: { fontVariantNumeric: "tabular-nums" },

	// icons
	icons: { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(72px, 1fr))", gap: space.lg, color: color.fg },
	iconItem: { display: "grid", justifyItems: "center", gap: space.xs, textAlign: "center", minWidth: 0 },
	iconCell: {
		display: "grid",
		placeItems: "center",
		inlineSize: "40px",
		blockSize: "40px",
		borderRadius: corner.control,
		backgroundColor: color.hover,
	},
	icon: { inlineSize: icon.size, blockSize: icon.size, flexShrink: 0, overflow: "visible" },
	iconLine: { strokeWidth: icon.stroke },

	// motion
	motion: { display: "grid", gap: space.lg, gridTemplateColumns: { default: "1fr", "@container (min-width: 560px)": "minmax(0, 1fr) minmax(0, 1fr)" }, alignItems: "center" },
	plot: {
		position: "relative",
		aspectRatio: "200 / 140",
		maxInlineSize: "320px",
		inlineSize: "100%",
		borderRadius: corner.control,
		backgroundColor: color.hover,
		cursor: "default",
		// the resting dot sits past the box, and a springy curve overshoots it: keep both from widening the page
		overflow: "clip",
		overflowClipMargin: "16px",
	},
	plotSvg: { position: "absolute", inset: 0, inlineSize: "100%", blockSize: "100%", overflow: "hidden" },
	curveGuide: { stroke: color.line, strokeWidth: 1, fill: "none" },
	curveLine: { stroke: signal.accent, strokeWidth: 2.5, fill: "none", strokeLinecap: "round" },
	// the dot's box is the plot's unit square: x runs across it at a steady pace, y follows the curve
	dotBox: { position: "absolute", insetInlineStart: "5%", insetBlockStart: "28.5714%", inlineSize: "90%", blockSize: "53.5714%", pointerEvents: "none" },
	dotX: {
		position: "absolute",
		inset: 0,
		animationName: { default: "none", [stylex.when.ancestor(":hover", specPlot)]: { default: "none", "@media (hover: hover) and (pointer: fine)": slide, "@media (prefers-reduced-motion: reduce)": "none" } },
		animationDuration: `calc(${motion.modal} * 6)`,
		animationTimingFunction: "linear",
		animationIterationCount: "infinite",
		transform: { default: "translateX(100%)", [stylex.when.ancestor(":hover", specPlot)]: { default: "translateX(100%)", "@media (hover: hover) and (pointer: fine)": "translateX(0)", "@media (prefers-reduced-motion: reduce)": "translateX(100%)" } },
	},
	dotY: {
		position: "absolute",
		inset: 0,
		animationName: { default: "none", [stylex.when.ancestor(":hover", specPlot)]: { default: "none", "@media (hover: hover) and (pointer: fine)": rise, "@media (prefers-reduced-motion: reduce)": "none" } },
		animationDuration: `calc(${motion.modal} * 6)`,
		animationTimingFunction: motion.easeOut,
		animationIterationCount: "infinite",
	},
	dot: {
		position: "absolute",
		insetInlineStart: "-6px",
		insetBlockStart: "-6px",
		inlineSize: "12px",
		blockSize: "12px",
		borderRadius: "50%",
		backgroundColor: signal.accent,
		boxShadow: `0 0 0 3px ${color.panel}`,
	},
	durations: { display: "grid", gap: space.sm, margin: 0, padding: 0, listStyle: "none" },
	duration: { display: "grid", gridTemplateColumns: "4rem minmax(0, 1fr) 3.5rem", alignItems: "center", gap: space.md },
	// fixed shape: a measure on the sheet, not a piece of the theme
	durationBar: (share: number) => ({ inlineSize: `${Math.round(share * 100)}%`, blockSize: "8px", borderRadius: "4px", backgroundColor: signal.accent }),
	durationValue: { textAlign: "end", fontVariantNumeric: "tabular-nums" },
})

// ---- icons -------------------------------------------------------------------------------------------

/** Eight everyday icons, drawn on a 24 grid with strokes only, so the language's stroke width shows. */
export const specIcons = {
	home: "M3 11l9-7 9 7M5 9.5V20h5v-6h4v6h5V9.5",
	inbox: "M3 13l3-8h12l3 8v6H3zM3 13h5l1 3h6l1-3h5",
	search: "M11 4a7 7 0 1 0 0 14a7 7 0 1 0 0-14zM20 20l-4-4",
	calendar: "M4 6h16v14H4zM4 10h16M8 3v5M16 3v5",
	folder: "M3 6h6l2 2h10v11H3z",
	chart: "M3 20h18M6 16v-5M11 16V6M16 16v-8",
	chat: "M4 5h16v11H9l-5 4z",
	sliders: "M4 7h10M18 7h2M4 17h4M12 17h8M14 4v6M8 14v6",
	// issues
	backlog: "M12 3a9 9 0 0 1 6.4 2.6M21 12a9 9 0 0 1-2.6 6.4M12 21a9 9 0 0 1-6.4-2.6M3 12a9 9 0 0 1 2.6-6.4",
	todo: "M12 4a8 8 0 1 0 0 16a8 8 0 1 0 0-16z",
	progress: "M12 4a8 8 0 1 0 0 16a8 8 0 1 0 0-16zM12 8v8a4 4 0 0 0 0-8z",
	done: "M12 4a8 8 0 1 0 0 16a8 8 0 1 0 0-16zM8.5 12l2.5 2.5 4.5-5",
	urgent: "M5 5h14v14H5zM12 8.5v4.5M12 16v.01",
	cycle: "M20 12a8 8 0 1 1-2.3-5.7M20 4v5h-5",
	// deploys
	deploy: "M12 4l8 15H4z",
	branch: "M7 4v16M17 6a2 2 0 1 0 0 4a2 2 0 1 0 0-4zM17 10c0 4-10 3-10 7",
	commit: "M12 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8zM3 12h5M16 12h5",
	domain: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18",
	logs: "M4 6h16M4 10h16M4 14h10M4 18h7",
	rollback: "M9 6l-5 5 5 5M4 11h11a5 5 0 0 1 5 5v3",
	// payments
	card: "M3 6h18v12H3zM3 10h18M7 15h4",
	payout: "M12 4v11M7 10l5 5 5-5M5 20h14",
	invoice: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6",
	refund: "M4 12a8 8 0 1 0 2.3-5.7M4 4v5h5",
	customer: "M12 4a4 4 0 1 0 0 8a4 4 0 1 0 0-8zM4 20c1-4 4-6 8-6s7 2 8 6",
	// documents
	page: "M6 3h9l4 4v14H6zM15 3v4h4",
	heading: "M6 5v14M18 5v14M6 12h12",
	list: "M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01",
	quote: "M5 6v12M9 8h10M9 12h10M9 16h6",
	table: "M3 5h18v14H3zM3 10h18M3 15h18M9 5v14",
	image: "M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6M15 8.5v.01",
	// chat
	attach: "M20 11l-8 8a5 5 0 0 1-7-7l9-9a3.5 3.5 0 0 1 5 5l-9 9a2 2 0 0 1-3-3l8-8",
	spark: "M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z",
	history: "M4 12a8 8 0 1 0 2.3-5.7M4 4v5h5M12 8v4l3 2",
	voice: "M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3",
	// data
	database: "M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3",
	sql: "M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16",
	auth: "M8 11a4 4 0 1 0 0 8a4 4 0 1 0 0-8zM11 13l9-9M17 7l3 3",
	storage: "M3 5h18v6H3zM3 13h18v6H3zM7 8h.01M7 16h.01",
	// launcher and agents
	app: "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
	calculator: "M5 3h14v18H5zM8 7h8M8 12h.01M12 12h.01M16 12h.01M8 16h.01M12 16h.01M16 16h.01",
	clipboard: "M9 3h6v3H9zM7 5H5v16h14V5h-2",
	window: "M3 5h18v14H3zM3 9h18",
	agent: "M5 8h14v11H5zM12 4v4M9 13h.01M15 13h.01M9 16h6",
	lanes: "M5 4v16M12 4v10M19 4v13",
	run: "M7 4l13 8-13 8z",
	shell: "M4 4h16v16H4zM7 9l3 3-3 3M12 15h5",
} as const
export type SpecIcon = keyof typeof specIcons

/** The icons of each signature's domain, named as the product would name them. */
export const domainIcons: Readonly<Record<ThemeValues["signature"], ReadonlyArray<readonly [SpecIcon, string]>>> = {
	"command-menu": [["backlog", "Backlog"], ["todo", "Todo"], ["progress", "In progress"], ["done", "Done"], ["urgent", "Urgent"], ["cycle", "Cycle"]],
	"status-row": [["deploy", "Deployment"], ["branch", "Branch"], ["commit", "Commit"], ["domain", "Domain"], ["logs", "Logs"], ["rollback", "Rollback"]],
	"balance-card": [["card", "Card"], ["payout", "Payout"], ["invoice", "Invoice"], ["refund", "Refund"], ["customer", "Customer"], ["chart", "Revenue"]],
	"slash-menu": [["page", "Page"], ["heading", "Heading"], ["list", "List"], ["quote", "Quote"], ["table", "Table"], ["image", "Image"]],
	"chat-composer": [["chat", "Chat"], ["attach", "Attach"], ["spark", "Model"], ["folder", "Project"], ["history", "History"], ["voice", "Voice"]],
	"query-panel": [["database", "Database"], ["table", "Table"], ["sql", "SQL"], ["auth", "Auth"], ["storage", "Storage"], ["logs", "Logs"]],
	launcher: [["app", "Apps"], ["search", "Search"], ["calculator", "Calculator"], ["clipboard", "Clipboard"], ["window", "Windows"], ["sliders", "Settings"]],
	"task-card": [["app", "App"], ["agent", "Agent"], ["chat", "Chat"], ["lanes", "Lanes"], ["run", "Run"], ["shell", "Shell"]],
}

/** An icon at the language's size and stroke. */
export const SpecIcon = <M>(h: Html.H<M>, name: SpecIcon, label?: string) =>
	h.svg
		.attrs({
			viewBox: "0 0 24 24",
			fill: "none",
			stroke: "currentColor",
			"stroke-linecap": "round",
			"stroke-linejoin": "round",
			role: label === undefined ? undefined : "img",
			"aria-label": label,
			"aria-hidden": label === undefined ? "true" : undefined,
			...sx(styles.icon),
		})
		.children(h.path.attrs({ d: specIcons[name], "vector-effect": "non-scaling-stroke", ...sx(styles.iconLine) }))

// ---- sections ----------------------------------------------------------------------------------------

const Section = <M, C extends View.Input<M, unknown>>(h: Html.H<M>, options: { readonly n: number; readonly title: string; readonly wide?: boolean; readonly children: C }) =>
	h.section.attrs({ "aria-labelledby": `spec-${options.n}`, ...sx(styles.card, options.wide && styles.wide) }).children(
		h.h3.attrs({ id: `spec-${options.n}`, ...sx(styles.cardHead, text.cardTitle) }).children(
			h.span.attrs(sx(styles.number, text.meta)).children(String(options.n).padStart(2, "0")),
			options.title,
		),
		options.children,
	)

const ContrastBadge = <M>(h: Html.H<M>, fg: string, bg: string) => {
	const ratio = contrastRatio(fg, bg)
	const grade = contrastLevel(ratio)
	return h.span.attrs({ title: t(h, "themeSpec.textContrastFormatcontrast", { formatContrast: formatContrast(ratio) }), ...sx(styles.badge, text.meta, grade === "Fail" && styles.fail) }).children(`${formatContrast(ratio)} ${grade}`)
}

const surfaceRoles = [
	{ key: "app", label: "Canvas", ink: "fg" },
	{ key: "sidebar", label: "Sidebar", ink: "fg" },
	{ key: "panel", label: "Card", ink: "fg" },
	{ key: "hover", label: "Subtle fill", ink: "fg" },
	{ key: "line", label: "Hairline", ink: null },
	{ key: "accent", label: "Accent", ink: "accentFg" },
	{ key: "fg", label: "Ink", ink: "app" },
	{ key: "muted", label: "Muted ink", ink: "app" },
] as const satisfies ReadonlyArray<{ readonly key: keyof ThemeValues["color"]; readonly label: string; readonly ink: keyof ThemeValues["color"] | null }>

// the accent shows as the language's fill, which can be brighter than its accent as text
const pairOf = (values: ThemeValues, key: keyof ThemeValues["color"]) =>
	key === "accent" ? values.signal.accent : key === "accentFg" ? values.signal.onAccent : values.color[key]
const fillOf = (key: keyof ThemeValues["color"]) => (key === "accent" ? signal.accent : key === "accentFg" ? signal.onAccent : color[key])

const Surfaces = <M>(h: Html.H<M>, values: ThemeValues, mode: Mode) =>
	h.div.attrs(sx(styles.stack)).children(
		h.div.attrs({ role: "list", "aria-label": t(h, "themeSpec.surfacesAndInk"), ...sx(styles.swatches) }).children(
			surfaceRoles.map(({ key, label, ink }) => {
				const hex = pairOf(values, key)[mode]
				// ink and muted ink read on the canvas; every surface is read on by the ink
				const [fg, bg] = ink === null ? [null, null] : key === "fg" || key === "muted" ? [hex, values.color.app[mode]] : [pairOf(values, ink)[mode], hex]
				return h.div.key(key).attrs({ role: "listitem", ...sx(styles.swatchCell) }).children(
					h.div.attrs({ "aria-hidden": "true", ...sx(styles.chip, styles.chipFill(fillOf(key), ink === null ? color.fg : key === "fg" || key === "muted" ? color.app : fillOf(ink)), text.cardTitle) }).children(ink === null ? null : t(h, "themeSpec.aa")),
					h.span.attrs(sx(styles.swatchName, text.control)).children(label),
					fg === null || bg === null ? h.span.attrs(sx(styles.muted, text.meta)).children(t(h, "themeSpec.noText")) : ContrastBadge(h, fg, bg),
					h.span.attrs(sx(styles.hex, text.meta)).children(hex),
				)
			}),
		),
		h.div.attrs({ role: "list", "aria-label": t(h, "themeSpec.signalColors"), ...sx(styles.signals) }).children(
			(["success", "warning", "danger", "info"] as const).map((key) =>
				h.div.key(key).attrs({ role: "listitem", ...sx(styles.swatch) }).children(
					h.div.attrs({ "aria-hidden": "true", ...sx(styles.signal, styles.chipFill(signal[key], color.fg)) }),
					h.span.attrs(sx(text.meta)).children(key[0]!.toUpperCase() + key.slice(1)),
					h.span.attrs(sx(styles.hex, text.meta)).children(values.signal[key][mode]),
				),
			),
		),
	)

const roleLabels: Readonly<Record<TypeRoleName, readonly [label: string, sample: string]>> = {
	display: ["Display", "Ship the whole idea"],
	pageTitle: ["Page title", "Quarterly planning"],
	section: ["Section", "Upcoming work"],
	cardTitle: ["Card title", "Billing and invoices"],
	body: ["Body", "Plain words, short lines, a steady rhythm."],
	control: ["Control", "Save changes"],
	meta: ["Meta", "Updated 2 minutes ago"],
	figure: ["Figure", "$1,284,920.40"],
	code: ["Code", "inv_2Kx9 · 0x4f2a"],
}

const Typography = <M>(h: Html.H<M>, values: ThemeValues) =>
	[
		h.div.attrs(sx(styles.families)).children(
			(["sans", "mono", "serif"] as const).map((key) =>
				h.div.key(key).attrs(sx(styles.family)).children(
					h.span.attrs({ "aria-hidden": "true", ...sx(styles.familySample, styles[key]) }).children(t(h, "themeSpec.ag")),
					h.span.attrs(sx(text.control)).children(firstFamily(values.family[key])),
					h.span.attrs(sx(styles.muted, text.meta)).children(key === "sans" ? t(h, "themeSpec.interface") : (key === "mono" ? t(h, "themeSpec.idsKeysAndCode") : t(h, "themeSpec.editorial"))),
				),
			),
		),
		h.ul.attrs({ "aria-label": t(h, "themeSpec.typeScale"), ...sx(styles.specimen) }).children(
			typeRoleNames.map((role) => {
				const [label, sample] = roleLabels[role]
				return h.li.key(role).attrs(sx(styles.specimenRow)).children(
					h.span.attrs(sx(styles.muted, text.meta)).children(label),
					h.span.attrs(sx(styles.specimenSample, text[role])).children(sample),
					h.span.attrs({ title: t(h, "themeSpec.familySizeWeightLine", { family: values.typography[role].family }), ...sx(styles.spec, text.meta) }).children(typeSpec(values.typography[role])),
				)
			}),
		),
		h.div.attrs({ role: "list", "aria-label": t(h, "themeSpec.weights"), ...sx(styles.weights) }).children(
			(["regular", "medium", "semibold", "bold"] as const).map((key) =>
				h.div.key(key).attrs({ role: "listitem", ...sx(styles.weight) }).children(
					h.span.attrs({ "aria-hidden": "true", ...sx(styles.weightSample(values.weight[key])) }).children(t(h, "themeSpec.aa")),
					h.span.attrs(sx(styles.muted, text.meta)).children(`${key[0]!.toUpperCase()}${key.slice(1)} ${values.weight[key]}`),
				),
			),
		),
	] as const

const Elevation = <M>(h: Html.H<M>, values: ThemeValues, mode: Mode) =>
	h.div.attrs(sx(styles.elevations)).children(
		([
			["control", "Controls", styles.levelControl],
			["card", "Cards", styles.levelCard],
			["raised", "Floating", styles.levelRaised],
			["menu", "Menus", styles.levelMenu],
			["modal", "Modals", styles.levelModal],
		] as const).map(([key, label, style]) =>
			h.div.key(key).attrs(sx(styles.level, style)).children(
				h.span.attrs(sx(text.cardTitle)).children(label),
				h.span.attrs(sx(styles.recipe)).children(values.elevation[key][mode]),
				(key !== "menu" && key !== "modal") || px(values.elevation.blur) === 0 ? null : h.span.attrs(sx(styles.recipe)).children(t(h, "themeSpec.blurBlurRoundFill", { blur: values.elevation.blur, round: Math.round(Number(values.elevation.opacity) * 100) })),
			),
		),
	)

const Geometry = <M>(h: Html.H<M>, values: ThemeValues) => {
	const steps = [["xs", space.xs], ["sm", space.sm], ["md", space.md], ["lg", space.lg], ["xl", space.xl], ["xxl", space.xxl]] as const
	const dims = [
		["Sidebar", values.density.sidebar],
		["Row", values.density.row],
		["Control", values.density.control],
		["Header", values.density.header],
		["Content", values.density.content],
		["Prose", values.density.prose],
		["Hairline", values.stroke.hairline],
		["Stroke", values.stroke.control],
	] as const
	return [
		h.div.attrs({ role: "list", "aria-label": t(h, "themeSpec.cornerRadiusByRole"), ...sx(styles.radii) }).children(
			(["tag", "control", "card", "popover", "modal", "pill"] as const).map((key) =>
				h.div.key(key).attrs({ role: "listitem", ...sx(styles.radius) }).children(
					h.span.attrs({ "aria-hidden": "true", ...sx(styles.radiusShape, styles.radiusOf(corner[key])) }),
					h.span.attrs(sx(text.meta)).children(`${key[0]!.toUpperCase()}${key.slice(1)} ${key === "pill" ? "∞" : px(values.corner[key])}`),
				),
			),
		),
		h.div.attrs({ role: "list", "aria-label": t(h, "themeSpec.spacingScale"), ...sx(styles.spacing) }).children(
			steps.map(([key, value]) =>
				h.div.key(key).attrs({ role: "listitem", ...sx(styles.spacingRow) }).children(
					h.span.attrs(sx(styles.muted, text.meta)).children(key),
					h.span.attrs({ "aria-hidden": "true", ...sx(styles.spacingBar(value)) }),
				),
			),
		),
		h.div.attrs({ role: "list", "aria-label": t(h, "themeSpec.keyDimensions"), ...sx(styles.dimensions) }).children(
			dims.map(([label, value]) =>
				h.div.key(label).attrs({ role: "listitem", ...sx(styles.dimension) }).children(
					h.span.attrs(sx(styles.muted, text.meta)).children(label),
					h.span.attrs(sx(styles.dimensionValue, text.cardTitle)).children(value),
				),
			),
		),
	] as const
}

const Icons = <M>(h: Html.H<M>, values: ThemeValues) =>
	[
		h.div.attrs({ role: "list", "aria-label": t(h, "themeSpec.icons"), ...sx(styles.icons) }).children(
			domainIcons[values.signature].map(([name, label]) =>
				h.span.key(name).attrs({ role: "listitem", ...sx(styles.iconItem) }).children(
					h.span.attrs(sx(styles.iconCell)).children(SpecIcon(h, name)),
					h.span.attrs(sx(styles.muted, text.meta)).children(label),
				),
			),
		),
		h.p.attrs(sx(styles.muted, text.meta)).children(t(h, "themeSpec.pxPxIconsPx", { px: px(values.icon.size), px2: px(values.icon.stroke) })),
	] as const

const Motion = <M>(h: Html.H<M>, values: ThemeValues) => {
	const [x1, y1, x2, y2] = bezierOf(values.motion.easeOut)
	// the plot shows y from -0.2 to 1.4, so a curve that overshoots, and its handles, stay in the box
	const X = (x: number) => 10 + x * 180
	const Y = (y: number) => 10 + ((1.4 - Math.min(1.4, Math.max(-0.2, y))) / 1.6) * 120
	const d = `M${X(0)} ${Y(0)} C${X(x1)} ${Y(y1)} ${X(x2)} ${Y(y2)} ${X(1)} ${Y(1)}`
	const kinds = [["Hover", values.motion.fast], ["Menu", values.motion.menu], ["Modal", values.motion.modal], ["Drawer", values.motion.drawer]] as const
	const longest = Math.max(...kinds.map(([, v]) => px(v)), 1)
	return h.div.attrs(sx(styles.motion)).children(
		h.div.attrs({ dir: "ltr", role: "img", "aria-label": t(h, "themeSpec.motionCurveEaseoutHover", { easeOut: values.motion.easeOut }), ...sx(styles.plot, specPlot) }).children(
			h.svg.attrs({ viewBox: "0 0 200 140", "aria-hidden": "true", ...sx(styles.plotSvg) }).children(
				h.path.attrs({ d: `M${X(0)} ${Y(0)} H${X(1)} V${Y(1)}`, ...sx(styles.curveGuide) }),
				h.path.attrs({ d: `M${X(0)} ${Y(0)} L${X(x1)} ${Y(y1)} M${X(1)} ${Y(1)} L${X(x2)} ${Y(y2)}`, ...sx(styles.curveGuide) }),
				h.path.attrs({ d, ...sx(styles.curveLine) }),
			),
			h.div.attrs({ "aria-hidden": "true", ...sx(styles.dotBox) }).children(
				h.div.attrs(sx(styles.dotX)).children(h.div.attrs(sx(styles.dotY)).children(h.span.attrs(sx(styles.dot)))),
			),
		),
		h.div.attrs(sx(styles.spacing)).children(
			h.p.attrs(sx(styles.spec, text.meta)).children(values.motion.easeOut),
			h.ul.attrs({ "aria-label": t(h, "themeSpec.durations"), ...sx(styles.durations) }).children(
				kinds.map(([label, value]) =>
					h.li.key(label).attrs(sx(styles.duration, text.meta)).children(
						h.span.attrs(sx(styles.muted)).children(label),
						h.span.attrs({ "aria-hidden": "true", ...sx(styles.durationBar(px(value) / longest)) }),
						h.span.attrs(sx(styles.durationValue)).children(value),
					),
				),
			),
		),
	)
}

// ---- the sheet ---------------------------------------------------------------------------------------

export interface ThemeSpecOptions<C> {
	/** the theme's values, for the numbers the sheet prints */
	readonly values: ThemeValues
	/** which scheme to show: the sheet sets it, and prints that scheme's colors */
	readonly mode: Mode
	/** the theme's StyleX themes; leave out when an ancestor sets the variables */
	readonly theme?: ReadonlyArray<Style> | undefined
	/** the piece of UI that captures the language */
	readonly signature?: C | undefined
	/** a line under the summary, such as which template starts in it */
	readonly note?: string | undefined
	readonly headingLevel?: 1 | 2 | undefined
}

/** A design language on one sheet. */
export const ThemeSpec = <M, C extends View.Input<M, unknown> = null>(h: Html.H<M>, options: ThemeSpecOptions<C>) => {
	const { values, mode } = options
	const heading = options.headingLevel === 1 ? h.h1 : h.h2
	return h.article.attrs({ "aria-label": t(h, "themeSpec.labelTheme", { label: values.label }), "data-theme-spec": values.name, ...sx(...(options.theme ?? []), scheme[mode], styles.sheet) }).children(
		h.header.attrs(sx(styles.head)).children(
			h.p.attrs(sx(styles.kicker, text.meta)).children(t(h, "themeSpec.designLanguageValue", { value: (mode === "dark" ? t(h, "themeSpec.dark") : t(h, "themeSpec.light")) })),
			heading.attrs(sx(styles.title, text.display)).children(values.label),
			h.p.attrs(sx(styles.lede, text.body)).children(values.summary),
			options.note === undefined ? null : h.p.attrs(sx(styles.lede, text.meta)).children(options.note),
		),
		h.div.attrs(sx(styles.grid)).children(
			Section(h, { n: 1, title: t(h, "themeSpec.surfacesAndInk"), wide: true, children: Surfaces(h, values, mode) }),
			Section(h, { n: 2, title: t(h, "themeSpec.typography"), wide: true, children: Typography(h, values) }),
			Section(h, { n: 3, title: t(h, "themeSpec.signature"), wide: true, children: h.div.attrs(sx(styles.signature)).children(options.signature ?? null) }),
			Section(h, { n: 4, title: t(h, "themeSpec.elevationAndShadow"), wide: true, children: Elevation(h, values, mode) }),
			Section(h, { n: 5, title: t(h, "themeSpec.geometryAndDensity"), wide: true, children: h.div.attrs(sx(styles.geometry)).children(Geometry(h, values)) }),
			Section(h, { n: 6, title: t(h, "themeSpec.iconography"), children: Icons(h, values) }),
			Section(h, { n: 7, title: t(h, "themeSpec.motion"), children: Motion(h, values) }),
		),
	)
}
