import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { labels } from "../locale/labels.ts"
import { workRailLabels } from "../locale/en/workRail.ts"
import { a11yState } from "./AccessibilityState.ts"
import { Icon, PathIcon } from "./Icon.ts"
import { alpha, type Theme, themed, themeOf, pressFeedback, trackOf } from "./Theme.ts"

const { t } = labels(workRailLabels)

// Work Rail on a phone: an agent's task at a glance, out of the conversation. Three cards that fold:
// Progress (the plan as a checklist, "3 of 5"), Outputs (the files it made; a tap opens one) and
// Context (the apps, folder and files it can reach). Which cards are open is the caller's. On a
// phone it sits in a sheet; on a wide tablet, beside the conversation.
//
//   WorkRail(h, { progress, outputs, context, open: model.rail,
//     onToggle: (card, open) => Msg.ToggledRailCard({ card, open }) })

export type WorkRailCard = "progress" | "outputs" | "context"

type Tone = "gray" | "red" | "orange" | "yellow" | "green" | "blue" | "indigo" | "purple"

export interface WorkStep {
	readonly id: string
	readonly label: string
	readonly status: "not-started" | "in-progress" | "done"
}

export interface WorkOutput<M> {
	readonly id: string
	/** the file's name, with its extension */
	readonly name: string
	/** "Slides · 8 slides" */
	readonly detail?: string | undefined
	/** open in the viewer now */
	readonly current?: boolean | undefined
	/** still being made */
	readonly generating?: boolean | undefined
	readonly onOpen: M
}

export interface WorkConnector {
	readonly id: string
	readonly name: string
	/** the app's mark: a letter on a color */
	readonly mark: { readonly letter: string; readonly tone: Tone }
	/** "Read only", "Asks first": how far the task may go in it */
	readonly access?: string | undefined
}

export interface WorkContext {
	readonly connectors: ReadonlyArray<WorkConnector>
	/** the folder the task works in: "Halden / Data room" */
	readonly folder?: string | undefined
	/** files it read, by name */
	readonly files?: ReadonlyArray<{ readonly id: string; readonly name: string }> | undefined
}

export interface WorkRailOptions<M> {
	readonly progress: ReadonlyArray<WorkStep>
	readonly outputs: ReadonlyArray<WorkOutput<M>>
	readonly context: WorkContext
	/** the cards shown open */
	readonly open: ReadonlyArray<WorkRailCard>
	readonly onToggle: (card: WorkRailCard, open: boolean) => M
	/** the rail's accessible name; "Task details" by default */
	readonly label?: string | undefined
}

const styles = themed((t) => ({
	rail: { gap: t.space.md },
	card: { borderRadius: t.corner.card, borderCurve: "continuous", borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel, overflow: "hidden" },
	head: { flexDirection: "row", alignItems: "center", gap: t.space.sm, minHeight: t.density.control, paddingHorizontal: t.space.lg },
	headPressed: { backgroundColor: t.color.hover },
	title: { ...t.type.control, fontWeight: t.weight.semibold, color: t.color.fg },
	count: { ...t.type.control, color: t.color.faint, fontVariant: ["tabular-nums"], flex: 1 },
	chevronOpen: { transform: [{ rotate: "180deg" }] },
	body: { gap: t.space.sm, paddingHorizontal: t.space.lg, paddingBottom: t.space.lg },
	empty: { ...t.type.body, color: t.color.faint },
	step: { flexDirection: "row", alignItems: "flex-start", gap: t.space.md },
	mark: { width: 18, height: 18, marginTop: 1, borderRadius: t.corner.pill, alignItems: "center", justifyContent: "center" },
	markLater: { borderWidth: 1.5, borderColor: t.color.lineStrong },
	nowDot: { width: 6, height: 6, borderRadius: t.corner.pill },
	stepText: { ...t.type.body, flex: 1 },
	stepDone: { color: t.color.faint, textDecorationLine: "line-through" },
	stepNow: { color: t.color.fg, fontWeight: t.weight.medium },
	stepLater: { color: t.color.muted },
	output: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.control, marginHorizontal: -t.space.sm, paddingHorizontal: t.space.sm, borderRadius: t.corner.control, borderCurve: "continuous" },
	outputOn: { backgroundColor: t.color.selected },
	outputPressed: { backgroundColor: t.color.hover, transform: [{ scale: t.motion.press }] },
	tile: { width: 30, height: 30, borderRadius: t.corner.control, borderCurve: "continuous", alignItems: "center", justifyContent: "center" },
	tileText: { fontSize: t.font.xxs, fontWeight: t.weight.bold, letterSpacing: trackOf(t, "caps", t.font.xxs) },
	outputText: { flex: 1, minWidth: 0, gap: 1 },
	name: { ...t.type.body, color: t.color.fg },
	meta: { ...t.type.meta, color: t.color.faint, fontVariant: ["tabular-nums"] },
	making: { color: t.color.agent },
	label: { ...t.type.meta, fontWeight: t.weight.medium, color: t.color.faint, marginTop: t.space.xs },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.chip + t.space.md },
	appMark: { width: 18, height: 18, borderRadius: t.corner.tag, alignItems: "center", justifyContent: "center" },
	appLetter: { fontSize: t.font.xxs, fontWeight: t.weight.bold, color: t.color.panel },
	rowName: { ...t.type.body, color: t.color.fg, flex: 1, minWidth: 0 },
	file: { color: t.color.muted },
	access: { ...t.type.meta, color: t.color.faint },
} as const))

