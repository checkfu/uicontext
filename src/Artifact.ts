import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { contract } from "./agent/Agent.ts"
import { buttonStyle } from "./Button.ts"
import { CopyButton } from "./CopyButton.ts"
import { Popover, PopoverTrigger } from "./Popover.ts"
import { sx, liveRegion } from "./Sx.ts"
import { relativeTime } from "./domain/Time.ts"
import { SegmentedControl } from "./SegmentedControl.ts"
import { tint } from "./tints.stylex.ts"
import { color, corner, density, elevation, font, motion, space, stroke, weight, family, state } from "./tokens.stylex.ts"
import { Attribution, AttributionData } from "./Attribution.ts"
import { safeHref } from "./Blocks.ts"
import { Prose } from "./Prose.ts"
import { iconStroke } from "./IconStroke.ts"
import { Spoken } from "./Spoken.ts"
import { countLabel, labels, localeSource } from "./Locale.ts"
import { artifactLabels } from "./locale/en/artifact.ts"
import { sheen } from "./Motion.ts"

const { t } = labels(artifactLabels)

// Artifact: something an agent produced (a document, deck, spreadsheet, chart, page, image, video,
// pull request) as a card, and a viewer for it.
//
// - `ArtifactCard`: a card in a thread, a tile in a grid (with a preview), or a row in a list. The
//   title is a real link when the artifact has a URL, and a button that opens it in the app when it
//   doesn't. It shows generating, ready, draft, failed, blocked by content rules, deleted and
//   unavailable, who or what made it, and where (a thread, a task). Its actions (edit, share,
//   download, pin, delete) are the app's; the ones marked consequential confirm for agents.
// - `ArtifactViewer`: the artifact open: header with version picker and actions, a notice for its
//   state (deleted, changed since you opened it, pending edits), and its content: an image, a video,
//   Markdown, a sandboxed frame for a hosted page, or the `body` slot (Editor, a table, a chart).
// - `ArtifactLink`: the card in an AI reply that opens what it made beside the conversation.
// - `ArtifactPanel`: that artifact beside the conversation, as its Preview or its Code, with its
//   versions, when it was edited, Copy and Download.

// An artifact's status is the object's own lifecycle (is it there, can it be opened), not an
// execution: the run that makes it has a RunStatus; this says what the file itself is now.
export const ArtifactStatus = /* @__PURE__ */ Schema.Literals(["generating", "ready", "draft", "failed", "blocked", "deleted", "unavailable"])
export type ArtifactStatus = typeof ArtifactStatus.Type

export const ArtifactAction = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	label: Schema.String,
	/** destructive or outward (delete, publish, share publicly): agents name it and a person confirms */
	consequential: Schema.optional(Schema.Boolean),
	tone: Schema.optional(Schema.Literals(["neutral", "accent", "danger"])),
})
export type ArtifactAction = typeof ArtifactAction.Type

export const ArtifactOrigin = /* @__PURE__ */ Schema.Struct({ label: Schema.String, href: Schema.optional(Schema.String) })

