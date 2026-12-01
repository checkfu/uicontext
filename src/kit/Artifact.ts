import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { contract } from "../agent/Agent.ts"
import { buttonStyle } from "../Button.ts"
import { Popover, PopoverTrigger } from "../Popover.ts"
import { sx } from "../Sx.ts"
import { color, font, motion, radius, shadow, space } from "../tokens.stylex.ts"
import { Attribution, AttributionData } from "./Attribution.ts"
import { safeHref } from "./Blocks.ts"
import { Prose } from "./Prose.ts"

// K-ARTIFACT: something an agent produced (a document, deck, spreadsheet, chart, page, image, video,
// pull request) as a card, and a viewer for it.
//
// - `ArtifactCard`: a card in a thread, a tile in a grid (with a preview), or a row in a list. The
//   title is a real link when the artifact has a URL, and a button that opens it in the app when it
//   doesn't. It shows generating, ready, draft, failed, blocked by content rules, deleted and
//   unavailable, who or what made it, and where (a thread, a task). Its actions (edit, share,
//   download, pin, delete) are the app's; the ones marked consequential confirm for agents.
// - `ArtifactViewer`: the artifact open: header with version picker and actions, a notice for its
//   state (deleted, changed since you opened it, pending edits), and its content: an image, a video,
//   Markdown, a sandboxed frame for a hosted page, or the `body` slot (K-EDITOR, a table, a chart).

export const ArtifactStatus = Schema.Literals(["generating", "ready", "draft", "failed", "blocked", "deleted", "unavailable"])
export type ArtifactStatus = typeof ArtifactStatus.Type

export const ArtifactAction = Schema.Struct({
	id: Schema.String,
	label: Schema.String,
	/** destructive or outward (delete, publish, share publicly): agents name it and a person confirms */
	consequential: Schema.optional(Schema.Boolean),
	tone: Schema.optional(Schema.Literals(["neutral", "accent", "danger"])),
})
export type ArtifactAction = typeof ArtifactAction.Type

export const ArtifactOrigin = Schema.Struct({ label: Schema.String, href: Schema.optional(Schema.String) })

const kindLabels: ReadonlyMap<string, string> = new Map([
	["document", "Doc"],
	["deck", "Deck"],
	["spreadsheet", "Sheet"],
	["model", "Model"],
	["chart", "Chart"],
	["dashboard", "Dash"],
	["image", "Image"],
	["video", "Video"],
	["page", "Page"],
	["report", "Report"],
	["pull-request", "PR"],
	["code", "Code"],
	["file", "File"],
	["app", "App"],
])
const kindLabel = (kind: string) => kindLabels.get(kind) ?? `${kind.slice(0, 1).toUpperCase()}${kind.slice(1, 5)}`

const statusText: Record<ArtifactStatus, string> = {
	generating: "Generating…",
	ready: "",
	draft: "Draft",
	failed: "Failed",
	blocked: "Blocked by content rules",
	deleted: "Deleted",
	unavailable: "Not available",
}

