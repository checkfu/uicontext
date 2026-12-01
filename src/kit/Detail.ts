import { Component, UiSchema } from "@effect/ui"
import { Html, HtmlCommand } from "@effect/ui/html"
import { Menu } from "@effect/ui-kit"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "../agent/Agent.ts"
import { buttonStyle } from "../Button.ts"
import { GlyphView } from "../Glyph.ts"
import { sx } from "../Sx.ts"
import { color, font, motion, radius, shadow, space } from "../tokens.stylex.ts"
import {
	BusyMark,
	CellMarks,
	Edit,
	formatValue,
	inputText,
	invalidValue,
	Item,
	ItemAction,
	isEmpty,
	Outcome,
	parseInput,
	Property,
	prunePending,
	readValue,
	refusals,
	sameValue,
	shownEdit,
	TITLE,
	Value,
	ValueView,
} from "./Property.ts"
import { makeRequestNonce } from "./RequestNonce.ts"

// K-DETAIL: one object's page. A title (editable in place), a banner when the object is in a
// special state (a duplicate, in the trash), the app's body (an editor) and footer (activity,
// comments) as slots, and a side panel of typed properties, each an editor bound to one request.
// Edits follow the kit's protocol: the new value shows at once, a refusal puts the old one back
// and says why under the property.

/** A line above the body: "This is a duplicate of ENG-2", with an optional button ("Restore"). */
export const DetailBanner = Schema.Struct({
	tone: Schema.Literals(["neutral", "warning", "danger"]),
	text: Schema.String,
	action: Schema.optional(ItemAction),
})
export type DetailBanner = typeof DetailBanner.Type

export const DetailProps = Schema.Struct({
	/** this pane's id for agents, unique on the page; `detail:<item id>` by default */
	agentId: Schema.optional(Schema.String),
	item: Item,
	properties: Schema.Array(Property),
	/** which properties the panel shows, in order; every property by default */
	panel: Schema.optional(Schema.Array(Schema.String)),
	/** the title can be edited here */
	titleEditable: Schema.optional(Schema.Boolean),
	/** what the trail above the title says: ["Engineering", "ENG-12"] */
	trail: Schema.optional(Schema.Array(Schema.String)),
	banner: Schema.optional(Schema.NullOr(DetailBanner)),
	/** buttons in the header: "Archive", "Delete" (consequential) */
	actions: Schema.optional(Schema.Array(ItemAction)),
	/** why nothing here can be edited: "This issue is in the trash" */
	readOnly: Schema.optional(Schema.String),
	loading: Schema.optional(Schema.Boolean),
	outcomes: Schema.optional(Schema.Array(Outcome)),
	/** a lock beside read-only properties; off by default (their reason is in the tooltip either way) */
	showLocks: Schema.optional(Schema.Boolean),
	/** the side panel's heading; "Properties" by default */
	panelLabel: Schema.optional(Schema.String),
	locale: Schema.optional(Schema.String),
})
export type DetailProps = typeof DetailProps.Type

export const DetailModel = Schema.Struct({
	nonce: Schema.String,
	seq: Schema.Number,
	/** the property being edited, or the title */
	editing: Schema.NullOr(Schema.String),
	draft: Schema.String,
	query: Schema.String,
	pending: Schema.Array(Edit),
	dismissed: Schema.Array(Schema.String),
})
export type DetailModel = typeof DetailModel.Type

export const DetailMessage = UiSchema.TaggedEnum({
	ClickedProperty: { key: Schema.String },
	ClickedTitle: {},
	CommittedEdit: { key: Schema.String, value: Value },
	UpdatedDraft: { text: Schema.String },
	SubmittedDraft: {},
	PressedEditorEscape: {},
	BlurredEditor: {},
	RequestedCloseEditor: {},
	PickedEditorOption: { value: Schema.String, checked: Schema.optional(Schema.Boolean) },
	RequestedEditorQuery: { query: Schema.String },
	ClickedDismissRefusal: { request: Schema.String },
	ClickedAction: { action: Schema.String },
	ClickedBannerAction: {},
})
export type DetailMessage = typeof DetailMessage.Type