// Each kind's mark, drawn on a 16-pixel grid with a 1.5 stroke: a page, a slide, a grid, bars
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
const kindPath = (kind: string) => kindPaths.get(kind) ?? PAGE
const kindMark = <M>(h: Html.H<M>, kind: string, size: number) =>
	h.svg
		.attrs({ viewBox: "0 0 16 16", width: String(size), height: String(size), fill: "none", "aria-hidden": "true" })
		.children(
			h.path.attrs({ d: kindPath(kind), stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", "stroke-linejoin": "round", ...sx(iconStroke.w150) }),
		)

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
		borderRadius: corner.card,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: { default: color.panel, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.raised } },
		boxShadow: elevation.card,
		color: color.fg,
		maxWidth: 480,
		minWidth: 0,
		transitionProperty: "background-color, box-shadow",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	tile: { flexDirection: "column", alignItems: "stretch", gap: space.sm, padding: 0, overflow: "hidden", maxWidth: "none" },
	row: { borderWidth: 0, borderRadius: corner.control, paddingBlock: space.sm, maxWidth: "none", boxShadow: "none", backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } } },
	gone: { color: color.faint, backgroundColor: color.panel },
	icon: {
		display: "flex",
		alignItems: "center",
		justifyContent: "center",
		flexShrink: 0,
		width: 40,
		height: 40,
		borderRadius: corner.control,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
		color: color.muted,
		fontSize: font.xs,
		fontWeight: weight.medium,
	},
	iconSmall: { width: 28, height: 28 },
	preview: {
		position: "relative",
		aspectRatio: "16 / 10",
		backgroundColor: color.raised,
		borderBottomWidth: stroke.hairline,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		overflow: "hidden",
		display: "flex",
		alignItems: "center",
		justifyContent: "center",
	},
	image: { width: "100%", height: "100%", objectFit: "cover", display: "block" },
	placeholderKind: { display: "flex", color: color.faint },
	shimmer: {
		position: "absolute",
		inset: 0,
	},
	body: { display: "flex", flexDirection: "column", gap: space.xxs, minWidth: 0, flexGrow: 1 },
	tileBody: { paddingInline: space.md, paddingBottom: space.md },
	title: {
		margin: 0,
		fontSize: font.base,
		fontWeight: weight.medium,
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
		"::after": { content: '""', position: "absolute", inset: 0, borderRadius: corner.card },
		":focus-visible::after": { outline: `${stroke.focus} solid ${color.focusRing}`, outlineOffset: stroke.focusGap },
	},
	meta: { display: "flex", alignItems: "center", gap: space.sm, fontSize: font.xs, color: color.muted, minWidth: 0, flexWrap: "wrap", fontVariantNumeric: "tabular-nums" },
	status: { fontWeight: weight.medium },
	agentText: { color: color.agent },
	dangerText: { color: color.danger },
	warnText: { color: color.warning },
	origin: { position: "relative", zIndex: 1, color: color.muted, textDecorationLine: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } } },
	progress: { width: "100%", height: 3, accentColor: color.fg },
	actions: { position: "relative", zIndex: 1, display: "flex", alignItems: "center", gap: space.xxs, flexShrink: 0 },
	more: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		width: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		height: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		padding: 0,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: { default: color.muted, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } },
		fontSize: font.lg,
		cursor: "pointer",
		transitionProperty: "background-color, color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	menu: { display: "flex", flexDirection: "column", minWidth: 160 },
	menuItem: {
		display: "flex",
		alignItems: "center",
		height: density.control,
		paddingInline: space.md,
		borderWidth: 0,
		borderRadius: `calc(${corner.control} - 2px)`,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover }, ":focus-visible": color.hover },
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
		borderRadius: corner.control,
		boxShadow: `${elevation.control}, inset 0 0 0 ${stroke.hairline} ${color.line}`,
	},
	// viewer
	viewer: {
		display: "flex",
		flexDirection: "column",
		minHeight: 0,
		borderRadius: corner.card,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
		boxShadow: elevation.card,
		overflow: "clip",
	},
	viewerHead: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		minHeight: density.header,
		paddingBlock: space.sm,
		paddingInline: space.lg,
		borderBottomWidth: stroke.hairline,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		flexWrap: "wrap",
	},
	viewerTitle: { margin: 0, fontSize: font.base, fontWeight: weight.semibold, letterSpacing: "-0.01em", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 },
	spacer: { flexGrow: 1 },
	select: {
		height: `calc(${density.control} - 4px)`,
		paddingInline: space.sm,
		borderRadius: corner.control,
		borderWidth: stroke.control,
		borderStyle: "solid",
		borderColor: { default: color.controlLine, ":focus-visible": color.fg },
		backgroundColor: color.panel,
		color: color.fg,
		fontFamily: "inherit",
		fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" },
		outline: { default: "none", ":focus": "2px solid transparent" },
		boxShadow: { default: "none", ":focus-visible": `0 0 0 3px ${tint.fgWash}` },
	},
	notice: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		flexWrap: "wrap",
		paddingBlock: space.sm,
		paddingInline: space.lg,
		fontSize: font.sm,
		borderBottomWidth: stroke.hairline,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
	},
	// the notice reads as a quiet band; only its text carries the tone
	info: { backgroundColor: color.raised, color: color.muted },
	warning: { backgroundColor: color.raised, color: color.warning },
	danger: { backgroundColor: color.raised, color: color.danger },
	content: { padding: space.xl, overflow: "auto", overscrollBehavior: "contain", minHeight: 120 },
	flush: { padding: 0 },
	codeWrap: { display: "flex", flexDirection: "column", minWidth: 0 },
	codeBar: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		minHeight: `calc(${density.header} - 12px)`,
		paddingInline: space.lg,
		borderBottomWidth: stroke.hairline,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		backgroundColor: color.raised,
	},
	codeName: { fontFamily: family.mono, fontSize: font.xs, color: color.fg, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 },
	code: {
		margin: 0,
		paddingBlock: space.md,
		overflow: "auto",
		overscrollBehavior: "contain",
		maxHeight: "70dvh",
		fontFamily: family.mono,
		fontSize: font.sm,
		lineHeight: 1.6,
		fontVariantLigatures: "none",
		tabSize: 2,
		color: color.fg,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
	},
	codeLine: { display: "block", paddingInlineEnd: space.xl, whiteSpace: "pre" },
	lineNo: {
		fontVariantNumeric: "tabular-nums",
		display: "inline-block",
		minWidth: "3.5ch",
		paddingInline: space.md,
		marginInlineEnd: space.sm,
		textAlign: "end",
		color: color.faint,
		userSelect: "none",
	},
	media: { display: "block", maxWidth: "100%", maxHeight: "70dvh", marginInline: "auto" },
	frame: { display: "block", width: "100%", minHeight: 480, borderWidth: 0, backgroundColor: "white" },
	empty: { padding: space.xxl, textAlign: "center", color: color.muted, fontSize: font.base },
	footer: {
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		paddingBlock: space.sm,
		paddingInline: space.lg,
		borderTopWidth: stroke.hairline,
		borderTopStyle: "solid",
		borderTopColor: color.line,
	},
})

const domId = (prefix: string, id: string) => `${prefix}-${id.replaceAll(/[^a-zA-Z0-9_-]/gu, "-")}`
const gone = (s: ArtifactStatus) => s === "deleted" || s === "unavailable"

// ---------------------------------------------------------------------------
// Card
// ---------------------------------------------------------------------------

export const ArtifactCardProps = /* @__PURE__ */ Schema.Struct({
	/** the id agents see this card by; `artifact:<id>` when left out */
	agentId: Schema.optional(Schema.String),
	/** identifies the artifact in the events it sends */
	id: Schema.String,
	/** document, deck, spreadsheet, chart, dashboard, image, video, page, report, pull-request, code, file, or the app's word */
	kind: Schema.String,
	/** the artifact's name: "Q3 planning deck" */
	title: Schema.String,
	/** where it opens: a real link. Without one, opening asks the app (`RequestedOpen`). */
	href: Schema.optional(Schema.String),
	/** generating, ready, draft, failed, blocked, deleted or unavailable; "ready" by default */
	status: Schema.optional(ArtifactStatus),
	/** "Version 3 · edited 2 minutes ago", "12 slides" */
	detail: Schema.optional(Schema.String),
	/** for failed and blocked: why, as a sentence */
	notice: Schema.optional(Schema.String),
	/** 0 to 1, while generating */
	progress: Schema.optional(Schema.Number),
	/** a thumbnail for the tile */
	preview: Schema.optional(Schema.Struct({ src: Schema.String, alt: Schema.String })),
	/** who made it, for whom, and how */
	attribution: Schema.optional(AttributionData),
	/** where it was made: a thread, a task, a run */
	origin: Schema.optional(ArtifactOrigin),
	/** what the menu offers: Download, Share, Delete */
	actions: Schema.optional(Schema.Array(ArtifactAction)),
	/** a card, a tile with a preview, or a compact row; "card" by default */
	layout: Schema.optional(Schema.Literals(["card", "tile", "row"])),
	/** marks the artifact as pinned */
	pinned: Schema.optional(Schema.Boolean),
})
export type ArtifactCardProps = typeof ArtifactCardProps.Type