const styles = stylex.create({
	card: {
		position: "relative",
		display: "flex",
		alignItems: "center",
		gap: space.lg,
		padding: space.md,
		borderRadius: radius.lg,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: { default: color.panel, ":hover": color.raised },
		boxShadow: shadow.sm,
		color: color.fg,
		maxWidth: 480,
		minWidth: 0,
		transitionProperty: "background-color, box-shadow",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	tile: { flexDirection: "column", alignItems: "stretch", gap: space.sm, padding: 0, overflow: "hidden", maxWidth: "none" },
	row: { borderWidth: 0, borderRadius: radius.md, paddingBlock: space.sm, maxWidth: "none", boxShadow: "none", backgroundColor: { default: "transparent", ":hover": color.hover } },
	gone: { opacity: 0.6, backgroundColor: color.panel },
	icon: {
		display: "flex",
		alignItems: "center",
		justifyContent: "center",
		flexShrink: 0,
		width: 40,
		height: 40,
		borderRadius: radius.md,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 1px ${color.line}`,
		color: color.muted,
		fontSize: font.xs,
		fontWeight: 500,
	},
	iconSmall: { width: 28, height: 28, fontSize: "10px" },
	preview: {
		position: "relative",
		aspectRatio: "16 / 10",
		backgroundColor: color.raised,
		borderBottomWidth: 1,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		overflow: "hidden",
		display: "flex",
		alignItems: "center",
		justifyContent: "center",
	},
	image: { width: "100%", height: "100%", objectFit: "cover", display: "block" },
	placeholderKind: { fontSize: font.lg, fontWeight: 600, color: color.faint },
	shimmer: {
		position: "absolute",
		inset: 0,
		backgroundImage: `linear-gradient(100deg, transparent 30%, color-mix(in srgb, ${color.fg} 6%, transparent) 50%, transparent 70%)`,
		backgroundSize: "200% 100%",
		animationName: { default: stylex.keyframes({ "0%": { backgroundPosition: "120% 0" }, "100%": { backgroundPosition: "-120% 0" } }), "@media (prefers-reduced-motion: reduce)": "none" },
		animationDuration: "1.6s",
		animationIterationCount: "infinite",
	},
	body: { display: "flex", flexDirection: "column", gap: space.xxs, minWidth: 0, flexGrow: 1 },
	tileBody: { paddingInline: space.md, paddingBottom: space.md },
	title: {
		margin: 0,
		fontSize: font.base,
		fontWeight: 500,
		letterSpacing: "-0.01em",
		color: color.fg,
		overflow: "hidden",
		textOverflow: "ellipsis",
		whiteSpace: "nowrap",
		textDecoration: "none",
	},
	// the title's link or button covers the card, so the whole card opens it
	stretch: {
		padding: 0,
		borderWidth: 0,
		backgroundColor: "transparent",
		fontFamily: "inherit",
		textAlign: "start",
		cursor: "pointer",
		outline: { default: "none", ":focus": "2px solid transparent" },
		"::after": { content: '""', position: "absolute", inset: 0, borderRadius: radius.lg },
		":focus-visible::after": { outline: `2px solid ${color.focusRing}`, outlineOffset: 2 },
	},
	meta: { display: "flex", alignItems: "center", gap: space.sm, fontSize: font.xs, color: color.muted, minWidth: 0, flexWrap: "wrap" },
	status: { fontWeight: 500 },
	agentText: { color: color.agent },
	dangerText: { color: color.danger },
	warnText: { color: color.warning },
	origin: { position: "relative", zIndex: 1, color: color.muted, textDecorationLine: { default: "none", ":hover": "underline" } },
	progress: { width: "100%", height: 3, accentColor: color.fg },
	actions: { position: "relative", zIndex: 1, display: "flex", alignItems: "center", gap: space.xxs, flexShrink: 0 },
	more: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		width: 28,
		height: 28,
		padding: 0,
		borderWidth: 0,
		borderRadius: radius.md,
		backgroundColor: { default: "transparent", ":hover": color.hover },
		color: { default: color.muted, ":hover": color.fg },
		fontSize: font.lg,
		cursor: "pointer",
		transitionProperty: "background-color, color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	menu: { display: "flex", flexDirection: "column", minWidth: 160 },
	menuItem: {
		display: "flex",
		alignItems: "center",
		height: 32,
		paddingInline: space.md,
		borderWidth: 0,
		borderRadius: radius.sm,
		backgroundColor: { default: "transparent", ":hover": color.hover, ":focus-visible": color.hover },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.sm,
		textAlign: "start",
		cursor: "pointer",
		outline: { default: "none", ":focus": "2px solid transparent" },
	},
	tileActions: {
		position: "absolute",
		top: space.sm,
		insetInlineEnd: space.sm,
		zIndex: 1,
		backgroundColor: color.overlay,
		borderRadius: radius.md,
		boxShadow: `${shadow.sm}, inset 0 0 0 1px ${color.line}`,
	},
	// viewer
	viewer: {
		display: "flex",
		flexDirection: "column",
		minHeight: 0,
		borderRadius: radius.lg,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
		boxShadow: shadow.sm,
		overflow: "hidden",
	},
	viewerHead: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		minHeight: 52,
		paddingBlock: space.sm,
		paddingInline: space.lg,
		borderBottomWidth: 1,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		flexWrap: "wrap",
	},
	viewerTitle: { margin: 0, fontSize: font.base, fontWeight: 600, letterSpacing: "-0.01em", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 },
	spacer: { flexGrow: 1 },
	select: {
		height: 28,
		paddingInline: space.sm,
		borderRadius: radius.md,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: { default: color.controlLine, ":focus-visible": color.fg },
		backgroundColor: color.panel,
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.sm,
		outline: { default: "none", ":focus": "2px solid transparent" },
		boxShadow: { default: "none", ":focus-visible": `0 0 0 3px color-mix(in srgb, ${color.fg} 8%, transparent)` },
	},
	notice: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		flexWrap: "wrap",
		paddingBlock: space.sm,
		paddingInline: space.lg,
		fontSize: font.sm,
		borderBottomWidth: 1,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
	},
	// the notice reads as a quiet band; only its text carries the tone
	info: { backgroundColor: color.raised, color: color.muted },
	warning: { backgroundColor: color.raised, color: color.warning },
	danger: { backgroundColor: color.raised, color: color.danger },
	content: { padding: space.xl, overflow: "auto", minHeight: 120 },
	flush: { padding: 0 },
	media: { display: "block", maxWidth: "100%", maxHeight: "70vh", marginInline: "auto" },
	frame: { display: "block", width: "100%", minHeight: 480, borderWidth: 0, backgroundColor: "white" },
	empty: { padding: space.xxl, textAlign: "center", color: color.muted, fontSize: font.base },
	footer: {
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		paddingBlock: space.sm,
		paddingInline: space.lg,
		borderTopWidth: 1,
		borderTopStyle: "solid",
		borderTopColor: color.line,
	},
})

const domId = (prefix: string, id: string) => `${prefix}-${id.replaceAll(/[^a-zA-Z0-9_-]/gu, "-")}`
const gone = (s: ArtifactStatus) => s === "deleted" || s === "unavailable"

// ---------------------------------------------------------------------------
// Card
// ---------------------------------------------------------------------------

export const ArtifactCardProps = Schema.Struct({
	agentId: Schema.optional(Schema.String),
	id: Schema.String,
	/** document, deck, spreadsheet, chart, dashboard, image, video, page, report, pull-request, code, file, or the app's word */
	kind: Schema.String,
	title: Schema.String,
	/** where it opens: a real link. Without one, opening asks the app (`Opened`). */
	href: Schema.optional(Schema.String),
	status: Schema.optional(ArtifactStatus),
	/** "Version 3 · edited 2 minutes ago", "12 slides" */
	detail: Schema.optional(Schema.String),
	/** for failed and blocked: why, as a sentence */
	notice: Schema.optional(Schema.String),
	/** 0 to 1, while generating */
	progress: Schema.optional(Schema.Number),
	/** a thumbnail for the tile */
	preview: Schema.optional(Schema.Struct({ src: Schema.String, alt: Schema.String })),
	by: Schema.optional(AttributionData),
	/** where it was made: a thread, a task, a run */
	origin: Schema.optional(ArtifactOrigin),
	actions: Schema.optional(Schema.Array(ArtifactAction)),
	layout: Schema.optional(Schema.Literals(["card", "tile", "row"])),
	pinned: Schema.optional(Schema.Boolean),
})
export type ArtifactCardProps = typeof ArtifactCardProps.Type

const CardModel = Schema.Struct({ menuOpen: Schema.Boolean })
type CardModel = typeof CardModel.Type

export const ArtifactCardMessage = UiSchema.TaggedEnum({
	ClickedOpen: {},
	ClickedAction: { action: Schema.String },
	ToggledMenu: { open: Schema.Boolean },
})

export const ArtifactEvents = UiSchema.TaggedEnum({
	Opened: { id: Schema.String },
	RequestedAction: { id: Schema.String, action: Schema.String },
})

const openable = (p: ArtifactCardProps) => (p.status ?? "ready") === "ready" || p.status === "draft"

const ArtifactCardAgent = contract({
	component: "Artifact",
	message: ArtifactCardMessage,
	id: (props: ArtifactCardProps) => props.agentId ?? `artifact:${props.id}`,
	label: (_model: CardModel, props) => props.title,
	snapshot: {
		schema: Schema.Struct({
			kind: Schema.String,
			title: Schema.String,
			status: Schema.String,
			href: Schema.NullOr(Schema.String),
			detail: Schema.NullOr(Schema.String),
		}),
		from: (_model, props) => ({
			kind: props.kind,
			title: props.title,
			status: props.status ?? "ready",
			href: props.href ?? null,
			detail: props.detail ?? null,
		}),
	},
	choices: (_model, props) => (props.actions ?? []).map((a) => ({ value: a.id, label: a.label })),
	actions: {
		ClickedOpen: { description: "Open it in the app", enabled: (_model, props) => openable(props) && props.href === undefined },
		ClickedAction: {
			description: "Run one of its actions by id (see page_query); some need a person to confirm",
			enabled: (_model, props) => (props.actions ?? []).length > 0 && !gone(props.status ?? "ready"),
			check: (_model, props, m: { readonly action: string }) =>
				(props.actions ?? []).some((a) => a.id === m.action) ? undefined : `${m.action} isn't one of its actions.`,
			consequential: (_model, props, m: { readonly action: string }) =>
				(props.actions ?? []).find((a) => a.id === m.action)?.consequential === true,
			target: (_model, props) => ({ id: props.id, title: props.title, status: props.status ?? "ready" }),
		},
	},
})