export const DetailEvents = UiSchema.TaggedEnum({
	/** one property's (or the title's) new value; answer through `outcomes` with the same `request` */
	RequestedEdit: { request: Schema.String, item: Schema.String, key: Schema.String, value: Value },
	RequestedAction: { action: Schema.String, item: Schema.String },
})
export type DetailEvents = typeof DetailEvents.Type

const NONE = ":none"

const propertyOf = (props: DetailProps, key: string): Property | undefined =>
	key === TITLE ? { key: TITLE, label: "Title", kind: "text" } : props.properties.find((p) => p.key === key)

const lockedReason = (props: DetailProps, key: string): string | undefined => {
	if (props.readOnly !== undefined) return props.readOnly
	if (key === TITLE) return props.titleEditable === true ? props.item.locked : "The title can't be edited here."
	const property = propertyOf(props, key)
	if (property === undefined) return `There's no property ${key}.`
	return props.item.locked ?? property.readOnly ?? props.item.cells?.[key]?.locked
}

const menuKind = (property: Property) =>
	property.kind === "select" || property.kind === "person" || property.kind === "multiSelect"

const shownValue = (model: DetailModel, props: DetailProps, key: string): Value => {
	const shown = shownEdit(model.pending, props.outcomes, props.item, key)
	return shown._tag === "Pending" ? shown.value : readValue(props.item, key)
}

const panelOf = (props: DetailProps) =>
	(props.panel ?? props.properties.map((p) => p.key)).flatMap((key) => {
		const property = props.properties.find((p) => p.key === key)
		return property === undefined ? [] : [property]
	})

const Field = Html.ref("Detail.field", "button")
const Editor = Html.ref("Detail.editor", "input")
const TitleEditor = Html.ref("Detail.title", "textarea")

const silent = () => Component.noop

// --- the agent contract ----------------------------------------------------------------------------

const DetailAgent = Agent.contract({
	component: "Detail",
	message: DetailMessage,
	id: (props: DetailProps) => props.agentId ?? `detail:${props.item.id}`,
	label: (_model: DetailModel, props) =>
		props.item.prefix === undefined ? props.item.title : `${props.item.prefix} ${props.item.title}`,
	snapshot: {
		schema: Schema.Struct({
			id: Schema.String,
			title: Schema.String,
			values: Schema.Record(Schema.String, Schema.String),
			readOnly: Schema.Record(Schema.String, Schema.String),
			banner: Schema.NullOr(Schema.String),
			refused: Schema.Array(Schema.Struct({ key: Schema.String, message: Schema.String })),
		}),
		from: (model, props) => {
			const panel = panelOf(props)
			return {
				id: props.item.id,
				title: String(shownValue(model, props, TITLE) ?? ""),
				values: Object.fromEntries(
					panel.map((p) => [p.key, formatValue(p, shownValue(model, props, p.key), props.locale)]),
				),
				readOnly: Object.fromEntries(
					[TITLE, ...panel.map((p) => p.key)].flatMap((key) => {
						const reason = lockedReason(props, key)
						return reason === undefined ? [] : [[key, reason]]
					}),
				),
				banner: props.banner?.text ?? null,
				refused: refusals(model.pending, [props.item], props.outcomes).map(({ key, message }) => ({ key, message })),
			}
		},
	},
	actions: {
		CommittedEdit: {
			description:
				"Set one property (or title). value: an option value, a list of them, text, a number, an ISO date, true/false, or null to clear",
			check: (_model, props, message: { readonly key: string; readonly value: Value }) => {
				const locked = lockedReason(props, message.key)
				if (locked !== undefined) return locked
				return invalidValue(propertyOf(props, message.key)!, message.value)
			},
			settled: (model, props, message: { readonly key: string }) =>
				shownEdit(model.pending, props.outcomes, props.item, message.key)._tag !== "Pending",
		},
		ClickedAction: {
			description: "Run one of the header's actions; destructive ones name this item as the target",
			enabled: (_model, props) => (props.actions ?? []).length > 0,
			check: (_model, props, message: { readonly action: string }) =>
				(props.actions ?? []).some((a) => a.id === message.action)
					? undefined
					: `${message.action} isn't one of this page's actions.`,
			consequential: (_model, props, message: { readonly action: string }) =>
				(props.actions ?? []).some((a) => a.id === message.action && a.consequential === true),
			targetOf: (_model, props) => ({ item: props.item.id }),
		},
		ClickedBannerAction: {
			description: "Press the banner's button (see the banner)",
			enabled: (_model, props) => props.banner?.action !== undefined,
			consequential: (_model, props) => props.banner?.action?.consequential === true,
			targetOf: (_model, props) => ({ item: props.item.id }),
		},
	},
})