const CardModel = /* @__PURE__ */ Schema.Struct({ menuOpen: Schema.Boolean })
type CardModel = typeof CardModel.Type

export const ArtifactCardMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ClickedOpen: {},
	ClickedAction: { action: Schema.String },
	ToggledMenu: { open: Schema.Boolean },
})

export const ArtifactEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** the person opened an artifact that has no `href` */
	RequestedOpen: { id: Schema.String },
	/** the person picked one of `actions` */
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
		readonly onOpenChange: (open: boolean) => M
		readonly onAction: (action: string) => M
	},
) => {
	const menuId = domId("artifact-menu", options.id)
	return [
		PopoverTrigger(h, { target: menuId, style: styles.more })
			.attrs({ "aria-label": t(h, "artifact.actionsForTitle", { title: options.title }), title: t(h, "artifact.actions") })
			.children(h.span.attrs({ "aria-hidden": "true" }).children("⋯")),
		Popover(h, {
			id: menuId,
			open: options.open,
			onOpenChange: options.onOpenChange,
			placement: "bottom-end",
			label: t(h, "artifact.actionsForTitle", { title: options.title }),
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
	h.span.attrs({ "aria-hidden": "true", ...sx(styles.icon, small && styles.iconSmall) }).children(kindMark(h, kind, small ? 14 : 18))

export const ArtifactCard = /* @__PURE__ */ Html.component({
	name: "ArtifactCard",
	props: ArtifactCardProps,
	model: CardModel,
	message: ArtifactCardMessage,
	events: ArtifactEvents,
	reads: { locale: localeSource },
}).make({
	init: () => ({ menuOpen: false }),
	subscriptions: ($) => [ArtifactCardAgent($)],
	update: {
		ClickedOpen: ($) => (openable($.props) ? $.emit(ArtifactEvents.RequestedOpen({ id: $.props.id })) : $.model),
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
			p.pinned === true && h.span.children(t(h, "artifact.pinned")),
			p.detail !== undefined && h.span.children(p.detail),
			p.attribution !== undefined && Attribution(h, { ...p.attribution, iconOnly: true }),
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
				onOpenChange: (open) => ArtifactCardMessage.ToggledMenu({ open }),
				onAction: (action) => ArtifactCardMessage.ClickedAction({ action }),
			})
		const progress =
			status === "generating" &&
			p.progress !== undefined &&
			h.progress.attrs({ max: "1", value: String(p.progress), "aria-label": t(h, "artifact.titleGenerating", { title: p.title }), ...sx(styles.progress) })
		if (layout === "tile") {
			return h.article.attrs({ "aria-label": p.title, ...sx(styles.card, styles.tile, gone(status) && styles.gone) }).children(
				h.div
					.attrs(sx(styles.preview))
					.children(
						p.preview !== undefined && status !== "blocked"
							? h.img.attrs({ src: p.preview.src, alt: p.preview.alt, loading: "lazy", ...sx(styles.image) })
							: h.span.attrs({ "aria-hidden": "true", ...sx(styles.placeholderKind) }).children(kindMark(h, p.kind, 32)),
						status === "generating" && h.span.attrs({ "aria-hidden": "true", ...sx(styles.shimmer, sheen) }),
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

export const ArtifactContent = /* @__PURE__ */ Schema.Union([
	Schema.TaggedStruct("Image", { src: Schema.String, alt: Schema.String }),
	Schema.TaggedStruct("Video", { src: Schema.String, poster: Schema.optional(Schema.String), captions: Schema.optional(Schema.String) }),
	Schema.TaggedStruct("Markdown", { text: Schema.String }),
	/** a hosted page, in a sandboxed frame: scripts run, but not as this app's origin */
	Schema.TaggedStruct("Frame", { src: Schema.String, title: Schema.String }),
	/** source code, shown as written with line numbers, and a Copy button */
	Schema.TaggedStruct("Code", { text: Schema.String, language: Schema.optional(Schema.String), filename: Schema.optional(Schema.String) }),
])
export type ArtifactContent = typeof ArtifactContent.Type

export const ArtifactNotice = /* @__PURE__ */ Schema.Struct({
	tone: Schema.Literals(["info", "warning", "danger"]),
	text: Schema.String,
	/** its choices, sent as `RequestedAction`: "Reload", "Keep editing" */
	actions: Schema.optional(Schema.Array(ArtifactAction)),
})

export const ArtifactViewerProps = /* @__PURE__ */ Schema.Struct({
	/** the id agents see this viewer by; derived from `id` when left out */
	agentId: Schema.optional(Schema.String),
	/** identifies the artifact in the events it sends */
	id: Schema.String,
	/** document, deck, spreadsheet, image, page, code, or the app's word */
	kind: Schema.String,
	/** the artifact's name, as the viewer's heading */
	title: Schema.String,
	/** generating, ready, draft, failed, blocked, deleted or unavailable; "ready" by default */
	status: Schema.optional(ArtifactStatus),
	/** a line under the title: "Version 3 · edited 2 minutes ago" */
	detail: Schema.optional(Schema.String),
	/** earlier versions to switch between, newest first */
	versions: Schema.optional(Schema.Array(Schema.Struct({ id: Schema.String, label: Schema.String }))),
	/** the id of the version shown */
	version: Schema.optional(Schema.String),
	/** what the toolbar offers: Download, Share, Delete */
	actions: Schema.optional(Schema.Array(ArtifactAction)),
	/** a banner above the content, with its own actions: "Someone else edited this" */
	notice: Schema.optional(ArtifactNotice),
	/** what to show; leave out and fill the `body` slot instead (an editor, a table) */
	content: Schema.optional(ArtifactContent),
	/** unsaved edits: Save and Discard show, sent as `RequestedAction` "save" and "discard" */
	pendingEdits: Schema.optional(Schema.Number),
	/** who made it, for whom, and how */
	attribution: Schema.optional(AttributionData),
	/** where it was made: a thread, a task, a run */
	origin: Schema.optional(ArtifactOrigin),
})
export type ArtifactViewerProps = typeof ArtifactViewerProps.Type

const ViewerModel = /* @__PURE__ */ Schema.Struct({ menuOpen: Schema.Boolean })
type ViewerModel = typeof ViewerModel.Type

export const ArtifactViewerMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ClickedAction: { action: Schema.String },
	PickedVersion: { version: Schema.String },
	ToggledMenu: { open: Schema.Boolean },
})

export const ArtifactViewerEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** the person picked an action, a notice's action, Save or Discard */
	RequestedAction: { id: Schema.String, action: Schema.String },
	/** the person picked another version from `versions` */
	RequestedPickVersion: { id: Schema.String, version: Schema.String },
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
			text: props.content?._tag === "Markdown" || props.content?._tag === "Code" ? props.content.text.slice(0, 600) : null,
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
		PickedVersion: {
			description: "Show another version, by id",
			enabled: (_model, props) => (props.versions ?? []).length > 1,
			check: (_model, props, m: { readonly version: string }) =>
				(props.versions ?? []).some((v) => v.id === m.version) ? undefined : `No version ${m.version}.`,
			settled: (_model, props, m: { readonly version: string }) => props.version === m.version,
		},
	},
})

export const ArtifactViewer = /* @__PURE__ */ Html.component({
	name: "ArtifactViewer",
	props: ArtifactViewerProps,
	model: ViewerModel,
	message: ArtifactViewerMessage,
	events: ArtifactViewerEvents,
	reads: { locale: localeSource },
	slots: ["body"],
}).make({
	init: () => ({ menuOpen: false }),
	subscriptions: ($) => [ArtifactViewerAgent($)],
	update: {
		ClickedAction: ($, { action }) =>
			viewerActions($.props).some((a) => a.id === action)
				? $.evolve({ menuOpen: false }).emit(ArtifactViewerEvents.RequestedAction({ id: $.props.id, action }))
				: $.evolve({ menuOpen: false }),
		PickedVersion: ($, { version }) =>
			($.props.versions ?? []).some((v) => v.id === version) && version !== $.props.version
				? $.emit(ArtifactViewerEvents.RequestedPickVersion({ id: $.props.id, version }))
				: $.model,
		ToggledMenu: ($, { open }) => $.evolve({ menuOpen: open }),
	},
	view: (h, model) => {
		const p = h.props
		const status = p.status ?? "ready"
		const versions = p.versions ?? []
		const actions = gone(status) ? [] : (p.actions ?? [])
		const [primary, ...rest] = actions
		const button = (a: ArtifactAction, emphasis: "solid" | "ghost" | "outline", label?: string) =>
			h.button
				.key(a.id)
				.attrs({
					type: "button",
					...sx(...buttonStyle({ size: "sm", emphasis, tone: a.tone === "danger" ? "danger" : emphasis === "solid" ? "accent" : "neutral" })),
				})
				.on("click", ArtifactViewerMessage.ClickedAction({ action: a.id }))
				.children(label ?? a.label)
		const content = (() => {
			if (status === "deleted") return h.p.attrs(sx(styles.empty)).children(t(h, "artifact.thisWasDeleted"))
			if (status === "unavailable") return h.p.attrs(sx(styles.empty)).children(t(h, "artifact.thisIsnTAvailable"))
			if (status === "generating") return h.p.attrs({ role: "status", ...sx(styles.empty) }).children(t(h, "artifact.generating"))
			if (status === "blocked") return h.p.attrs({ role: "alert", ...sx(styles.empty, styles.dangerText) }).children(t(h, "artifact.blockedByContentRules"))
			if (status === "failed") return h.p.attrs({ role: "alert", ...sx(styles.empty, styles.dangerText) }).children(t(h, "artifact.thisCouldnTBe"))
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
				case "Code": {
					const lines = c.text.replace(/\n$/u, "").split("\n")
					return h.div.attrs(sx(styles.flush, styles.codeWrap)).children(
						h.div.attrs(sx(styles.codeBar)).children(
							h.span.attrs(sx(styles.codeName)).children((c.filename ?? c.language) ?? t(h, "artifact.code")),
							h.span.attrs(sx(styles.meta)).children(countLabel(h, lines.length, "line")),
							h.span.attrs(sx(styles.spacer)),
							CopyButton(h, { key: "copy", props: { value: c.text, label: t(h, "artifact.copy"), accessibleName: `Copy ${c.filename ?? p.title}` } }),
						),
						h.pre
							.attrs({ dir: "ltr", tabindex: "0", role: "region", "aria-label": c.filename ?? p.title, ...sx(styles.code) })
							.children(
								h.code.attrs({ "data-language": c.language }).children(
									...lines.map((line, i) =>
										h.span.key(String(i)).attrs(sx(styles.codeLine)).children(
											h.span.attrs({ "aria-hidden": "true", ...sx(styles.lineNo) }).children(String(i + 1)),
											`${line}\n`,
										)),
								),
							),
					)
				}
				case "Frame": {
					const src = safeHref(c.src)
					return src === undefined
						? h.p.attrs(sx(styles.empty)).children(t(h, "artifact.thisPageCanT"))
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
				status === "draft" && h.span.attrs(sx(styles.meta, styles.warnText)).children(t(h, "artifact.draft")),
				p.detail !== undefined && h.span.attrs(sx(styles.meta)).children(p.detail),
				h.span.attrs(sx(styles.spacer)),
				versions.length > 1 &&
					h.select
						.attrs({ "aria-label": t(h, "artifact.version"), ...sx(styles.select) })
						.on("change", ({ value }) => ArtifactViewerMessage.PickedVersion({ version: value }))
						.children(...versions.map((v) => h.option.key(v.id).attrs({ value: v.id }).selected(v.id === p.version).children(v.label))),
				...rest.slice(0, 2).map((a) => button(a, "ghost")),
				rest.length > 2 &&
					actionMenu(h, {
						id: `${p.id}-viewer`,
						title: p.title,
						actions: rest.slice(2),
						open: model.menuOpen,
						onOpenChange: (open) => ArtifactViewerMessage.ToggledMenu({ open }),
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
			((p.pendingEdits ?? 0) > 0 || p.attribution !== undefined || p.origin !== undefined) &&
				h.footer.attrs(sx(styles.footer)).children(
					p.attribution !== undefined && Attribution(h, { ...p.attribution, iconOnly: true }),
					p.origin !== undefined &&
						(p.origin.href === undefined || safeHref(p.origin.href) === undefined
							? h.span.attrs(sx(styles.meta)).children(p.origin.label)
							: h.a.attrs({ href: safeHref(p.origin.href), ...sx(styles.meta, styles.origin) }).children(p.origin.label)),
					h.span.attrs(sx(styles.spacer)),
					h.span.attrs({ role: "status", ...sx(liveRegion.quiet, styles.meta) }).children((p.pendingEdits ?? 0) > 0 ? countLabel(h, p.pendingEdits ?? 0, "unsavedEdit") : null),
					(p.pendingEdits ?? 0) > 0 && button(DISCARD, "ghost", t(h, "artifact.discard")),
					(p.pendingEdits ?? 0) > 0 && button(SAVE, "solid", t(h, "artifact.save")),
				),
		)
	},
})

// ---------------------------------------------------------------------------
// Link: the card in a reply that opens the artifact beside the conversation
// ---------------------------------------------------------------------------

const linkStyles = stylex.create({
	link: {
		position: "relative",
		display: "flex",
		alignItems: "center",
		gap: space.lg,
		boxSizing: "border-box",
		width: "min(100%, 26rem)",
		minWidth: 0,
		padding: 0,
		paddingInlineEnd: space.lg,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: { default: color.line, ":is([aria-pressed=true])": color.controlLine },
		borderRadius: `calc(${corner.control} + 4px)`,
		backgroundColor: { default: color.panel, "@media (hover: hover) and (pointer: fine)": { default: color.panel, ":hover": color.raised }, ":is([aria-pressed=true])": color.raised },
		color: color.fg,
		fontFamily: "inherit",
		textAlign: "start",
		cursor: "pointer",
		overflow: "hidden",
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "background-color, border-color, transform",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
	},
	mark: {
		display: "grid",
		placeItems: "center",
		flexShrink: 0,
		alignSelf: "stretch",
		width: 52,
		minHeight: 56,
		borderInlineEndWidth: stroke.hairline,
		borderInlineEndStyle: "solid",
		borderInlineEndColor: color.line,
		backgroundColor: color.raised,
		color: color.muted,
	},
	text: { display: "flex", flexDirection: "column", gap: 2, minWidth: 0, paddingBlock: space.md },
	title: { fontSize: font.base, fontWeight: weight.semibold, letterSpacing: "-0.01em", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	detail: { fontSize: font.sm, color: color.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" },
	writing: { color: color.agent },
})

/**
 * An artifact as a reply shows it: its kind's mark, its title and one line ("Document · Version 2",
 * "Writing…"). The whole card is a button that sends `onOpen`; `open` marks the one showing in the
 * panel beside the conversation.
 */
export const ArtifactLink = <M>(
	h: Html.H<M>,
	options: {
		readonly kind: string
		readonly title: string
		/** "Document · Version 2"; "Click to open" when left out */
		readonly detail?: string | undefined
		readonly onOpen: M
		/** it's the one open beside the conversation */
		readonly open?: boolean | undefined
		/** still being written */
		readonly writing?: boolean | undefined
	},
) =>
	h.button
		.attrs({
			type: "button",
			"aria-pressed": options.open === true ? "true" : "false",
			...sx(linkStyles.link),
		})
		.on("click", options.onOpen)
		.children(...Spoken(h, `${options.title}, ${options.writing === true ? "being written" : (options.detail ?? "open")}`,
			h.span.attrs(sx(linkStyles.mark)).children(kindMark(h, options.kind, 20)),
			h.span.attrs(sx(linkStyles.text)).children(
				h.span.attrs(sx(linkStyles.title)).children(options.title),
				h.span.attrs(sx(linkStyles.detail, options.writing && linkStyles.writing)).children(
					options.writing === true ? t(h, "artifact.writing") : (options.detail ?? t(h, "artifact.clickToOpen")),
				),
			),
		))

// ---------------------------------------------------------------------------
// Panel: the artifact open beside the conversation, as its Preview or its Code
// ---------------------------------------------------------------------------

/** How the panel previews an artifact: a sandboxed page, rendered Markdown, or the app's own view. */
export const ArtifactPreview = /* @__PURE__ */ Schema.Literals(["frame", "markdown", "slot", "none"])
export type ArtifactPreview = typeof ArtifactPreview.Type

/** The preview a language gets when the app doesn't say: pages and pictures in a frame, Markdown as a document. */
export const previewOf = (language: string | undefined): ArtifactPreview =>
	language === "html" || language === "svg" ? "frame" : language === "markdown" || language === "md" ? "markdown" : "none"

const extensions: Readonly<Record<string, string>> = { html: "html", svg: "svg", markdown: "md", md: "md", typescript: "ts", ts: "ts", tsx: "tsx", javascript: "js", js: "js", python: "py", sql: "sql", css: "css", json: "json", csv: "csv" }
const mediaTypes: Readonly<Record<string, string>> = { html: "text/html", svg: "image/svg+xml", md: "text/markdown", json: "application/json", csv: "text/csv" }

/** The file a download saves: the title as a name, with the language's extension. */
export const artifactFilename = (title: string, language: string | undefined) => {
	const base = title.toLowerCase().replaceAll(/[^a-z0-9]+/gu, "-").replaceAll(/^-|-$/gu, "") || "artifact"
	return `${base}.${extensions[language ?? ""] ?? "txt"}`
}

/** A link target that downloads `text` as a file, built without touching the page. */
export const downloadHref = (text: string, filename: string) =>
	`data:${mediaTypes[filename.split(".").at(-1) ?? ""] ?? "text/plain"};charset=utf-8,${encodeURIComponent(text)}`

/** What a run of code is, for its color. */
export type CodeRunKind = "plain" | "comment" | "string" | "tag" | "number" | "keyword"

// a few kinds of words, colored, so code reads at a glance
const TOKENS = /(\/\/[^\n]*|\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->|#[^\n]*)|("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\.)*`)|(<\/?[A-Za-z][\w-]*|\/?>)|\b(\d[\d_.]*)\b|\b(import|export|from|const|let|var|function|return|if|else|for|while|async|await|new|class|extends|type|interface|true|false|null|undefined|def|select|where|order|by|group|and|or|not|in|as)\b/giu

/** One line of code as colored runs: comments, strings, tags, numbers and keywords. */
export const codeRuns = (line: string, language: string | undefined): ReadonlyArray<{ readonly text: string; readonly kind: CodeRunKind }> => {
	const runs: Array<{ readonly text: string; readonly kind: CodeRunKind }> = []
	const markup = language === "html" || language === "svg" || language === "xml"
	let last = 0
	for (const match of line.matchAll(TOKENS)) {
		const [whole, comment, string, tag, number, keyword] = match
		// "#" starts a comment only in languages that use it; tags only in markup; keywords only in code
		if (comment !== undefined && comment.startsWith("#") && language !== "python" && language !== "sh") continue
		if (tag !== undefined && !markup) continue
		if (keyword !== undefined && markup) continue
		if (match.index > last) runs.push({ text: line.slice(last, match.index), kind: "plain" })
		runs.push({ text: whole, kind: comment !== undefined ? "comment" : string !== undefined ? "string" : tag !== undefined ? "tag" : number !== undefined ? "number" : "keyword" })
		last = match.index + whole.length
	}
	if (last < line.length) runs.push({ text: line.slice(last), kind: "plain" })
	return runs
}

export const ArtifactPanelProps = /* @__PURE__ */ Schema.Struct({
	/** the id agents see this panel by; derived from `id` when left out */
	agentId: Schema.optional(Schema.String),
	/** identifies the artifact in the events it sends */
	id: Schema.String,
	/** document, page, chart, code, or the app's word */
	kind: Schema.String,
	title: Schema.String,
	/** what the artifact is, as written: the HTML, the Markdown, the code */
	source: Schema.String,
	/** html, svg, markdown, ts, python…: picks the preview and the download's extension */
	language: Schema.optional(Schema.String),
	/** how Preview shows it; from `language` when left out. "slot" shows the `preview` slot. */
	preview: Schema.optional(ArtifactPreview),
	/** which side shows; Preview when there is one */
	view: Schema.optional(Schema.Literals(["preview", "code"])),
	/** every version, oldest first */
	versions: Schema.optional(Schema.Array(Schema.Struct({ id: Schema.String, label: Schema.String }))),
	/** the version shown; the newest when left out */
	version: Schema.optional(Schema.String),
	/** when the shown version was written, and the time now, for "Edited 2 minutes ago" */
	editedAt: Schema.optional(Schema.String),
	now: Schema.optional(Schema.String),
	/** still being written: Code follows it, and Preview waits for the end */
	writing: Schema.optional(Schema.Boolean),
})
export type ArtifactPanelProps = typeof ArtifactPanelProps.Type

export const ArtifactPanelMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ClickedView: { view: Schema.Literals(["preview", "code"]) },
	ClickedVersion: { direction: Schema.Literals(["previous", "next"]) },
	ClickedClose: {},
})

export const ArtifactPanelEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** show the preview or the code */
	RequestedView: { id: Schema.String, view: Schema.Literals(["preview", "code"]) },
	/** show another version */
	RequestedPickVersion: { id: Schema.String, version: Schema.String },
	RequestedClose: { id: Schema.String },
})

const panelPreview = (p: ArtifactPanelProps) => p.preview ?? previewOf(p.language)
const panelView = (p: ArtifactPanelProps) => (panelPreview(p) === "none" ? "code" : (p.view ?? "preview"))
const versionAt = (p: ArtifactPanelProps) => {
	const versions = p.versions ?? []
	const index = versions.findIndex((v) => v.id === p.version)
	return { versions, index: index < 0 ? versions.length - 1 : index }
}

const PanelModel = /* @__PURE__ */ Schema.Struct({})
type PanelModel = typeof PanelModel.Type

const ArtifactPanelAgent = contract({
	component: "ArtifactPanel",
	message: ArtifactPanelMessage,
	id: (props: ArtifactPanelProps) => props.agentId ?? `artifact-panel:${props.id}`,
	label: (_model: PanelModel, props) => props.title,
	snapshot: {
		schema: Schema.Struct({ kind: Schema.String, title: Schema.String, view: Schema.String, version: Schema.NullOr(Schema.String), versions: Schema.Number, source: Schema.String }),
		from: (_model, props) => ({
			kind: props.kind,
			title: props.title,
			view: panelView(props),
			version: props.version ?? props.versions?.at(-1)?.id ?? null,
			versions: (props.versions ?? []).length,
			source: props.source.slice(0, 1_200),
		}),
	},
	actions: {
		ClickedView: {
			description: "Show the preview or the code",
			enabled: (_model, props) => panelPreview(props) !== "none",
			settled: (_model, props, m: { readonly view: "preview" | "code" }) => panelView(props) === m.view,
		},
		ClickedVersion: {
			description: "Show the previous or the next version",
			enabled: (_model, props) => (props.versions ?? []).length > 1,
		},
		ClickedClose: { description: "Close the panel" },
	},
})

const panelStyles = stylex.create({
	panel: {
		display: "flex",
		flexDirection: "column",
		height: "100%",
		minHeight: 0,
		minWidth: 0,
		boxSizing: "border-box",
		borderRadius: corner.card,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
		overflow: "hidden",
	},
	head: { display: "flex", alignItems: "center", gap: space.md, minHeight: density.header, paddingInlineStart: space.lg, paddingInlineEnd: space.sm, borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	title: { flexGrow: 1, minWidth: 0, margin: 0, fontSize: font.base, fontWeight: weight.semibold, letterSpacing: "-0.01em", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	iconButton: {
		display: "grid",
		placeItems: "center",
		flexShrink: 0,
		width: density.control,
		height: density.control,
		padding: 0,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover": color.hover } },
		color: { default: color.muted, ":disabled": color.faint },
		cursor: { default: "pointer", ":disabled": "default" },
		opacity: { default: 1, ":disabled": state.disabled },
		textDecoration: "none",
		transform: { default: "none", ":active:not(:disabled)": `scale(${motion.press})` },
		transitionProperty: "background-color, transform",
		transitionDuration: motion.fast,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	body: { position: "relative", flexGrow: 1, minHeight: 0, overflow: "auto", overscrollBehavior: "contain", containerType: "inline-size" },
	frame: { display: "block", width: "100%", height: "100%", minHeight: 320, borderWidth: 0, backgroundColor: "white" },
	document: { boxSizing: "border-box", maxWidth: "44rem", marginInline: "auto", paddingBlock: space.xxl, paddingInline: { default: "40px", "@container (max-width: 520px)": space.xl } },
	slot: { boxSizing: "border-box", height: "100%", padding: space.xl },
	waiting: { display: "grid", placeItems: "center", height: "100%", minHeight: 200, margin: 0, color: color.muted, fontSize: font.sm },
	// the code reads light on dark in either theme
	code: {
		colorScheme: "dark",
		boxSizing: "border-box",
		minHeight: "100%",
		margin: 0,
		paddingBlock: space.lg,
		backgroundColor: color.panel,
		color: color.fg,
		fontFamily: family.mono,
		fontSize: font.sm,
		lineHeight: 1.65,
		fontVariantLigatures: "none",
		tabSize: 2,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: `calc(-1 * ${stroke.focusGap})`,
	},
	line: { display: "block", paddingInlineEnd: space.xl, whiteSpace: "pre" },
	lineNo: { display: "inline-block", minWidth: "3ch", paddingInline: space.md, marginInlineEnd: space.sm, textAlign: "end", color: color.faint, userSelect: "none", fontVariantNumeric: "tabular-nums" },
	comment: { color: color.faint, fontStyle: "italic" },
	string: { color: color.success },
	tag: { color: color.info },
	number: { color: color.warning },
	keyword: { color: color.done },
	foot: { display: "flex", alignItems: "center", gap: space.xs, minHeight: 48, paddingInlineStart: space.sm, paddingInlineEnd: space.sm, borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line, fontSize: font.sm, color: color.muted },
	versions: { display: "inline-flex", alignItems: "center", gap: 2, flexShrink: 0, fontVariantNumeric: "tabular-nums" },
	versionText: { minWidth: "4ch", textAlign: "center", whiteSpace: "nowrap" },
	edited: { minWidth: 0, paddingInlineStart: space.sm, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" },
	spacer: { flexGrow: 1 },
})

const panelIcon = <M>(h: Html.H<M>, d: string, size = 16) =>
	h.svg.attrs({ viewBox: "0 0 16 16", width: String(size), height: String(size), fill: "none", "aria-hidden": "true" }).children(
		h.path.attrs({ d, stroke: "currentColor", "stroke-width": "1.4", "stroke-linecap": "round", "stroke-linejoin": "round", ...sx(iconStroke.w140) }),
	)

/**
 * An artifact open beside the conversation: its title, Preview and Code, and a close button; under
 * it, its versions, when it was last edited, Copy and Download. A page or a picture previews in a
 * sandboxed frame that can't reach the app, Markdown as a document, and anything else through the
 * `preview` slot (a chart the app draws). The app keeps which side and which version show.
 */
export const ArtifactPanel = /* @__PURE__ */ Html.component({
	name: "ArtifactPanel",
	props: ArtifactPanelProps,
	model: PanelModel,
	message: ArtifactPanelMessage,
	events: ArtifactPanelEvents,
	reads: { locale: localeSource },
	slots: ["preview"],
}).make({
	init: () => ({}),
	subscriptions: ($) => [ArtifactPanelAgent($)],
	update: {
		ClickedView: ($, { view }) =>
			panelView($.props) === view || panelPreview($.props) === "none" ? $.model : $.emit(ArtifactPanelEvents.RequestedView({ id: $.props.id, view })),
		ClickedVersion: ($, { direction }) => {
			const { versions, index } = versionAt($.props)
			const next = versions[index + (direction === "previous" ? -1 : 1)]
			return next === undefined ? $.model : $.emit(ArtifactPanelEvents.RequestedPickVersion({ id: $.props.id, version: next.id }))
		},
		ClickedClose: ($) => $.emit(ArtifactPanelEvents.RequestedClose({ id: $.props.id })),
	},
	view: (h) => {
		const p = h.props
		const preview = panelPreview(p)
		const view = panelView(p)
		const { versions, index } = versionAt(p)
		const filename = artifactFilename(p.title, p.language)
		const lines = p.source.replace(/\n$/u, "").split("\n")
		const body = (() => {
			if (view === "code") {
				return h.pre.key("code").attrs({ tabindex: "0", "aria-label": t(h, "artifact.titleCode", { title: p.title }), ...sx(panelStyles.code) }).children(
					h.code.attrs({ "data-language": p.language }).children(
						...lines.map((line, i) =>
							h.span.key(String(i)).attrs(sx(panelStyles.line)).children(
								h.span.attrs({ "aria-hidden": "true", ...sx(panelStyles.lineNo) }).children(String(i + 1)),
								...codeRuns(line, p.language).map((run) => (run.kind === "plain" ? run.text : h.span.attrs(sx(panelStyles[run.kind])).children(run.text))),
								"\n",
							)),
					),
				)
			}
			if (p.writing === true) return h.p.key("writing").attrs({ role: "status", ...sx(panelStyles.waiting) }).children(t(h, "artifact.writingThePreviewShows"))
			switch (preview) {
				case "frame":
					return h.iframe.key("frame").attrs({ title: p.title, sandbox: "allow-scripts", srcdoc: p.source, referrerpolicy: "no-referrer", ...sx(panelStyles.frame) })
				case "markdown":
					return h.article.key("document").attrs(sx(panelStyles.document)).children(Prose(h, p.source))
				default:
					return h.div.key("slot").attrs(sx(panelStyles.slot)).children(h.slots.preview)
			}
		})()
		return h.section.attrs({ "aria-label": p.title, ...sx(panelStyles.panel) }).children(
			h.header.attrs(sx(panelStyles.head)).children(
				h.h2.attrs({ title: p.title, ...sx(panelStyles.title) }).children(p.title),
				preview !== "none" &&
					SegmentedControl(h, {
						key: "view",
						label: t(h, "artifact.show"),
						size: "sm",
						value: view,
						options: [{ value: "preview", label: t(h, "artifact.preview") }, { value: "code", label: t(h, "artifact.code") }],
						onChange: (value) => ArtifactPanelMessage.ClickedView({ view: value === "code" ? "code" : "preview" }),
					}),
				h.button
					.attrs({ type: "button", "aria-label": t(h, "artifact.closeTitle", { title: p.title }), title: t(h, "artifact.close"), ...sx(panelStyles.iconButton) })
					.on("click", ArtifactPanelMessage.ClickedClose())
					.children(panelIcon(h, "M4.5 4.5l7 7m0-7-7 7")),
			),
			h.div.attrs(sx(panelStyles.body)).children(body),
			h.footer.attrs(sx(panelStyles.foot)).children(
				versions.length > 1 &&
					h.div.attrs({ role: "group", "aria-label": t(h, "artifact.versionNOfLength", { n: index + 1, length: versions.length }), ...sx(panelStyles.versions) }).children(
						h.button
							.attrs({ type: "button", "aria-label": t(h, "artifact.previousVersion"), title: t(h, "artifact.previousVersion"), ...sx(panelStyles.iconButton) })
							.disabled(index <= 0)
							.on("click", ArtifactPanelMessage.ClickedVersion({ direction: "previous" }))
							.children(panelIcon(h, "M10 3.5 5.5 8l4.5 4.5", 14)),
						h.span.attrs({ "aria-hidden": "true", ...sx(panelStyles.versionText) }).children(versions[index]?.label ?? ""),
						h.button
							.attrs({ type: "button", "aria-label": t(h, "artifact.nextVersion"), title: t(h, "artifact.nextVersion"), ...sx(panelStyles.iconButton) })
							.disabled(index >= versions.length - 1)
							.on("click", ArtifactPanelMessage.ClickedVersion({ direction: "next" }))
							.children(panelIcon(h, "M6 3.5 10.5 8 6 12.5", 14)),
					),
				h.span.attrs(sx(panelStyles.edited)).children(
					p.writing === true ? t(h, "artifact.writing") : (p.editedAt === undefined ? "" : t(h, "artifact.editedRelativetime", { relativeTime: relativeTime(p.editedAt, p.now) })),
				),
				h.span.attrs(sx(panelStyles.spacer)),
				CopyButton(h, { key: "copy", props: { value: p.source, label: t(h, "artifact.copy"), accessibleName: `Copy ${p.title}` } }),
				h.a
					.attrs({ href: downloadHref(p.source, filename), download: filename, "aria-label": t(h, "artifact.downloadFilename", { filename }), title: t(h, "artifact.download"), ...sx(panelStyles.iconButton) })
					.children(panelIcon(h, "M8 2.5v8M4.75 7.25 8 10.5l3.25-3.25M3 13h10")),
			),
		)
	},
})
