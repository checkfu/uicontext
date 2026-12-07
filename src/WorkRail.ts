import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { type Style, sx } from "./Sx.ts"
import { choice, color, corner, density, font, motion, space, stroke, weight } from "./tokens.stylex.ts"
import type { SiteTone } from "./Browser.ts"
import { FileName, KindTile } from "./FileList.ts"
import type { ChecklistItem } from "./AgentPlan.ts"
import { labels, localeSource } from "./Locale.ts"
import { workRailLabels } from "./locale/en/workRail.ts"

const { t } = labels(workRailLabels)

// Work Rail: the rail beside an agent's task, so its progress lives out of the conversation. Three
// cards that fold:
//
// - Progress: the plan as a checklist. Done steps get a filled check and are struck through; the
//   one it's on spins; "3 of 5" in the heading.
// - Outputs: the files the task made, each opening in the app's viewer.
// - Context: what the task can reach: the connectors (apps) it uses, the folder it works in and
//   the files it read.
//
// Which cards are open is the caller's: `open` lists them and `onToggle` asks.
//
//   WorkRail(h, { progress, outputs, context, open: ["progress", "outputs", "context"],
//     onToggle: (card, open) => Msg.ToggledRailCard({ card, open }) })

export type WorkRailCard = "progress" | "outputs" | "context"

export interface WorkOutput<M> {
	readonly id: string
	/** the file's name, with its extension */
	readonly name: string
	/** "Slides · 8 slides" */
	readonly detail?: string
	/** open in the viewer now */
	readonly current?: boolean
	/** still being made */
	readonly generating?: boolean
	readonly onOpen: M
}

export interface WorkConnector {
	readonly id: string
	readonly name: string
	/** the app's mark: a letter on a color */
	readonly mark: { readonly letter: string; readonly tone: SiteTone }
	/** "Read only", "Asks first": how far the task may go in it */
	readonly access?: string
}

export interface WorkContext {
	readonly connectors: ReadonlyArray<WorkConnector>
	/** the folder the task works in: "Halden / Data room" */
	readonly folder?: string
	/** files it read, by name */
	readonly files?: ReadonlyArray<{ readonly id: string; readonly name: string }>
}

export interface WorkRailOptions<M> {
	readonly progress: ReadonlyArray<ChecklistItem>
	readonly outputs: ReadonlyArray<WorkOutput<M>>
	readonly context: WorkContext
	/** the cards shown open */
	readonly open: ReadonlyArray<WorkRailCard>
	readonly onToggle: (card: WorkRailCard, open: boolean) => M
	/** the rail's accessible name; "Task details" by default */
	readonly label?: string
	readonly style?: Style
}

const fine = "@media (hover: hover) and (pointer: fine)"
const coarse = "@media (pointer: coarse)"
const spin = stylex.keyframes({ to: { transform: "rotate(360deg)" } })