const actionMenu = <M>(
	h: Html.H<M>,
	options: {
		readonly id: string
		readonly title: string
		readonly actions: ReadonlyArray<ArtifactAction>
		readonly open: boolean
		readonly onToggle: (open: boolean) => M
		readonly onAction: (action: string) => M
	},
) => {
	const menuId = domId("artifact-menu", options.id)
	return [
		PopoverTrigger(h, { target: menuId, style: styles.more })
			.attrs({ "aria-label": `Actions for ${options.title}`, title: "Actions" })
			.children(h.span.attrs({ "aria-hidden": "true" }).children("⋯")),
		Popover(h, {
			id: menuId,
			open: options.open,
			onToggle: options.onToggle,
			placement: "bottom-end",
			label: `Actions for ${options.title}`,
			children: [
				h.div.attrs(sx(styles.menu)).children(
				...options.actions.map((a) =>
					h.button
						.key(a.id)
						.attrs({ type: "button", ...sx(styles.menuItem, a.tone === "danger" && styles.dangerText) })
						.on("click", options.onAction(a.id))
						.children(a.label),
				),
				),
			],
		}),
	]
}

const kindIcon = <M>(h: Html.H<M>, kind: string, small = false) =>
	h.span.attrs({ "aria-hidden": "true", ...sx(styles.icon, small && styles.iconSmall) }).children(kindLabel(kind))