// --- styles ----------------------------------------------------------------------------------------------

const menuEnter = stylex.keyframes({ from: { opacity: 0, transform: "translateY(-4px) scale(0.98)" } })

const styles = stylex.create({
	root: {
		display: "flex",
		flexWrap: "wrap",
		alignItems: "flex-start",
		gap: space.xxl,
		color: color.fg,
		fontSize: font.base,
	},
	main: { display: "flex", flexDirection: "column", gap: space.lg, flexGrow: 1, flexBasis: 480, minWidth: 0 },
	trail: { display: "flex", alignItems: "center", gap: space.sm, color: color.faint, fontSize: font.sm },
	trailSep: { color: color.faint },
	headerRow: { display: "flex", alignItems: "flex-start", gap: space.md },
	title: {
		flexGrow: 1,
		minWidth: 0,
		margin: 0,
		padding: 0,
		fontSize: font.xxl,
		fontWeight: 600,
		letterSpacing: "-0.02em",
		lineHeight: 1.3,
		overflowWrap: "anywhere",
	},
	titleButton: {
		display: "block",
		width: "100%",
		marginInline: `calc(-1 * ${space.xs})`,
		paddingInline: space.xs,
		borderWidth: 0,
		borderRadius: radius.md,
		backgroundColor: { default: "transparent", ":hover": color.hover },
		color: "inherit",
		font: "inherit",
		textAlign: "start",
		cursor: "text",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	titleInput: {
		boxSizing: "border-box",
		width: "100%",
		marginInline: `calc(-1 * ${space.xs})`,
		paddingInline: space.xs,
		borderWidth: 0,
		borderRadius: radius.md,
		backgroundColor: color.panel,
		color: color.fg,
		font: "inherit",
		resize: "none",
		fieldSizing: "content",
		outline: { default: "none", ":focus": "2px solid transparent" },
		boxShadow: `inset 0 0 0 1px ${color.fg}, 0 0 0 3px color-mix(in srgb, ${color.fg} 8%, transparent)`,
	},
	actions: { display: "flex", gap: space.sm, flexShrink: 0 },
	banner: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		minHeight: 44,
		boxSizing: "border-box",
		paddingInline: space.lg,
		paddingBlock: space.sm,
		borderRadius: radius.lg,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
		boxShadow: shadow.sm,
		fontSize: font.sm,
		"::before": {
			content: "''",
			flexShrink: 0,
			width: 8,
			height: 8,
			borderRadius: radius.full,
			backgroundColor: color.neutral,
		},
	},
	bannerNeutral: {},
	bannerWarning: { "::before": { backgroundColor: color.warning } },
	bannerDanger: { "::before": { backgroundColor: color.danger } },
	bannerText: { flexGrow: 1 },
	aside: {
		display: "flex",
		flexDirection: "column",
		gap: space.xxs,
		flexGrow: 0,
		flexShrink: 0,
		flexBasis: 280,
		boxSizing: "border-box",
		padding: space.sm,
		borderRadius: radius.lg,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
		boxShadow: shadow.sm,
	},
	asideTitle: {
		margin: 0,
		paddingInline: space.sm,
		paddingBlock: space.sm,
		fontSize: font.sm,
		fontWeight: 500,
		color: color.muted,
	},
	row: {
		display: "grid",
		gridTemplateColumns: "96px minmax(0, 1fr)",
		alignItems: "center",
		gap: space.sm,
		minHeight: 32,
	},
	label: {
		paddingInline: space.sm,
		color: color.muted,
		fontSize: font.sm,
		overflow: "hidden",
		textOverflow: "ellipsis",
		whiteSpace: "nowrap",
	},
	field: {
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		minWidth: 0,
		minHeight: 30,
		boxSizing: "border-box",
		paddingInline: space.sm,
		borderWidth: 0,
		borderRadius: radius.md,
		backgroundColor: { default: "transparent", ":hover": color.hover },
		color: color.fg,
		font: "inherit",
		textAlign: "start",
		cursor: "default",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		transitionProperty: "background-color, opacity",
		transitionDuration: motion.fast,
	},
	fieldLocked: { backgroundColor: { default: "transparent", ":hover": "transparent" }, color: color.muted },
	fieldPending: { opacity: 0.6 },
	fieldRefused: { boxShadow: `inset 0 0 0 1px ${color.danger}` },
	fieldOpen: { backgroundColor: color.hover },
	lock: { marginInlineStart: "auto", color: color.faint, fontSize: font.xs },
	input: {
		boxSizing: "border-box",
		width: "100%",
		height: 30,
		paddingInline: space.sm,
		borderRadius: radius.md,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.fg,
		backgroundColor: color.panel,
		boxShadow: `0 0 0 3px color-mix(in srgb, ${color.fg} 8%, transparent)`,
		color: color.fg,
		font: "inherit",
		outline: { default: "none", ":focus": "2px solid transparent" },
	},
	form: { display: "contents" },
	check: { margin: 0, accentColor: color.accent },
	refusal: {
		gridColumn: "2",
		display: "flex",
		alignItems: "flex-start",
		gap: space.xs,
		paddingInline: space.sm,
		color: color.danger,
		fontSize: font.xs,
		lineHeight: 1.4,
	},
	dismiss: {
		marginInlineStart: "auto",
		borderWidth: 0,
		padding: 0,
		backgroundColor: "transparent",
		color: "inherit",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
	},
	skeletonTitle: { height: 28, width: "60%", borderRadius: radius.md, backgroundColor: color.hover },
	skeletonLine: { height: 12, borderRadius: radius.sm, backgroundColor: color.hover },
	positioner: { margin: 0, padding: 0, borderWidth: 0, backgroundColor: "transparent", outline: { default: "none", ":focus": "2px solid transparent" } },
	menu: {
		// opens with a short fade and lift from the trigger
		animationName: { default: menuEnter, "@media (prefers-reduced-motion: reduce)": "none" },
		animationDuration: "160ms",
		animationTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
		width: 240,
		overflow: "hidden",
		borderRadius: radius.lg,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.overlay,
		color: color.fg,
		boxShadow: shadow.lg,
	},
	menuInput: {
		boxSizing: "border-box",
		width: "100%",
		height: 36,
		paddingInline: space.lg,
		borderWidth: 0,
		borderBottomWidth: 1,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
		backgroundColor: "transparent",
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.base,
		outline: { default: "none", ":focus": "2px solid transparent" },
	},
	menuList: { maxHeight: 280, overflowY: "auto", padding: space.xs },
	menuItem: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		height: 32,
		paddingInline: space.md,
		borderRadius: radius.sm,
		fontSize: font.sm,
		cursor: "default",
		outline: { default: "none", ":focus": "2px solid transparent" },
		backgroundColor: {
			default: "transparent",
			":is([data-highlighted])": color.hover,
		},
	},
	menuItemText: { flexGrow: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	menuCheck: { width: 14, color: color.muted, fontSize: font.sm },
	menuEmpty: { padding: space.md, color: color.faint, fontSize: font.sm },
	live: {
		position: "absolute",
		width: 1,
		height: 1,
		overflow: "hidden",
		clipPath: "inset(50%)",
		whiteSpace: "nowrap",
	},
})

