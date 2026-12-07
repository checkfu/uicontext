import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "./agent/Agent.ts"
import { buttonStyle } from "./Button.ts"
import { formatCount, formatNumber, middleTruncate } from "./domain/Format.ts"
import { sx } from "./Sx.ts"
import { tint } from "./tints.stylex.ts"
import { color, corner, density, elevation, font, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { DiffStat, sumChanges } from "./DiffStat.ts"
import { iconStroke } from "./IconStroke.ts"
import { countLabel, labels, localeOf, localeSource } from "./Locale.ts"
import { changeSummaryLabels } from "./locale/en/changeSummary.ts"

const { t } = labels(changeSummaryLabels)

// Changed Files Summary: what an agent's turn changed, as one card at the end of it. "Edited 16 files
// +824 −317" with Review, then the files with the most change first, each with its own stat, and
// "+14 more" for the rest. A file's folder is quiet and its name is whole; a long path loses its
// middle. A new file says so. Pressing a file asks to open it (`RequestedOpen`); Review asks for the
// whole change (`RequestedReview`).
//
//   ChangeSummary(h, { key: turn.id, props: { id: turn.id, files }, onEmit: { RequestedReview: ..., RequestedOpen: ... } })

export const ChangedFileStat = /* @__PURE__ */ Schema.Struct({
	path: Schema.String,
	additions: Schema.Number,
	deletions: Schema.Number,
	status: Schema.optional(Schema.Literals(["added", "modified", "removed", "renamed"])),
	/** the person hasn't looked at this file's change yet */
	unseen: Schema.optional(Schema.Boolean),
})
export type ChangedFileStat = typeof ChangedFileStat.Type

export const ChangeSummaryProps = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	files: Schema.Array(ChangedFileStat),
	/** files shown before "+N more"; 3 by default */
	limit: Schema.optional(Schema.Number),
	/** "Review" by default; leave `can` without "review" for no button */
	reviewLabel: Schema.optional(Schema.String),
	/** "review" shows the button; "open" makes each file a button */
	can: Schema.optional(Schema.Array(Schema.Literals(["review", "open"]))),
	agentId: Schema.optional(Schema.String),
	locale: Schema.optional(Schema.String),
})
export type ChangeSummaryProps = typeof ChangeSummaryProps.Type

const ChangeSummaryModel = /* @__PURE__ */ Schema.Struct({ expanded: Schema.Boolean })
type ChangeSummaryModel = typeof ChangeSummaryModel.Type

const ChangeSummaryMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ClickedReview: {},
	ClickedFile: { path: Schema.String },
	ClickedMore: {},
})

export const ChangeSummaryEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** review the whole change */
	RequestedReview: { id: Schema.String },
	/** open one file's change */
	RequestedOpen: { id: Schema.String, path: Schema.String },
})

const can = (props: ChangeSummaryProps, what: "review" | "open") => (props.can ?? ["review", "open"]).includes(what)

/** The files, most changed first; ties keep their order. */
export const byChange = (files: ReadonlyArray<ChangedFileStat>) =>
	files.map((f, i) => ({ f, i })).sort((a, b) => (b.f.additions + b.f.deletions) - (a.f.additions + a.f.deletions) || a.i - b.i).map(({ f }) => f)

const ChangeSummaryAgent = Agent.contract({
	component: "ChangeSummary",
	message: ChangeSummaryMessage,
	id: (props: ChangeSummaryProps) => props.agentId ?? `changes:${props.id}`,
	label: (_model: ChangeSummaryModel, props) => `Edited ${formatCount(props.files.length, "file")}`,
	snapshot: {
		schema: Schema.Struct({ files: Schema.Array(Schema.Struct({ path: Schema.String, additions: Schema.Number, deletions: Schema.Number })) }),
		from: (_model, props) => ({ files: props.files.map(({ path, additions, deletions }) => ({ path, additions, deletions })) }),
	},
	actions: {
		ClickedReview: { description: "Review the whole change", consequential: false, enabled: (_m, props) => can(props, "review") },
		ClickedFile: { description: "Open one file's change, by its path", consequential: false, enabled: (_m, props) => can(props, "open") },
	},
})