export const ArtifactCard = Html.component({
	name: "ArtifactCard",
	props: ArtifactCardProps,
	model: CardModel,
	message: ArtifactCardMessage,
	events: ArtifactEvents,
}).make({
	init: () => ({ menuOpen: false }),
	subscriptions: ($) => [ArtifactCardAgent($)],
	update: {
		ClickedOpen: ($) => (openable($.props) ? $.emit(ArtifactEvents.Opened({ id: $.props.id })) : $.model),
		ClickedAction: ($, { action }) =>
			(($.props.actions ?? []).some((a) => a.id === action) && !gone($.props.status ?? "ready"))
				? $.evolve({ menuOpen: false }).emit(ArtifactEvents.RequestedAction({ id: $.props.id, action }))
				: $.evolve({ menuOpen: false }),
		ToggledMenu: ($, { open }) => $.evolve({ menuOpen: open }),
	},
	view: (h, model) => {
		const p = h.props
		const status = p.status ?? "ready"
		const layout = p.layout ?? "card"
		const href = p.href === undefined ? undefined : safeHref(p.href)
		const canOpen = openable(p)
		const title =
			canOpen && href !== undefined
				? h.a.attrs({ href, ...sx(styles.title, styles.stretch) }).children(p.title)
				: canOpen
					? h.button
							.attrs({ type: "button", ...sx(styles.title, styles.stretch) })
							.on("click", ArtifactCardMessage.ClickedOpen())
							.children(p.title)
					: h.span.attrs(sx(styles.title)).children(p.title)
		const word = statusText[status]
		const meta = h.div.attrs(sx(styles.meta)).children(
			word !== "" &&
				h.span
					.attrs({
						role: status === "failed" || status === "blocked" ? "alert" : "status",
						...sx(
							styles.status,
							status === "generating" && styles.agentText,
							(status === "failed" || status === "blocked") && styles.dangerText,
							status === "draft" && styles.warnText,
						),
					})
					.children(p.notice !== undefined && (status === "failed" || status === "blocked") ? p.notice : word),
			p.pinned === true && h.span.children("Pinned"),
			p.detail !== undefined && h.span.children(p.detail),
			p.by !== undefined && Attribution(h, { ...p.by, compact: true }),
			p.origin !== undefined &&
				(p.origin.href === undefined || safeHref(p.origin.href) === undefined
					? h.span.children(p.origin.label)
					: h.a.attrs({ href: safeHref(p.origin.href), ...sx(styles.origin) }).children(p.origin.label)),
		)
		const actions = (p.actions ?? []).length > 0 && !gone(status)
		const menu =
			actions &&
			actionMenu(h, {
				id: p.id,
				title: p.title,
				actions: p.actions ?? [],
				open: model.menuOpen,
				onToggle: (open) => ArtifactCardMessage.ToggledMenu({ open }),
				onAction: (action) => ArtifactCardMessage.ClickedAction({ action }),
			})
		const progress =
			status === "generating" &&
			p.progress !== undefined &&
			h.progress.attrs({ max: "1", value: String(p.progress), "aria-label": `${p.title}: generating`, ...sx(styles.progress) })
		if (layout === "tile") {
			return h.article.attrs({ "aria-label": p.title, ...sx(styles.card, styles.tile, gone(status) && styles.gone) }).children(
				h.div
					.attrs(sx(styles.preview))
					.children(
						p.preview !== undefined && status !== "blocked"
							? h.img.attrs({ src: p.preview.src, alt: p.preview.alt, loading: "lazy", ...sx(styles.image) })
							: h.span.attrs({ "aria-hidden": "true", ...sx(styles.placeholderKind) }).children(kindLabel(p.kind)),
						status === "generating" && h.span.attrs({ "aria-hidden": "true", ...sx(styles.shimmer) }),
					),
				menu !== false && h.div.attrs(sx(styles.tileActions)).children(...menu),
				h.div.attrs(sx(styles.body, styles.tileBody)).children(title, meta, progress),
			)
		}
		return h.article
			.attrs({ "aria-label": p.title, ...sx(styles.card, layout === "row" && styles.row, gone(status) && styles.gone) })
			.children(
				kindIcon(h, p.kind, layout === "row"),
				h.div.attrs(sx(styles.body)).children(title, meta, progress),
				menu !== false && h.div.attrs(sx(styles.actions)).children(...menu),
			)
	},
})