/** A file's kind as a short tag on its color, from its extension. */
const kindOf = (theme: Theme, name: string): { readonly label: string; readonly tone: string } => {
	const ext = /\.([a-z0-9]+)$/iu.exec(name)?.[1]?.toLowerCase() ?? ""
	if (["ppt", "pptx", "key"].includes(ext)) return { label: "PPT", tone: theme.choice.orange }
	if (["doc", "docx", "md"].includes(ext)) return { label: ext === "md" ? "MD" : "DOC", tone: theme.choice.blue }
	if (["xls", "xlsx", "csv"].includes(ext)) return { label: ext === "csv" ? "CSV" : "XLS", tone: theme.choice.green }
	if (ext === "pdf") return { label: "PDF", tone: theme.choice.red }
	return { label: ext.slice(0, 4).toUpperCase() || "FILE", tone: theme.choice.gray }
}

const words = { done: "Done", "in-progress": "Now", "not-started": "Not started" } as const

/** The plan as the rail shows it: filled checks, done steps struck through, the current one marked. */
export const ProgressList = <M>(h: Native.H<M>, items: ReadonlyArray<WorkStep>, label = "Progress") => {
	const theme = themeOf(h)
	const s = styles(theme)
	return h.view.style(s.body).prop("role", "list").prop("accessibilityLabel", label).children(
		...items.map((item) =>
			h.view.key(item.id).style(s.step).prop("accessible", true).prop("accessibilityLabel", `${item.label}, ${words[item.status]}`).children(
				item.status === "done"
					? h.view.style({ ...s.mark, backgroundColor: theme.choice.blue }).children(PathIcon(h, "m5 12 5 5L20 7", { size: 12, strokeWidth: 3, color: theme.color.panel }))
					: item.status === "in-progress"
						? h.view.style({ ...s.mark, borderWidth: 1.5, borderColor: theme.choice.blue }).children(h.view.style({ ...s.nowDot, backgroundColor: theme.choice.blue }))
						: h.view.style({ ...s.mark, ...s.markLater }),
				h.text.style({ ...s.stepText, ...(item.status === "done" ? s.stepDone : item.status === "in-progress" ? s.stepNow : s.stepLater) }).children(item.label),
			)),
	)
}

const Card = <M>(h: Native.H<M>, options: {
	readonly id: WorkRailCard
	readonly title: string
	readonly count?: string | undefined
	readonly open: boolean
	readonly onToggle: (card: WorkRailCard, open: boolean) => M
	readonly body: () => Native.NoTextInput<M>
}) => {
	const theme = themeOf(h)
	const s = styles(theme)
	return h.view.key(options.id).style(s.card).children(
		Pressable(h, { onPress: options.onToggle(options.id, !options.open), props: { ...pressFeedback(s.headPressed) } })
			.style(s.head)
			.prop("role", "button")
			.prop("accessibilityLabel", options.count === undefined ? options.title : `${options.title}, ${options.count}`)
			.prop("accessibilityState", a11yState({ expanded: options.open }))
			.prop("testID", `rail-${options.id}`)
			.children(
				h.text.style(s.title).children(options.title),
				h.text.style(s.count).prop("importantForAccessibility", "no").children(options.count ?? ""),
				h.view.style(options.open ? s.chevronOpen : {}).children(Icon(h, "chevronDown", { size: 14, color: theme.color.faint })),
			),
		options.open && options.body(),
	)
}