const styles = stylex.create({
	card: {
		display: "flex",
		flexDirection: "column",
		minWidth: 0,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.card,
		backgroundColor: color.panel,
		boxShadow: elevation.card,
		overflow: "hidden",
	},
	head: { display: "flex", alignItems: "center", gap: space.md, minWidth: 0, paddingInline: space.lg, paddingBlock: space.md },
	glyph: {
		display: "grid",
		placeItems: "center",
		flexShrink: 0,
		inlineSize: 32,
		blockSize: 32,
		borderRadius: corner.control,
		backgroundColor: color.raised,
		color: color.muted,
	},
	title: { display: "flex", flexDirection: "column", gap: 1, flexGrow: 1, minWidth: 0 },
	heading: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, color: color.fg },
	list: { margin: 0, padding: 0, listStyle: "none", borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line },
	file: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		inlineSize: "100%",
		minWidth: 0,
		minBlockSize: { default: 34, "@media (pointer: coarse)": 44 },
		paddingInline: space.lg,
		borderWidth: 0,
		backgroundColor: { default: "transparent", "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.sm,
		textAlign: "start",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: -2,
	},
	pressable: { cursor: "pointer" },
	path: { display: "flex", flexGrow: 1, minWidth: 0, overflow: "hidden", whiteSpace: "nowrap" },
	dir: { color: color.faint, overflow: "hidden", textOverflow: "ellipsis", flexShrink: 1, minWidth: 0 },
	name: { flexShrink: 0, maxInlineSize: "100%", overflow: "hidden", textOverflow: "ellipsis" },
	badge: {
		flexShrink: 0,
		paddingInline: space.sm,
		borderRadius: corner.pill,
		fontSize: font.xs,
		fontWeight: weight.medium,
		color: color.success,
		backgroundColor: tint.successSoft,
	},
	removed: { color: color.danger, backgroundColor: tint.dangerSoft },
	unseen: { flexShrink: 0, inlineSize: 6, blockSize: 6, borderRadius: corner.pill, backgroundColor: color.info },
	more: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		inlineSize: "100%",
		minBlockSize: { default: density.control, "@media (pointer: coarse)": 44 },
		paddingInline: space.lg,
		borderWidth: 0,
		borderTopWidth: stroke.hairline,
		borderTopStyle: "solid",
		borderTopColor: color.line,
		backgroundColor: { default: "transparent", "@media (hover: hover) and (pointer: fine)": { default: "transparent", ":hover": color.hover } },
		color: color.muted,
		fontFamily: "inherit",
		fontSize: font.sm,
		textAlign: "start",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: -2,
		transitionProperty: "background-color",
		transitionDuration: motion.fast,
	},
	moreLabel: { flexGrow: 1 },
	review: { flexShrink: 0 },
})