// ---------------------------------------------------------------------------
// Viewer
// ---------------------------------------------------------------------------

export const ArtifactContent = Schema.Union([
	Schema.TaggedStruct("Image", { src: Schema.String, alt: Schema.String }),
	Schema.TaggedStruct("Video", { src: Schema.String, poster: Schema.optional(Schema.String), captions: Schema.optional(Schema.String) }),
	Schema.TaggedStruct("Markdown", { text: Schema.String }),
	/** a hosted page, in a sandboxed frame: scripts run, but not as this app's origin */
	Schema.TaggedStruct("Frame", { src: Schema.String, title: Schema.String }),
])
export type ArtifactContent = typeof ArtifactContent.Type

export const ArtifactNotice = Schema.Struct({
	tone: Schema.Literals(["info", "warning", "danger"]),
	text: Schema.String,
	/** its choices, sent as `RequestedAction`: "Reload", "Keep editing" */
	actions: Schema.optional(Schema.Array(ArtifactAction)),
})

export const ArtifactViewerProps = Schema.Struct({
	agentId: Schema.optional(Schema.String),
	id: Schema.String,
	kind: Schema.String,
	title: Schema.String,
	status: Schema.optional(ArtifactStatus),
	detail: Schema.optional(Schema.String),
	versions: Schema.optional(Schema.Array(Schema.Struct({ id: Schema.String, label: Schema.String }))),
	version: Schema.optional(Schema.String),
	actions: Schema.optional(Schema.Array(ArtifactAction)),
	notice: Schema.optional(ArtifactNotice),
	/** what to show; leave out and fill the `body` slot instead (an editor, a table) */
	content: Schema.optional(ArtifactContent),
	/** unsaved edits: Save and Discard show, sent as `RequestedAction` "save" and "discard" */
	pendingEdits: Schema.optional(Schema.Number),
	by: Schema.optional(AttributionData),
	origin: Schema.optional(ArtifactOrigin),
})
export type ArtifactViewerProps = typeof ArtifactViewerProps.Type