const bannerTone = { neutral: styles.bannerNeutral, warning: styles.bannerWarning, danger: styles.bannerDanger }

// --- the component ---------------------------------------------------------------------------------------

export const Detail = Html.component({
	name: "Detail",
	props: DetailProps,
	model: DetailModel,
	message: DetailMessage,
	events: DetailEvents,
	slots: ["body", "footer"],
	restore: (model) => ({ ...model, nonce: makeRequestNonce(), editing: null, draft: "", query: "" }),
}).make({
	init: () => ({
		nonce: makeRequestNonce(),
		seq: 0,
		editing: null,
		draft: "",
		query: "",
		pending: [],
		dismissed: [],
	}),
	subscriptions: ($) => [DetailAgent($)],
	update: ($, message) => {
		const props = $.props
		const model = $.model
		const pending = prunePending(model.pending, [props.item], props.outcomes, model.dismissed)
		const closed = { editing: null, draft: "", query: "" }
		const back = (key: string) =>
			key === TITLE ? HtmlCommand.focus(TitleEditor, silent) : HtmlCommand.focus(Field.at(key), silent)

		const commit = (key: string, value: Value, keepOpen = false) => {
			const property = propertyOf(props, key)
			if (property === undefined || lockedReason(props, key) !== undefined) return $.evolve(closed)
			if (invalidValue(property, value) !== undefined || sameValue(shownValue(model, props, key), value)) {
				return $.evolve(keepOpen ? {} : closed)
			}
			const request = `${model.nonce}.${model.seq}`
			return $.evolve({
				editing: keepOpen ? model.editing : null,
				draft: keepOpen ? model.draft : "",
				query: keepOpen ? model.query : "",
				seq: model.seq + 1,
				pending: [...pending, { request, item: props.item.id, key, value }],
			}).emit(DetailEvents.RequestedEdit({ request, item: props.item.id, key, value }))
		}

		return DetailMessage.match(message, {
			ClickedProperty: ({ key }) => {
				const property = propertyOf(props, key)
				if (property === undefined || lockedReason(props, key) !== undefined) return $.model
				if (property.kind === "checkbox") return commit(key, shownValue(model, props, key) !== true)
				if (menuKind(property)) return $.evolve({ editing: key, query: "" })
				return $.evolve({ editing: key, draft: inputText(shownValue(model, props, key)) }).run(
					HtmlCommand.focus(Editor, silent),
				)
			},
			ClickedTitle: () =>
				lockedReason(props, TITLE) !== undefined
					? $.model
					: $.evolve({ editing: TITLE, draft: String(shownValue(model, props, TITLE) ?? "") }).run(
							HtmlCommand.focus(TitleEditor, silent),
						),
			CommittedEdit: ({ key, value }) => commit(key, value),
			UpdatedDraft: ({ text }) => $.evolve({ draft: text }),
			SubmittedDraft: () => {
				if (model.editing === null) return $.model
				const property = propertyOf(props, model.editing)
				if (property === undefined) return $.evolve(closed)
				const value = model.editing === TITLE ? model.draft.trim() : parseInput(property, model.draft)
				return model.editing === TITLE && value === ""
					? $.evolve(closed)
					: commit(model.editing, value).run(
							model.editing === TITLE ? HtmlCommand.focus(Field.at(TITLE), silent) : back(model.editing),
						)
			},
			PressedEditorEscape: () =>
				model.editing === null
					? $.model
					: $.evolve(closed).run(
							model.editing === TITLE ? HtmlCommand.focus(Field.at(TITLE), silent) : back(model.editing),
						),
			BlurredEditor: () => {
				if (model.editing === null) return $.model
				const property = propertyOf(props, model.editing)
				if (property === undefined || menuKind(property)) return $.model
				const value = model.editing === TITLE ? model.draft.trim() : parseInput(property, model.draft)
				return model.editing === TITLE && value === "" ? $.evolve(closed) : commit(model.editing, value)
			},
			RequestedCloseEditor: () => (model.editing === null ? $.model : $.evolve(closed).run(back(model.editing))),
			PickedEditorOption: ({ value, checked }) => {
				if (model.editing === null) return $.model
				const key = model.editing
				const property = propertyOf(props, key)
				if (property === undefined) return $.evolve(closed)
				if (property.kind === "multiSelect") {
					const current = shownValue(model, props, key)
					const list = Array.isArray(current) ? current : []
					const next = checked === false ? list.filter((v) => v !== value) : [...list.filter((v) => v !== value), value]
					return commit(key, next, true)
				}
				return commit(key, value === NONE ? null : value).run(back(key))
			},
			RequestedEditorQuery: ({ query }) => $.evolve({ query }),
			ClickedDismissRefusal: ({ request }) =>
				$.evolve({
					dismissed: [...model.dismissed.slice(-49), request],
					pending: pending.filter((e) => e.request !== request),
				}),
			ClickedAction: ({ action }) =>
				(props.actions ?? []).some((a) => a.id === action)
					? $.emit(DetailEvents.RequestedAction({ action, item: props.item.id }))
					: $.model,
			ClickedBannerAction: () =>
				props.banner?.action === undefined
					? $.model
					: $.emit(DetailEvents.RequestedAction({ action: props.banner.action.id, item: props.item.id })),
		})
	},
	view: (h, model) => {
		const props = h.props
		const { item } = props
		const panel = panelOf(props)
		const editorTriggerId = h.id("editor")
		const refused = refusals(model.pending, [item], props.outcomes).filter((r) => !model.dismissed.includes(r.request))
		const editingProperty = model.editing === null ? undefined : propertyOf(props, model.editing)
		const menuOpen = editingProperty !== undefined && menuKind(editingProperty)
		const editingValue = model.editing === null ? null : shownValue(model, props, model.editing)
		const multi = editingProperty?.kind === "multiSelect"
		const menuOptions = menuOpen ? (editingProperty.options ?? []) : []
		const menuItems: ReadonlyArray<{ readonly value: string; readonly label: string; readonly checked?: boolean }> = [
			...(menuOpen && !multi && !isEmpty(editingValue)
				? [{ value: NONE, label: editingProperty.empty ?? `No ${editingProperty.label.toLowerCase()}` }]
				: []),
			...menuOptions.map((o) => ({
				value: o.value,
				label: o.label,
				checked: multi ? Array.isArray(editingValue) && editingValue.includes(o.value) : o.value === editingValue,
			})),
		]

		if (props.loading === true) {
			return h.div
				.attrs({ "aria-busy": "true", ...sx(styles.root) })
				.children(
					h.div
						.attrs(sx(styles.main))
						.children(
							h.div.attrs(sx(styles.skeletonTitle)),
							...[0, 1, 2].map((i) => h.div.key(String(i)).attrs(sx(styles.skeletonLine))),
						),
					h.div
						.attrs(sx(styles.aside))
						.children(...[0, 1, 2, 3].map((i) => h.div.key(String(i)).attrs(sx(styles.row, styles.skeletonLine)))),
				)
		}

		const titleLocked = lockedReason(props, TITLE)
		const titleShown = shownEdit(model.pending, props.outcomes, item, TITLE)
		const titleText = String(shownValue(model, props, TITLE) ?? "")
		const title =
			model.editing === TITLE
				? h.textarea
						.ref(TitleEditor)
						.attrs({ rows: "1", "aria-label": "Title", ...sx(styles.title, styles.titleInput) })
						.value(model.draft)
						.on("input", ({ value }) => DetailMessage.UpdatedDraft({ text: value }))
						.on(
							"keydown",
							({ key, shift }) =>
								key === "Escape"
									? DetailMessage.PressedEditorEscape()
									: key === "Enter" && !shift
										? DetailMessage.SubmittedDraft()
										: undefined,
							{ preventDefault: true },
						)
						.on("blur", DetailMessage.BlurredEditor())
				: h.h1.attrs(sx(styles.title)).children(
						titleLocked === undefined
							? h.button
									.ref(Field.at(TITLE))
									.attrs({
										type: "button",
										"aria-label": `Title: ${titleText}. Edit`,
										"aria-busy": titleShown._tag === "Pending" ? "true" : undefined,
										...sx(
											styles.titleButton,
											titleShown._tag === "Pending" && styles.fieldPending,
											titleShown._tag === "Refused" && styles.fieldRefused,
										),
									})
									.on("click", DetailMessage.ClickedTitle())
									.children(titleText)
							: titleText,
					)

		const triggerButton = (key: string, name: string, style: Record<string, string | undefined>) =>
			h.button.ref(Field.at(key)).attrs({
				type: "button",
				id: model.editing === key ? editorTriggerId : undefined,
				"aria-label": name,
				...style,
			})

		return h.div.attrs(sx(styles.root)).children(
			h.div
				.attrs({ "aria-live": "polite", ...sx(styles.live) })
				.children(
					refused.length === 0
						? ""
						: `${propertyOf(props, refused.at(-1)!.key)?.label ?? ""}: ${refused.at(-1)!.message}`,
				),
			h.div.attrs(sx(styles.main)).children(
				props.trail !== undefined &&
					props.trail.length > 0 &&
					h.nav.attrs({ "aria-label": "Trail", ...sx(styles.trail) }).children(
						...props.trail.flatMap((part, i) => [
							i > 0 &&
								h.span
									.key(`s${i}`)
									.attrs({ "aria-hidden": "true", ...sx(styles.trailSep) })
									.children("›"),
							h.span.key(`p${i}`).children(part),
						]),
					),
				h.div.attrs(sx(styles.headerRow)).children(
					title,
					item.busy !== undefined && BusyMark(h, item.busy),
					(props.actions ?? []).length > 0 &&
						h.div.attrs(sx(styles.actions)).children(
							...(props.actions ?? []).map((a) =>
								h.button
									.key(a.id)
									.attrs({
										type: "button",
										...sx(
											...buttonStyle({
												size: "sm",
												tone: a.tone ?? "neutral",
												emphasis: a.tone === "danger" ? "soft" : "outline",
											}),
										),
									})
									.on("click", DetailMessage.ClickedAction({ action: a.id }))
									.children(a.label),
							),
						),
				),
				titleShown._tag === "Refused" &&
					h.div.attrs(sx(styles.refusal)).children(
						h.span.children(titleShown.message),
						h.button
							.attrs({ type: "button", "aria-label": "Dismiss", ...sx(styles.dismiss) })
							.on("click", DetailMessage.ClickedDismissRefusal({ request: titleShown.request }))
							.children("×"),
					),
				props.banner !== null &&
					props.banner !== undefined &&
					h.div.attrs({ role: "status", ...sx(styles.banner, bannerTone[props.banner.tone]) }).children(
						h.span.attrs(sx(styles.bannerText)).children(props.banner.text),
						props.banner.action !== undefined &&
							h.button
								.attrs({
									type: "button",
									...sx(
										...buttonStyle({ size: "sm", tone: props.banner.action.tone ?? "neutral", emphasis: "outline" }),
									),
								})
								.on("click", DetailMessage.ClickedBannerAction())
								.children(props.banner.action.label),
					),
				h.slots.body,
				h.slots.footer,
			),
			Menu(h, {
				props: {
					open: menuOpen,
					triggerId: menuOpen ? editorTriggerId : null,
					items: menuItems,
					query: model.query,
					autoHighlight: "always",
					side: "bottom",
					align: "start",
					sideOffset: 4,
				},
				onEmit: {
					RequestedOpen: () => undefined,
					RequestedClose: () => DetailMessage.RequestedCloseEditor(),
					RequestedQuery: ({ query }) => DetailMessage.RequestedEditorQuery({ query }),
					Picked: ({ value, checked }) => DetailMessage.PickedEditorOption({ value, checked }),
					Highlighted: () => undefined,
					Settled: () => undefined,
				},
				view: (menu) => {
					const fieldView = (property: Property) => {
						const key = property.key
						const value = shownValue(model, props, key)
						const shown = shownEdit(model.pending, props.outcomes, item, key)
						const locked = lockedReason(props, key)
						const editing = model.editing === key
						const state = item.cells?.[key]
						const name = `${property.label}: ${formatValue(property, value, props.locale) || "empty"}`
						const display = [
							property.kind === "checkbox"
								? h.input
										.attrs({
											type: "checkbox",
											tabindex: "-1",
											"aria-hidden": "true",
											disabled: locked === undefined ? undefined : "",
											...sx(styles.check),
										})
										.checked(value === true)
								: ValueView(h, { property, value, locale: props.locale, labelEmpty: true }),
							CellMarks(h, state),
							props.showLocks === true &&
								locked !== undefined &&
								locked !== props.readOnly &&
								h.span.attrs({ "aria-hidden": "true", ...sx(styles.lock) }).children("🔒︎"),
						]
						const fieldStyle = sx(
							styles.field,
							locked !== undefined && styles.fieldLocked,
							shown._tag === "Pending" && styles.fieldPending,
							shown._tag === "Refused" && styles.fieldRefused,
							editing && styles.fieldOpen,
						)
						const field =
							editing && !menuKind(property) && property.kind !== "checkbox"
								? h.form
										.attrs(sx(styles.form))
										.on("submit", DetailMessage.SubmittedDraft())
										.children(
											h.input
												.ref(Editor)
												.attrs({
													type: property.kind === "date" ? "date" : property.kind === "url" ? "url" : "text",
													inputmode: property.kind === "number" ? "decimal" : undefined,
													"aria-label": property.label,
													...sx(styles.input),
												})
												.value(model.draft)
												.on("input", ({ value: text }) => DetailMessage.UpdatedDraft({ text }))
												.on(
													"keydown",
													({ key: pressed }) =>
														pressed === "Escape" ? DetailMessage.PressedEditorEscape() : undefined,
													{
														preventDefault: true,
													},
												)
												.on("blur", DetailMessage.BlurredEditor()),
										)
								: editing && menuOpen
									? menu
											// the id goes on the element passed in: Menu reads it there to match `triggerId`
											.trigger({ element: triggerButton(key, name, fieldStyle) })
											.children(...display)
									: triggerButton(key, name, fieldStyle)
											.attrs({
												"aria-disabled": locked === undefined ? undefined : "true",
												"aria-busy": shown._tag === "Pending" ? "true" : undefined,
												"aria-haspopup": menuKind(property) && locked === undefined ? "menu" : undefined,
												"aria-pressed": property.kind === "checkbox" ? String(value === true) : undefined,
												title:
													locked ??
													state?.note ??
													(state?.setBy === undefined ? undefined : `Set by ${state.setBy.label}`),
											})
											.on("click", DetailMessage.ClickedProperty({ key }))
											.children(...display)
						const refusal = refused.find((r) => r.key === key)
						return h.div
							.key(key)
							.attrs({ role: "group", "aria-label": property.label, ...sx(styles.row) })
							.children(
								h.span.attrs({ "aria-hidden": "true", ...sx(styles.label) }).children(property.label),
								field,
								refusal !== undefined &&
									h.div.attrs(sx(styles.refusal)).children(
										h.span.children(refusal.message),
										h.button
											.attrs({ type: "button", "aria-label": "Dismiss", ...sx(styles.dismiss) })
											.on("click", DetailMessage.ClickedDismissRefusal({ request: refusal.request }))
											.children("×"),
									),
							)
					}

					return h.aside.attrs({ "aria-label": props.panelLabel ?? "Properties", ...sx(styles.aside) }).children(
						h.h2.attrs(sx(styles.asideTitle)).children(props.panelLabel ?? "Properties"),
						...panel.map((property) => fieldView(property)),
						menu
							.positioner(h.div)
							.attrs(sx(styles.positioner))
							.children(
								menu
									.popup(h.div)
									.attrs(sx(styles.menu))
									.children(
										menu.input(h.input).attrs({
											placeholder: editingProperty === undefined ? "" : `${editingProperty.label}…`,
											"aria-label":
												editingProperty === undefined ? "Filter" : `Filter ${editingProperty.label.toLowerCase()}`,
											...sx(styles.menuInput),
										}),
										menu
											.list(h.div)
											.attrs(sx(styles.menuList))
											.children(
												...menuItems.map((mi) => {
													const option = menuOptions.find((o) => o.value === mi.value)
													const body = [
														option?.glyph !== undefined && GlyphView(h, option.glyph).attr("aria-hidden", "true"),
														h.span.attrs(sx(styles.menuItemText)).children(mi.label),
													]
													return multi
														? menu
																.checkboxItem({ element: h.div, value: mi.value })
																.attrs(sx(styles.menuItem))
																.children(
																	h.span
																		.attrs(sx(styles.menuCheck))
																		.children(
																			menu
																				.checkboxItemIndicator({ element: h.span, value: mi.value, keepMounted: false })
																				?.children("✓"),
																		),
																	...body,
																)
														: menu
																.item({ element: h.div, value: mi.value })
																				.attrs({
																					...sx(styles.menuItem),
																					"aria-current": mi.checked === true ? "true" : undefined,
																				})
																.children(
																	...body,
																					mi.checked === true &&
																						h.span.attrs({ ...sx(styles.menuCheck), "aria-hidden": "true" }).children("✓"),
																)
												}),
												menu.empty(h.div)?.attrs(sx(styles.menuEmpty)).children("No matches"),
											),
									),
							),
					)
				},
			}),
		)
	},
})