const styles = stylex.create({
	rail: { display: "flex", flexDirection: "column", gap: space.md, minWidth: 0 },
	card: { borderRadius: corner.card, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, backgroundColor: color.panel, overflow: "clip" },
	summary: {
		display: "flex", alignItems: "center", gap: space.sm, minHeight: { default: 40, [coarse]: 48 }, paddingInline: space.lg, listStyle: "none", cursor: "pointer",
		fontSize: font.sm, fontWeight: weight.semibold, color: color.fg,
		backgroundColor: { default: "transparent", [fine]: { default: "transparent", ":hover": color.hover } },
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` }, outlineOffset: -2,
		"::-webkit-details-marker": { display: "none" },
	},
	count: { color: color.faint, fontWeight: weight.regular, fontVariantNumeric: "tabular-nums" },
	spacer: { flexGrow: 1 },
	chevron: { display: "grid", color: color.faint, transitionProperty: "transform", transitionDuration: motion.base, transitionTimingFunction: motion.easeOut },
	chevronOpen: { transform: "rotate(180deg)" },
	body: { display: "flex", flexDirection: "column", gap: space.xs, paddingInline: space.lg, paddingBottom: space.lg },
	list: { display: "flex", flexDirection: "column", gap: space.sm, margin: 0, padding: 0, listStyle: "none" },
	step: { display: "flex", alignItems: "flex-start", gap: space.md, minWidth: 0, fontSize: font.sm, lineHeight: "20px" },
	mark: { display: "grid", placeItems: "center", flexShrink: 0, width: 18, height: 18, marginTop: 1, borderRadius: corner.pill },
	markDone: { backgroundColor: choice.blue, color: color.panel },
	markNow: { boxShadow: `inset 0 0 0 1.5px ${choice.blue}`, color: choice.blue },
	markLater: { boxShadow: `inset 0 0 0 1.5px ${color.lineStrong}` },
	spinner: { animationName: { default: spin, "@media (prefers-reduced-motion: reduce)": "none" }, animationDuration: "1s", animationTimingFunction: "linear", animationIterationCount: "infinite" },
	stepDone: { color: color.faint, textDecorationLine: "line-through", textDecorationColor: color.faint },
	stepNow: { color: color.fg, fontWeight: weight.medium },
	stepLater: { color: color.muted },
	output: {
		display: "flex", alignItems: "center", gap: space.md, width: "100%", minWidth: 0, paddingBlock: space.sm,
		// content-box: with its padding, a whole target on a touch screen
		minBlockSize: { default: null, "@media (pointer: coarse)": `calc(${density.control} - 2 * ${space.sm})` }, paddingInline: space.sm, marginInline: `calc(-1 * ${space.sm})`,
		boxSizing: "content-box", borderWidth: 0, borderRadius: corner.control, color: color.fg, fontFamily: "inherit", textAlign: "start", cursor: "pointer",
		backgroundColor: { default: "transparent", [fine]: { default: "transparent", ":hover": color.hover } },
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` }, outlineOffset: -2,
		transitionProperty: "background-color, transform", transitionDuration: motion.fast, transitionTimingFunction: motion.easeOut,
		transform: { default: "none", ":active": `scale(${motion.press})` },
	},
	outputOn: { backgroundColor: { default: color.selected, [fine]: { default: color.selected, ":hover": color.selected } } },
	outputText: { display: "flex", flexDirection: "column", gap: 1, minWidth: 0, flexGrow: 1 },
	tile: { width: 30, height: 30, fontSize: 8 },
	meta: { color: color.faint, fontSize: font.xs, fontVariantNumeric: "tabular-nums", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	making: { color: color.agent },
	label: { margin: 0, marginTop: space.xs, color: color.faint, fontSize: font.xs, fontWeight: weight.medium },
	row: { display: "flex", alignItems: "center", gap: space.md, minWidth: 0, minHeight: `calc(${density.row} - 8px)`, fontSize: font.sm },
	appMark: { display: "grid", placeItems: "center", flexShrink: 0, width: 18, height: 18, borderRadius: corner.tag, color: color.panel, fontSize: 10, fontWeight: weight.bold },
	name: { flexGrow: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	access: { flexShrink: 0, color: color.faint, fontSize: font.xs },
	folder: { display: "flex", alignItems: "center", gap: space.md, minWidth: 0, minHeight: 28, color: color.fg, fontSize: font.sm },
	folderIcon: { display: "grid", flexShrink: 0, color: color.faint },
	file: { fontSize: font.sm, fontWeight: weight.regular, color: color.muted },
	contents: { display: "contents" },
	empty: { margin: 0, color: color.faint, fontSize: font.sm, lineHeight: 1.5 },
})

const tones = stylex.create({
	gray: { backgroundColor: choice.gray },
	red: { backgroundColor: choice.red },
	orange: { backgroundColor: choice.orange },
	yellow: { backgroundColor: choice.yellow },
	green: { backgroundColor: choice.green },
	blue: { backgroundColor: choice.blue },
	indigo: { backgroundColor: choice.indigo },
	purple: { backgroundColor: choice.purple },
})

const Svg = <M>(h: Html.H<M>, d: string, size: number, width = "1.8") =>
	h.svg.attrs({ width: String(size), height: String(size), viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": width,
		"stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true" }).children(h.path.attr("d", d))

/** An app's mark: its letter on its color. */
export const AppMark = <M>(h: Html.H<M>, mark: WorkConnector["mark"], style?: Style) =>
	h.span.attrs({ "aria-hidden": "true", ...sx(styles.appMark, tones[mark.tone], style) }).children(mark.letter)

const words: Record<ChecklistItem["status"], string> = { done: "Done", "in-progress": "Now", "not-started": "Not started" }

/** The plan as the rail shows it: filled checks, done steps struck through, the current one spinning. */
export const ProgressList = <M>(h: Html.H<M>, items: ReadonlyArray<ChecklistItem>, label = "Progress") =>
	h.ol.attrs({ "aria-label": label, ...sx(styles.list) }).children(items.map((item) => h.li.key(item.id).attrs({
		"aria-current": item.status === "in-progress" ? "step" : undefined, ...sx(styles.step),
	}).children(
		h.span.attrs({ role: "img", "aria-label": words[item.status], ...sx(styles.mark, item.status === "done" ? styles.markDone : item.status === "in-progress" ? styles.markNow : styles.markLater) }).children(
			item.status === "done" ? Svg(h, "m5 12 5 5L20 7", 12, "3")
				: item.status === "in-progress" ? h.span.attrs(sx(styles.spinner)).children(Svg(h, "M12 4a8 8 0 0 1 8 8", 14, "2.5"))
				: null,
		),
		h.span.attrs(sx(item.status === "done" ? styles.stepDone : item.status === "in-progress" ? styles.stepNow : styles.stepLater)).children(item.label),
	)))

const Card = <M>(h: Html.H<M>, options: {
	readonly id: WorkRailCard
	readonly title: string
	readonly count?: string
	readonly open: boolean
	readonly onToggle: (card: WorkRailCard, open: boolean) => M
	readonly children: View.Content<M>
}) =>
	h.details.key(options.id).attrs(sx(styles.card)).open(options.open)
		.on("toggle", ({ open }) => (open === options.open ? undefined : options.onToggle(options.id, open)))
		.children(
			h.summary.attrs(sx(styles.summary)).children(
				h.span.children(options.title),
				options.count !== undefined && h.span.attrs(sx(styles.count)).children(options.count),
				h.span.attrs(sx(styles.spacer)),
				h.span.attrs(sx(styles.chevron, options.open && styles.chevronOpen)).children(Svg(h, "m6 9 6 6 6-6", 14)),
			),
			h.div.attrs(sx(styles.body)).children(options.children),
		)

export const WorkRail = <M>(h: Html.H<M>, options: WorkRailOptions<M>) => {
	const open = new Set(options.open)
	const done = options.progress.filter((i) => i.status === "done").length
	const { context } = options
	const files = context.files ?? []
	const hasContext = context.connectors.length > 0 || context.folder !== undefined || files.length > 0
	return h.aside.attrs({ "aria-label": options.label ?? t(h, "workRail.taskDetails"), ...sx(styles.rail, options.style) }).children(
		Card(h, {
			id: "progress", title: t(h, "workRail.progress"), open: open.has("progress"), onToggle: options.onToggle,
			...(options.progress.length > 0 ? { count: `${done} of ${options.progress.length}` } : {}),
			children: options.progress.length === 0
				? h.p.attrs(sx(styles.empty)).children(t(h, "workRail.thePlanShowsHere"))
				: ProgressList(h, options.progress),
		}),
		Card(h, {
			id: "outputs", title: t(h, "workRail.outputs"), open: open.has("outputs"), onToggle: options.onToggle,
			...(options.outputs.length > 0 ? { count: String(options.outputs.length) } : {}),
			children: options.outputs.length === 0
				? h.p.attrs(sx(styles.empty)).children(t(h, "workRail.filesTheTaskMakes"))
				: h.ul.attrs({ "aria-label": t(h, "workRail.outputs"), ...sx(styles.list) }).children(options.outputs.map((output) => h.li.key(output.id).children(
					h.button.attrs({ type: "button", "aria-pressed": `${output.current === true}`, ...sx(styles.output, output.current && styles.outputOn) })
						.disabled(output.generating === true)
						.on("click", output.onOpen)
						.children(
							KindTile(h, output.name, styles.tile),
							h.span.attrs(sx(styles.outputText)).children(
								FileName(h, output.name),
								output.generating === true
									? h.span.attrs(sx(styles.meta, styles.making)).children(t(h, "workRail.makingIt"))
									: output.detail !== undefined && h.span.attrs(sx(styles.meta)).children(output.detail),
							),
						),
				))),
		}),
		Card(h, {
			id: "context", title: t(h, "workRail.context"), open: open.has("context"), onToggle: options.onToggle,
			children: !hasContext
				? h.p.attrs(sx(styles.empty)).children(t(h, "workRail.theAppsAndFiles"))
				: h.div.attrs(sx(styles.contents)).children(
					context.connectors.length > 0 && h.p.key("apps-label").attrs(sx(styles.label)).children(t(h, "workRail.connectors")),
					context.connectors.length > 0 && h.ul.key("apps").attrs({ "aria-label": t(h, "workRail.connectors"), ...sx(styles.list) }).children(context.connectors.map((c) => h.li.key(c.id).attrs(sx(styles.row)).children(
						AppMark(h, c.mark),
						h.span.attrs(sx(styles.name)).children(c.name),
						c.access !== undefined && h.span.attrs(sx(styles.access)).children(c.access),
					))),
					context.folder !== undefined && h.p.key("folder-label").attrs(sx(styles.label)).children(t(h, "workRail.folder")),
					context.folder !== undefined && h.p.key("folder").attrs(sx(styles.folder)).children(
						h.span.attrs(sx(styles.folderIcon)).children(Svg(h, "M3 6h6l2 2h10v11H3z", 16)),
						h.span.attrs(sx(styles.name)).children(context.folder),
					),
					files.length > 0 && h.p.key("files-label").attrs(sx(styles.label)).children(t(h, "workRail.filesRead")),
					files.length > 0 && h.ul.key("files").attrs({ "aria-label": t(h, "workRail.filesRead"), ...sx(styles.list) }).children(files.map((f) => h.li.key(f.id).attrs(sx(styles.row)).children(
						h.span.attrs(sx(styles.folderIcon)).children(Svg(h, "M14 3H6v18h12V7l-4-4Zm0 0v4h4", 16)),
						FileName(h, f.name, styles.file),
					))),
				),
		}),
	)
}