const ViewerModel = Schema.Struct({ menuOpen: Schema.Boolean })
type ViewerModel = typeof ViewerModel.Type

export const ArtifactViewerMessage = UiSchema.TaggedEnum({
	ClickedAction: { action: Schema.String },
	ChoseVersion: { version: Schema.String },
	ToggledMenu: { open: Schema.Boolean },
})

export const ArtifactViewerEvents = UiSchema.TaggedEnum({
	RequestedAction: { id: Schema.String, action: Schema.String },
	ChoseVersion: { id: Schema.String, version: Schema.String },
})

const SAVE: ArtifactAction = { id: "save", label: "Save", tone: "accent" }
const DISCARD: ArtifactAction = { id: "discard", label: "Discard", consequential: true }

/** Every action the viewer shows right now: its own, the notice's, and save and discard. */
const viewerActions = (p: { readonly actions?: ReadonlyArray<ArtifactAction> | undefined; readonly notice?: typeof ArtifactNotice.Type | undefined; readonly pendingEdits?: number | undefined; readonly status?: ArtifactStatus | undefined }) => [
	...(gone(p.status ?? "ready") ? [] : (p.actions ?? [])),
	...(p.notice?.actions ?? []),
	...((p.pendingEdits ?? 0) > 0 ? [SAVE, DISCARD] : []),
]