/** The rail beside a task: Progress, Outputs and Context, each folding. */
export const WorkRail = <M>(h: Native.H<M>, options: WorkRailOptions<M>) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const open = new Set(options.open)
	const done = options.progress.filter((i) => i.status === "done").length
	const { context } = options
	const files = context.files ?? []
	const hasContext = context.connectors.length > 0 || context.folder !== undefined || files.length > 0
	const empty = (text: string) => h.view.style(s.body).children(h.text.style(s.empty).children(text))
	return h.view.style(s.rail).prop("accessibilityLabel", options.label ?? t(h, "workRail.taskDetails")).children(
		Card(h, {
			id: "progress", title: t(h, "workRail.progress"), open: open.has("progress"), onToggle: options.onToggle,
			...(options.progress.length > 0 ? { count: `${done} of ${options.progress.length}` } : {}),
			body: () => options.progress.length === 0 ? empty(t(h, "workRail.thePlanShowsHere")) : ProgressList(h, options.progress, t(h, "workRail.progress")),
		}),
		Card(h, {
			id: "outputs", title: t(h, "workRail.outputs"), open: open.has("outputs"), onToggle: options.onToggle,
			...(options.outputs.length > 0 ? { count: String(options.outputs.length) } : {}),
			body: () => options.outputs.length === 0 ? empty(t(h, "workRail.filesTheTaskMakes")) : h.view.style(s.body).prop("role", "list").children(
				...options.outputs.map((output) => {
					const kind = kindOf(theme, output.name)
					const making = output.generating === true
					const meta = making ? t(h, "workRail.makingIt") : output.detail
					return Pressable(h, making ? {} : { onPress: output.onOpen, props: { ...pressFeedback(s.outputPressed) } })
						.key(output.id)
						.style({ ...s.output, ...(output.current === true ? s.outputOn : {}) })
						.prop("role", "button")
						.prop("accessibilityLabel", meta === undefined ? output.name : `${output.name}, ${meta}`)
						.prop("accessibilityState", a11yState({ disabled: making, selected: output.current === true }))
						.prop("testID", `rail-output-${output.id}`)
						.children(
							// the file's type tile repeats its name's extension
							h.view.style({ ...s.tile, backgroundColor: alpha(kind.tone, 0.14) }).prop("importantForAccessibility", "no-hide-descendants").prop("accessibilityElementsHidden", true).children(h.text.style({ ...s.tileText, color: kind.tone }).children(kind.label)),
							h.view.style(s.outputText).children(
								h.text.style(s.name).prop("numberOfLines", 1).prop("ellipsizeMode", "middle").children(output.name),
								meta !== undefined && h.text.style({ ...s.meta, ...(making ? s.making : {}) }).prop("numberOfLines", 1).children(meta),
							),
						)
				}),
			),
		}),
		Card(h, {
			id: "context", title: t(h, "workRail.context"), open: open.has("context"), onToggle: options.onToggle,
			body: () => !hasContext ? empty(t(h, "workRail.theAppsAndFiles")) : h.view.style(s.body).children(
				context.connectors.length > 0 && h.text.key("apps-label").style(s.label).prop("role", "heading").children(t(h, "workRail.connectors")),
				...context.connectors.map((c) =>
					h.view.key(`app:${c.id}`).style(s.row).prop("accessible", true).prop("accessibilityLabel", c.access === undefined ? c.name : `${c.name}, ${c.access}`).children(
						h.view.style({ ...s.appMark, backgroundColor: theme.choice[c.mark.tone] }).children(h.text.style(s.appLetter).children(c.mark.letter)),
						h.text.style(s.rowName).prop("numberOfLines", 1).children(c.name),
						c.access !== undefined && h.text.style(s.access).children(c.access),
					)),
				context.folder !== undefined && h.text.key("folder-label").style(s.label).prop("role", "heading").children(t(h, "workRail.folder")),
				context.folder !== undefined && h.view.key("folder").style(s.row).children(
					Icon(h, "folder", { size: 16, color: theme.color.faint }),
					h.text.style(s.rowName).prop("numberOfLines", 1).children(context.folder),
				),
				files.length > 0 && h.text.key("files-label").style(s.label).prop("role", "heading").children(t(h, "workRail.filesRead")),
				...files.map((f) =>
					h.view.key(`file:${f.id}`).style(s.row).children(
						Icon(h, "doc", { size: 16, color: theme.color.faint }),
						h.text.style({ ...s.rowName, ...s.file }).prop("numberOfLines", 1).prop("ellipsizeMode", "middle").children(f.name),
					)),
			),
		}),
	)
}