const FileGlyph = <M>(h: Html.H<M>) =>
	h.svg.attrs({ width: "16", height: "16", viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true" }).children(
		h.path.attrs({ d: "M4 2.5h5.5l2.5 2.5v8.5H4zM8 6.5v4M6 8.5h4", stroke: "currentColor", "stroke-width": "1.3", "stroke-linecap": "round", "stroke-linejoin": "round", ...sx(iconStroke.w130) }),
	)

/** "src/api/" and "client.ts", with the middle of a long folder cut. */
export const splitPath = (path: string) => {
	const at = path.lastIndexOf("/")
	return at < 0 ? { dir: "", name: path } : { dir: middleTruncate(path.slice(0, at + 1), 40), name: path.slice(at + 1) }
}

export const ChangeSummary = /* @__PURE__ */ Html.component({
	name: "ChangeSummary",
	props: ChangeSummaryProps,
	model: ChangeSummaryModel,
	message: ChangeSummaryMessage,
	events: ChangeSummaryEvents,
	reads: { locale: localeSource },
}).make({
	init: () => ({ expanded: false }),
	subscriptions: ($) => [ChangeSummaryAgent($)],
	update: {
		ClickedReview: ($) => (can($.props, "review") ? $.emit(ChangeSummaryEvents.RequestedReview({ id: $.props.id })) : $.model),
		ClickedFile: ($, { path }) => (can($.props, "open") && $.props.files.some((f) => f.path === path) ? $.emit(ChangeSummaryEvents.RequestedOpen({ id: $.props.id, path })) : $.model),
		ClickedMore: ($) => $.evolve({ expanded: (e) => !e }),
	},
	view: (h, model) => {
		const props = h.props
		const locale = localeOf(h, props.locale)
		const total = sumChanges(props.files)
		const files = byChange(props.files)
		const limit = Math.max(1, props.limit ?? 3)
		const shown = model.expanded ? files : files.slice(0, limit)
		const rest = files.slice(limit)
		const restTotal = sumChanges(rest)
		const headingId = h.id("heading")
		const created = props.files.length > 0 && props.files.every((f) => f.status === "added")
		return h.section.attrs({ "aria-labelledby": headingId, ...sx(styles.card) }).children(
			h.div.attrs(sx(styles.head)).children(
				h.span.attrs(sx(styles.glyph)).children(FileGlyph(h)),
				h.div.attrs(sx(styles.title)).children(
					h.h3.attrs({ id: headingId, ...sx(styles.heading) }).children(`${(created ? t(h, "changeSummary.created") : t(h, "changeSummary.edited"))} ${countLabel(h, props.files.length, "file", locale)}`),
					DiffStat(h, { ...total, size: "sm", ...(locale === undefined ? {} : { locale }) }),
				),
				can(props, "review") && h.button.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", style: styles.review })) })
					.on("click", ChangeSummaryMessage.ClickedReview()).children(props.reviewLabel ?? t(h, "changeSummary.review")),
			),
			files.length > 0 && h.ul.attrs({ "aria-label": t(h, "changeSummary.changedFiles"), ...sx(styles.list) }).children(
				shown.map((file) => {
					const { dir, name } = splitPath(file.path)
					const body = [
						h.span.attrs({ title: file.path, ...sx(styles.path) }).children(
							dir !== "" && h.span.attrs(sx(styles.dir)).children(dir),
							h.span.attrs(sx(styles.name)).children(name),
						),
						file.unseen === true && h.span.attrs({ role: "img", "aria-label": t(h, "changeSummary.notReviewed"), ...sx(styles.unseen) }),
						file.status === "added" && h.span.attrs(sx(styles.badge)).children(t(h, "changeSummary.new")),
						file.status === "removed" && h.span.attrs(sx(styles.badge, styles.removed)).children(t(h, "changeSummary.deleted")),
						DiffStat(h, { additions: file.additions, deletions: file.deletions, ...(locale === undefined ? {} : { locale }) }),
					]
					return h.li.key(file.path).children(
						can(props, "open")
							? h.button.attrs({ type: "button", ...sx(styles.file, styles.pressable) }).on("click", ChangeSummaryMessage.ClickedFile({ path: file.path })).children(body)
							: h.div.attrs(sx(styles.file)).children(body),
					)
				}),
			),
			rest.length > 0 && h.button.attrs({ type: "button", "aria-expanded": `${model.expanded}`, ...sx(styles.more) })
				.on("click", ChangeSummaryMessage.ClickedMore())
				.children(
					h.span.attrs(sx(styles.moreLabel)).children(model.expanded ? t(h, "changeSummary.showFewer") : t(h, "changeSummary.formatnumberMore", { formatNumber: formatNumber(rest.length, locale) })),
					!model.expanded && DiffStat(h, { ...restTotal, ...(locale === undefined ? {} : { locale }) }),
				),
		)
	},
})