const ArtifactViewerAgent = contract({
	component: "ArtifactViewer",
	message: ArtifactViewerMessage,
	id: (props: ArtifactViewerProps) => props.agentId ?? `artifact-viewer:${props.id}`,
	label: (_model: ViewerModel, props) => props.title,
	snapshot: {
		schema: Schema.Struct({
			kind: Schema.String,
			title: Schema.String,
			status: Schema.String,
			version: Schema.NullOr(Schema.String),
			notice: Schema.NullOr(Schema.String),
			pendingEdits: Schema.Number,
			text: Schema.NullOr(Schema.String),
		}),
		from: (_model, props) => ({
			kind: props.kind,
			title: props.title,
			status: props.status ?? "ready",
			version: props.version ?? null,
			notice: props.notice?.text ?? null,
			pendingEdits: props.pendingEdits ?? 0,
			text: props.content?._tag === "Markdown" ? props.content.text.slice(0, 600) : null,
		}),
	},
	choices: (_model, props) => [
		...viewerActions(props).map((a) => ({ value: a.id, label: a.label })),
		...(props.versions ?? []).map((v) => ({ value: `version:${v.id}`, label: `Version ${v.label}` })),
	],
	actions: {
		ClickedAction: {
			description: "Run one of the viewer's actions by id (see page_query); some need a person to confirm",
			enabled: (_model, props) => viewerActions(props).length > 0,
			check: (_model, props, m: { readonly action: string }) =>
				viewerActions(props).some((a) => a.id === m.action) ? undefined : `${m.action} isn't available.`,
			consequential: (_model, props, m: { readonly action: string }) =>
				viewerActions(props).find((a) => a.id === m.action)?.consequential === true,
			target: (_model, props) => ({ id: props.id, version: props.version ?? null, pendingEdits: props.pendingEdits ?? 0 }),
		},
		ChoseVersion: {
			description: "Show another version, by id",
			enabled: (_model, props) => (props.versions ?? []).length > 1,
			check: (_model, props, m: { readonly version: string }) =>
				(props.versions ?? []).some((v) => v.id === m.version) ? undefined : `No version ${m.version}.`,
			settled: (_model, props, m: { readonly version: string }) => props.version === m.version,
		},
	},
})

export const ArtifactViewer = Html.component({
	name: "ArtifactViewer",
	props: ArtifactViewerProps,
	model: ViewerModel,
	message: ArtifactViewerMessage,
	events: ArtifactViewerEvents,
	slots: ["body"],
}).make({
	init: () => ({ menuOpen: false }),
	subscriptions: ($) => [ArtifactViewerAgent($)],
	update: {
		ClickedAction: ($, { action }) =>
			viewerActions($.props).some((a) => a.id === action)
				? $.evolve({ menuOpen: false }).emit(ArtifactViewerEvents.RequestedAction({ id: $.props.id, action }))
				: $.evolve({ menuOpen: false }),
		ChoseVersion: ($, { version }) =>
			($.props.versions ?? []).some((v) => v.id === version) && version !== $.props.version
				? $.emit(ArtifactViewerEvents.ChoseVersion({ id: $.props.id, version }))
				: $.model,
		ToggledMenu: ($, { open }) => $.evolve({ menuOpen: open }),
	},
	view: (h, model) => {
		const p = h.props
		const status = p.status ?? "ready"
		const versions = p.versions ?? []
		const actions = gone(status) ? [] : (p.actions ?? [])
		const [primary, ...rest] = actions
		const button = (a: ArtifactAction, emphasis: "solid" | "ghost" | "outline") =>
			h.button
				.key(a.id)
				.attrs({
					type: "button",
					...sx(...buttonStyle({ size: "sm", emphasis, tone: a.tone === "danger" ? "danger" : emphasis === "solid" ? "accent" : "neutral" })),
				})
				.on("click", ArtifactViewerMessage.ClickedAction({ action: a.id }))
				.children(a.label)
		const content = (() => {
			if (status === "deleted") return h.p.attrs(sx(styles.empty)).children("This was deleted.")
			if (status === "unavailable") return h.p.attrs(sx(styles.empty)).children("This isn't available. It may have been deleted, or you don't have access.")
			if (status === "generating") return h.p.attrs({ role: "status", ...sx(styles.empty) }).children("Generating…")
			if (status === "blocked") return h.p.attrs({ role: "alert", ...sx(styles.empty, styles.dangerText) }).children("Blocked by content rules.")
			if (status === "failed") return h.p.attrs({ role: "alert", ...sx(styles.empty, styles.dangerText) }).children("This couldn't be made.")
			const c = p.content
			if (c === undefined) return h.div.attrs(sx(styles.content)).children(h.slots.body)
			switch (c._tag) {
				case "Image":
					return h.div.attrs(sx(styles.content)).children(h.img.attrs({ src: c.src, alt: c.alt, ...sx(styles.media) }))
				case "Video":
					return h.div
						.attrs(sx(styles.content))
						.children(
							h.video
								.attrs({ src: c.src, poster: c.poster, controls: "", preload: "metadata", "aria-label": p.title, ...sx(styles.media) })
								.children(c.captions !== undefined && h.track.attrs({ kind: "captions", src: c.captions, default: "" })),
						)
				case "Markdown":
					return h.div.attrs(sx(styles.content)).children(Prose(h, c.text))
				case "Frame": {
					const src = safeHref(c.src)
					return src === undefined
						? h.p.attrs(sx(styles.empty)).children("This page can't be shown.")
						: h.div.attrs(sx(styles.content, styles.flush)).children(
								h.iframe.attrs({
									src,
									title: c.title,
									sandbox: "allow-scripts allow-popups allow-forms",
									referrerpolicy: "no-referrer",
									loading: "lazy",
									...sx(styles.frame),
								}),
							)
				}
			}
		})()
		return h.section.attrs({ "aria-label": p.title, ...sx(styles.viewer) }).children(
			h.header.attrs(sx(styles.viewerHead)).children(
				kindIcon(h, p.kind, true),
				h.h2.attrs(sx(styles.viewerTitle)).children(p.title),
				status === "draft" && h.span.attrs(sx(styles.meta, styles.warnText)).children("Draft"),
				p.detail !== undefined && h.span.attrs(sx(styles.meta)).children(p.detail),
				h.span.attrs(sx(styles.spacer)),
				versions.length > 1 &&
					h.select
						.attrs({ "aria-label": "Version", ...sx(styles.select) })
						.on("change", ({ value }) => ArtifactViewerMessage.ChoseVersion({ version: value }))
						.children(...versions.map((v) => h.option.key(v.id).attrs({ value: v.id }).selected(v.id === p.version).children(v.label))),
				...rest.slice(0, 2).map((a) => button(a, "ghost")),
				rest.length > 2 &&
					actionMenu(h, {
						id: `${p.id}-viewer`,
						title: p.title,
						actions: rest.slice(2),
						open: model.menuOpen,
						onToggle: (open) => ArtifactViewerMessage.ToggledMenu({ open }),
						onAction: (action) => ArtifactViewerMessage.ClickedAction({ action }),
					}),
				primary !== undefined && button(primary, "solid"),
			),
			p.notice !== undefined &&
				h.div
					.attrs({
						role: p.notice.tone === "info" ? "status" : "alert",
						...sx(styles.notice, p.notice.tone === "info" ? styles.info : p.notice.tone === "warning" ? styles.warning : styles.danger),
					})
					.children(
						h.span.children(p.notice.text),
						h.span.attrs(sx(styles.spacer)),
						...(p.notice.actions ?? []).map((a, i) => button(a, i === 0 ? "outline" : "ghost")),
					),
			content,
			((p.pendingEdits ?? 0) > 0 || p.by !== undefined || p.origin !== undefined) &&
				h.footer.attrs(sx(styles.footer)).children(
					p.by !== undefined && Attribution(h, { ...p.by, compact: true }),
					p.origin !== undefined &&
						(p.origin.href === undefined || safeHref(p.origin.href) === undefined
							? h.span.attrs(sx(styles.meta)).children(p.origin.label)
							: h.a.attrs({ href: safeHref(p.origin.href), ...sx(styles.meta, styles.origin) }).children(p.origin.label)),
					h.span.attrs(sx(styles.spacer)),
					(p.pendingEdits ?? 0) > 0 &&
						h.span.attrs({ role: "status", ...sx(styles.meta) }).children(`${p.pendingEdits} unsaved ${p.pendingEdits === 1 ? "edit" : "edits"}`),
					(p.pendingEdits ?? 0) > 0 && button(DISCARD, "ghost"),
					(p.pendingEdits ?? 0) > 0 && button(SAVE, "solid"),
				),
		)
	},
})
