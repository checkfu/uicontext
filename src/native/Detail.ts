import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { NEW_CHOICE, newChoiceItem } from "../ChoicePicker.core.ts"
import { choiceItems, DetailEvents, DetailProps, lockedReason, menuKind, NONE, panelOf, pickedValue, propertyOf, shownValue } from "../Detail.core.ts"
import { type Property, Value } from "../domain/Record.ts"
import { only } from "../Emit.ts"
import { Menu } from "./Menu.ts"
import {
	Edit,
	editorOf,
	formatValue,
	inputText,
	invalidValue,
	isEmpty,
	optionOf,
	parseInput,
	picksMany,
	prunePending,
	refusals,
	sameValue,
	shownEdit,
	TITLE,
	valueKind,
} from "../domain/RecordQuery.ts"
import { labels, localeRead } from "../locale/labels.ts"
import { localeSource } from "../locale/key.ts"
import { agentPlanLabels } from "../locale/en/agentPlan.ts"
import { commentsLabels } from "../locale/en/comments.ts"
import { detailLabels } from "../locale/en/detail.ts"
import { dialogLabels } from "../locale/en/dialog.ts"
import { makeRequestNonce } from "../RequestNonce.ts"
import { themeSource } from "../theme/key.ts"
import { Button } from "./Button.ts"
import { FieldValue } from "./Fields.ts"
import { GlyphView } from "./Glyph.ts"
import { Icon } from "./Icon.ts"
import { Switch } from "./Switch.ts"
import { Sheet } from "./Sheet.ts"
import { TextField } from "./TextField.ts"
import { mix, themed, themeOf, pressFeedback } from "./Theme.ts"
import { a11yState } from "./AccessibilityState.ts"
import { isPlainDay } from "../DatePicker.core.ts"
import { deviceToday } from "../dates/DateMath.ts"

/** A date field's calendar, loaded with the first one opened. */
const DatePicker = Component.lazy("DatePicker", () => import("./DatePicker.ts").then((module) => module.DatePicker))

export { DetailBanner, DetailEvents, DetailProps } from "../Detail.core.ts"

// Cancel, Save and Done come from tables that already have them in every language
const { t } = labels({ ...detailLabels, ...dialogLabels, "comments.save": commentsLabels["comments.save"], "agentPlan.done": agentPlanLabels["agentPlan.done"] })

// Record Detail on a phone: one record's screen. The title, a banner when the record is in a
// special state, the app's body, the fields as rows, then its activity and footer. A tap on a field
// edits it: a choice opens a sheet of options (a multi-select stays open between picks), text and
// numbers open a sheet with a field, a day opens the calendar, a checkbox flips at once. The same props, rules and events as
// the browser's (../Detail.core.ts): the new value shows at once, `RequestedEdit` asks the app, and
// a refusal puts the old value back and says why under the field.
//
//   Detail(h, { props: { record, fields, titleEditable: true, outcomes }, onEmit: { RequestedEdit: ..., RequestedAction: ..., RequestedOpen: ... }, slots: { body } })

const DetailMessage = UiSchema.TaggedEnum({
	PressedProperty: { key: Schema.String },
	UpdatedDraft: { text: Schema.String },
	SubmittedDraft: {},
	ClosedEditor: {},
	PickedOption: { value: Schema.String },
	/** a day picked (or cleared) in a date field's calendar */
	PickedDate: { value: Schema.NullOr(Schema.String) },
	DismissedRefusal: { request: Schema.String },
	PressedAction: { action: Schema.String },
	/** an item of the "…" menu */
	PickedMore: { action: Schema.String },
	PressedBannerAction: {},
	PressedStep: { by: Schema.Literals([1, -1]) },
})

const DetailModel = Schema.Struct({
	nonce: Schema.String,
	seq: Schema.Number,
	/** the field being edited, or the title */
	editing: Schema.NullOr(Schema.String),
	draft: Schema.String,
	pending: Schema.Array(Edit),
	dismissed: Schema.Array(Schema.String),
})

const keyboardOf = (property: Property) =>
	property.kind === "number" ? "decimal-pad" : property.kind === "email" ? "email-address" : property.kind === "phone" ? "phone-pad" : property.kind === "url" || property.kind === "attachment" ? "url" : "default"

// kinds drawn as pills, chips, stars or files rather than words
const drawn = new Set(["select", "person", "multiSelect", "rating", "relation", "attachment"])

const styles = themed((t) => ({
	// the screen's gutter, in line with the bar's large title: a screen hosts it without padding of its own
	root: { gap: t.space.xl, paddingHorizontal: t.space.xl, paddingVertical: t.space.lg },
	head: { flexDirection: "row", alignItems: "center", gap: t.space.sm, flexWrap: "wrap" },
	trail: { ...t.type.body, flex: 1, minWidth: 0, color: t.color.muted },
	position: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	actions: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm },
	pager: { flexDirection: "row", alignItems: "center", gap: t.space.xs },
	toggle: { flex: 1, alignItems: "flex-end" },
	banner: { flexDirection: "row", alignItems: "center", gap: t.space.md, padding: t.space.md, borderRadius: t.corner.card, borderCurve: "continuous", borderWidth: t.stroke.hairline },
	bannerText: { ...t.type.body, flex: 1, color: t.color.fg },
	title: { ...t.type.pageTitle, color: t.color.fg },
	titlePressable: { borderRadius: t.corner.control, marginHorizontal: -t.space.xs, paddingHorizontal: t.space.xs },
	pressed: { backgroundColor: t.color.hover },
	heading: { ...t.type.cardTitle, color: t.color.fg },
	fields: { borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
	field: { flexDirection: "row", alignItems: "center", gap: t.space.lg, minHeight: t.density.row, paddingVertical: t.space.sm, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	label: { ...t.type.body, width: "38%", color: t.color.muted },
	value: { ...t.type.body, fontSize: t.font.lg, flex: 1, minWidth: 0, color: t.color.fg },
	empty: { color: t.color.faint },
	drawn: { flex: 1, minWidth: 0, alignItems: "flex-start" },
	pending: { opacity: 0.6 },
	refusal: { flexDirection: "row", alignItems: "center", gap: t.space.sm, paddingVertical: t.space.xs },
	tools: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm },
	tool: { width: t.density.row, height: t.density.row, alignItems: "center", justifyContent: "center", borderRadius: t.corner.pill, borderWidth: t.stroke.hairline, borderColor: t.color.line },
	// compact: rows with no label or hairline, the value alone
	compactFields: { borderTopWidth: 0 },
	compactHeading: { ...t.type.meta, fontWeight: t.weight.medium, color: t.color.muted },
	compactField: { borderBottomWidth: 0, minHeight: t.density.listRow, paddingVertical: 0 },
	refusalText: { ...t.type.body, flex: 1, color: t.color.danger },
	options: { marginHorizontal: -t.space.md },
	option: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.row, paddingHorizontal: t.space.md, borderRadius: t.corner.control, borderCurve: "continuous" },
	optionMark: { width: 20, alignItems: "center", justifyContent: "center" },
	optionDot: { width: 8, height: 8, borderRadius: t.corner.pill },
	optionLabel: { ...t.type.control, fontSize: t.font.lg, color: t.color.fg, flex: 1, minWidth: 0 },
	optionLead: { color: t.color.muted },
	skeleton: { height: 14, borderRadius: t.corner.tag, backgroundColor: t.color.selected },
	skeletonTitle: { height: 28, width: "60%", borderRadius: t.corner.control, backgroundColor: t.color.selected },
} as const))

export const Detail = Native.component({
	name: "Detail",
	props: DetailProps,
	model: DetailModel,
	message: DetailMessage,
	events: DetailEvents,
	slots: ["body", "activity", "footer"],
	reads: { locale: localeSource, theme: themeSource },
	restore: (model) => ({ ...model, nonce: makeRequestNonce(), editing: null, draft: "" }),
}).make({
	init: () => ({ nonce: makeRequestNonce(), seq: 0, editing: null, draft: "", pending: [], dismissed: [] }),
	update: ($, message) => {
		const props = $.props
		const model = $.model
		const pending = prunePending(model.pending, [props.record], props.outcomes, model.dismissed)
		const closed = { editing: null, draft: "" }
		const commit = (key: string, value: Value, keepOpen = false) => {
			const property = propertyOf(props, key)
			if (property === undefined || lockedReason(props, key) !== undefined) return $.evolve(closed)
			const before = shownValue(model, props, key)
			if (invalidValue(property, value) !== undefined || sameValue(before, value)) return $.evolve(keepOpen ? {} : closed)
			const request = `${model.nonce}.${model.seq}`
			return $.evolve({
				...(keepOpen ? {} : closed),
				seq: model.seq + 1,
				pending: [...pending, { request, item: props.record.id, key, value }],
			}).emit(DetailEvents.RequestedEdit({ request, item: props.record.id, key, value }))
		}
		return DetailMessage.match(message, {
			PressedProperty: ({ key }) => {
				const property = propertyOf(props, key)
				if (property === undefined || lockedReason(props, key) !== undefined || editorOf(property) === "none") return $.model
				if (editorOf(property) === "toggle") return commit(key, shownValue(model, props, key) !== true)
				// a choice field's draft is what's typed to find (or add) a choice
				return $.evolve({ editing: key, draft: key === TITLE ? String(shownValue(model, props, key) ?? "") : menuKind(property) ? "" : inputText(shownValue(model, props, key)) })
			},
			UpdatedDraft: ({ text }) => $.evolve({ draft: text }),
			SubmittedDraft: () => {
				if (model.editing === null) return $.model
				const property = propertyOf(props, model.editing)
				if (property === undefined) return $.evolve(closed)
				const value = model.editing === TITLE ? model.draft.trim() : parseInput(property, model.draft)
				return model.editing === TITLE && value === "" ? $.evolve(closed) : commit(model.editing, value)
			},
			ClosedEditor: () => (model.editing === null ? $.model : $.evolve(closed)),
			PickedDate: ({ value }) => (model.editing === null ? $.model : commit(model.editing, value)),
			PickedOption: ({ value }) => {
				if (model.editing === null) return $.model
				const key = model.editing
				const property = propertyOf(props, key)
				if (property === undefined) return $.evolve(closed)
				if (value === NEW_CHOICE) {
					// the typed name, as a new choice for this record: the app adds it and gives it to the record
					const label = model.draft.trim()
					if (label === "") return $.model
					return $.evolve(picksMany(property) ? { draft: "" } : closed).emit(DetailEvents.RequestedNewChoice({ key, label, items: [props.record.id] }))
				}
				if (picksMany(property)) {
					const current = shownValue(model, props, key)
					const list = Array.isArray(current) ? current : []
					return commit(key, list.includes(value) ? list.filter((v) => v !== value) : [...list, value], true)
				}
				return commit(key, pickedValue(property, value === NONE ? null : value))
			},
			DismissedRefusal: ({ request }) =>
				$.evolve({ dismissed: [...model.dismissed.slice(-49), request], pending: pending.filter((e) => e.request !== request) }),
			PressedAction: ({ action }) =>
				[...(props.actions ?? []), ...(props.tools ?? [])].some((a) => a.id === action) ? $.emit(DetailEvents.RequestedAction({ action, items: [props.record.id] })) : $.model,
			PickedMore: ({ action }) => $.emit(DetailEvents.RequestedAction({ action, items: [props.record.id] })),
			PressedBannerAction: () =>
				props.banner?.action === undefined ? $.model : $.emit(DetailEvents.RequestedAction({ action: props.banner.action.id, items: [props.record.id] })),
			PressedStep: ({ by }) => {
				const to = by === 1 ? props.position?.next : props.position?.previous
				return to === null || to === undefined ? $.model : $.emit(DetailEvents.RequestedOpen({ item: to }))
			},
		})
	},
	view: (h, model) => {
		const props = h.props
		const theme = themeOf(h)
		const s = styles(theme)
		const item = props.record
		const locale = props.locale ?? localeRead(h)?.locale

		if (props.loading === true) {
			return h.view.style(s.root).prop("accessibilityState", a11yState({ busy: true })).prop("importantForAccessibility", "no-hide-descendants").children(
				h.view.style(s.skeletonTitle),
				[0, 1, 2, 3].map((i) => h.view.key(String(i)).style({ ...s.skeleton, width: `${90 - i * 12}%` as const })),
			)
		}

		const refused = refusals(model.pending, [item], props.outcomes).filter((r) => !model.dismissed.includes(r.request))
		const shown = (key: string) => shownValue(model, props, key)
		const busy = (key: string) => shownEdit(model.pending, props.outcomes, item, key)._tag === "Pending"
		const titleText = String(shown(TITLE) ?? "")
		const titleLocked = lockedReason(props, TITLE)
		const position = props.position
		const compact = props.look === "compact"
		const bannerTone = props.banner?.tone === "neutral" || props.banner === undefined || props.banner === null ? theme.color.muted : theme.color[props.banner.tone]

		const refusal = (key: string) =>
			refused
				.filter((r) => r.key === key)
				.map((r) =>
					h.view.key(r.request).style(s.refusal).children(
						h.text.style(s.refusalText).prop("role", "alert").prop("accessibilityLiveRegion", "polite").children(r.message),
						Button(h, { label: t(h, "detail.dismiss"), size: "sm", emphasis: "ghost", onPress: DetailMessage.DismissedRefusal({ request: r.request }) }),
					),
				)

		const field = (property: Property) => {
			const value = shown(property.key)
			const text = formatValue(property, value, locale)
			const none = property.empty ?? `No ${property.label.toLowerCase()}`
			const locked = lockedReason(props, property.key)
			const pressable = locked === undefined && editorOf(property) !== "none"
			const toggle = editorOf(property) === "toggle"
			// a checkbox is a switch on a phone, with the row's label beside it rather than a press around it
			if (toggle) {
				return h.view.key(property.key).children(
					h.view.style({ ...s.field, ...(compact ? s.compactField : {}), ...(busy(property.key) ? s.pending : {}) }).children(
						h.text.style(s.label).prop("numberOfLines", 1).prop("importantForAccessibility", "no").prop("accessibilityElementsHidden", true).children(property.label),
						h.view.style(s.toggle).children(
							Switch(h, { checked: value === true, readOnly: !pressable, ariaLabel: property.label, testID: `detail-${property.key}`, onToggle: () => DetailMessage.PressedProperty({ key: property.key }) }),
						),
					),
					refusal(property.key),
				)
			}
			return h.view.key(property.key).children(
				Pressable(h, pressable ? { onPress: DetailMessage.PressedProperty({ key: property.key }), props: { ...pressFeedback(s.pressed) } } : {})
					.style({ ...s.field, ...(compact ? s.compactField : {}), ...(busy(property.key) ? s.pending : {}) })
					.prop("role", pressable ? "button" : undefined)
					.prop("accessibilityLabel", `${property.label}: ${text === "" ? none : text}`)
					.prop("accessibilityHint", locked)
					.prop("accessibilityState", a11yState({ busy: busy(property.key), ...(pressable ? {} : { disabled: true }) }))
					.prop("testID", `detail-${property.key}`)
					.children(
						!compact && h.text.style(s.label).prop("numberOfLines", 1).children(property.label),
						// a choice, chips, stars or files are drawn by kind, as the browser's panel does
						drawn.has(valueKind(property)) && !isEmpty(value)
							? h.view.style(s.drawn).children(FieldValue(h, { property, value, locale, size: "lg" }))
							// a link drops its scheme and keeps to one line, cut short rather than broken mid-word
							: property.kind === "url" && text !== ""
								? h.text.style(s.value).prop("numberOfLines", 1).children(text.replace(/^https?:\/\//, "").replace(/\/$/, ""))
								// unset reads faint, whether the value prints as nothing or as its "No …" words
								: h.text.style({ ...s.value, ...(text === "" || isEmpty(value) ? s.empty : {}) }).prop("numberOfLines", 2).children(text === "" ? none : text),
						pressable && Icon(h, "forward", { size: 14, color: theme.color.faint }),
					),
				refusal(property.key),
			)
		}

		// the editor: a sheet of choices, or a sheet with one field
		const editing = model.editing === null ? undefined : propertyOf(props, model.editing)
		const editor = (() => {
			if (editing === undefined) return null
			const onOpenChange = (open: boolean) => (open ? undefined : DetailMessage.ClosedEditor())
			// a day: the calendar, as its own sheet; a date-time keeps the text field
			const day = shown(editing.key)
			if (editing.kind === "date" && isPlainDay(day)) {
				return DatePicker(h, {
					key: `date:${editing.key}`,
					props: {
						label: editing.label,
						value: day,
						today: props.today ?? deviceToday(),
						openedFrom: editing.key,
						...(locale === undefined ? {} : { locale }),
						...(editing.presets === undefined ? {} : { presets: editing.presets }),
					},
					onEmit: {
						RequestedChange: ({ value }) => DetailMessage.PickedDate({ value }),
						RequestedClose: () => DetailMessage.ClosedEditor(),
					},
				})
			}
			if (editing.key !== TITLE && menuKind(editing)) {
				const many = picksMany(editing)
				// a field that takes new choices has a field to find one, or name a new one
				const finding = editing.create !== undefined
				const typed = model.draft.trim().toLocaleLowerCase()
				const items = choiceItems(editing, shown(editing.key), NONE).filter((o) => !finding || o.label.toLocaleLowerCase().includes(typed))
				const fresh = finding ? newChoiceItem(editing, model.draft)[0] : undefined
				// each choice leads with its glyph or its tone's dot, as its value does on the row; a
				// choice without one keeps the room, so the words line up
				const mark = (value: string) => {
					const option = optionOf(editing, value)
					return option?.glyph !== undefined
						? GlyphView(h, option.glyph)
						: option?.tone !== undefined ? h.view.style({ ...s.optionDot, backgroundColor: theme.choice[option.tone] }) : null
				}
				const marked = items.some((o) => mark(o.value) !== null)
				return Sheet(h, {
					key: "editor",
					open: true,
					title: editing.label,
					onOpenChange,
					children: [
						finding &&
							TextField(h, {
								label: t(h, "detail.filterLabel", { label: editing.label.toLowerCase() }),
								value: model.draft,
								onChange: (text) => DetailMessage.UpdatedDraft({ text }),
								...(fresh === undefined ? {} : { onSubmit: DetailMessage.PickedOption({ value: NEW_CHOICE }) }),
								returnKey: "done",
								testID: "detail-find",
							}),
						h.view.style(s.options).prop("role", many ? "list" : "radiogroup").prop("accessibilityLabel", editing.label).children(
						items.map((o) =>
							Pressable(h, { onPress: DetailMessage.PickedOption({ value: o.value }), props: { ...pressFeedback(s.pressed) } })
								.key(o.value)
								.style(s.option)
								.prop("role", many ? "checkbox" : "radio")
								.prop("accessibilityLabel", o.label)
								.prop("accessibilityState", a11yState({ checked: o.checked === true }))
								.children(
									marked && h.view.style(s.optionMark).children(mark(o.value)),
									h.text.style(s.optionLabel).prop("numberOfLines", 1).children(o.label),
									o.checked === true && Icon(h, "check", { size: 18, color: theme.color.accent }),
								),
						),
						fresh !== undefined &&
							Pressable(h, { onPress: DetailMessage.PickedOption({ value: NEW_CHOICE }), props: { ...pressFeedback(s.pressed) } })
								.key(NEW_CHOICE)
								.style(s.option)
								.prop("role", "button")
								.prop("accessibilityLabel", `${fresh.create}: ${fresh.label}`)
								.children(
									h.view.style(s.optionMark).children(Icon(h, "plus", { size: 16, color: theme.color.muted })),
									h.text.style(s.optionLabel).prop("numberOfLines", 1).children(h.text.style(s.optionLead).children(`${fresh.create} `), fresh.label),
								),
						),
					],
					...(many ? { footer: Button(h, { label: t(h, "agentPlan.done"), tone: "primary", onPress: DetailMessage.ClosedEditor() }) } : {}),
				})
			}
			const title = editing.key === TITLE
			const problem = title ? undefined : model.draft.trim() === "" ? undefined : invalidValue(editing, parseInput(editing, model.draft))
			return Sheet(h, {
				key: "editor",
				open: true,
				title: title ? t(h, "detail.title") : editing.label,
				onOpenChange,
				children: TextField(h, {
					label: title ? t(h, "detail.title") : editing.label,
					value: model.draft,
					onChange: (text) => DetailMessage.UpdatedDraft({ text }),
					onSubmit: DetailMessage.SubmittedDraft(),
					multiline: title || editing.kind === "text",
					keyboard: title ? "default" : keyboardOf(editing),
					...(editing.kind === "attachment" ? { description: t(h, "detail.fileUrlsSeparatedBy") } : {}),
					...(problem === undefined ? {} : { error: problem }),
					returnKey: "done",
				}),
				footer: [
					Button(h, { label: t(h, "dialog.cancel"), emphasis: "ghost", onPress: DetailMessage.ClosedEditor() }),
					Button(h, { label: t(h, "comments.save"), tone: "primary", ...(problem === undefined ? { onPress: DetailMessage.SubmittedDraft() } : { disabled: true }) }),
				],
			})
		})()

		return h.view.style(s.root).children(
			(props.trail !== undefined || position !== undefined || (props.actions ?? []).length > 0 || (props.more ?? []).length > 0) &&
				h.view.style(s.head).children(
					h.text.style(s.trail).prop("numberOfLines", 1).prop("accessibilityLabel", props.trail === undefined ? undefined : `${t(h, "detail.trail")}: ${props.trail.join(", ")}`).children((props.trail ?? []).join(" / ")),
					position !== undefined &&
						h.view.style(s.pager).children(
							h.text.style(s.position).children(t(h, "detail.nOfCount", { n: position.index + 1, count: position.count })),
							Button(h, { label: t(h, "detail.previousRecord"), iconOnly: true, size: "sm", emphasis: "ghost", icon: Icon(h, "back", { size: 16 }), ...(position.previous === null ? { disabled: true } : { onPress: DetailMessage.PressedStep({ by: -1 }) }) }),
							Button(h, { label: t(h, "detail.nextRecord"), iconOnly: true, size: "sm", emphasis: "ghost", icon: Icon(h, "forward", { size: 16 }), ...(position.next === null ? { disabled: true } : { onPress: DetailMessage.PressedStep({ by: 1 }) }) }),
						),
					// the record's own actions end the row, quiet until pressed, as the browser's header has them
					((props.actions ?? []).length > 0 || (props.more ?? []).length > 0) &&
						h.view.style(s.actions).children(
							(props.actions ?? []).map((a) => Button(h, { label: a.label, size: "sm", emphasis: "outline", tone: a.tone ?? "neutral", onPress: DetailMessage.PressedAction({ action: a.id }) }).key(a.id)),
							(props.more ?? []).length > 0 && Menu(h, {
								key: "more",
								props: { label: t(h, "detail.moreActions"), iconOnly: true, emphasis: "ghost", size: "sm", entries: props.more ?? [] },
								onEmit: only({ RequestedPick: ({ value }) => DetailMessage.PickedMore({ action: value }) }),
							}),
						),
				),
			props.banner !== undefined && props.banner !== null &&
				h.view
					.style({ ...s.banner, backgroundColor: mix(bannerTone, theme.color.panel, 0.08), borderColor: mix(bannerTone, theme.color.line, 0.3) })
					.prop("role", props.banner.tone === "danger" ? "alert" : "status")
					.children(
						h.text.style(s.bannerText).children(props.banner.text),
						props.banner.action !== undefined && Button(h, { label: props.banner.action.label, size: "sm", onPress: DetailMessage.PressedBannerAction() }),
					),
			h.view.children(
				Pressable(h, titleLocked === undefined ? { onPress: DetailMessage.PressedProperty({ key: TITLE }), props: { ...pressFeedback(s.pressed) } } : {})
					.style({ ...s.titlePressable, ...(busy(TITLE) ? s.pending : {}) })
					.prop("role", titleLocked === undefined ? "button" : "heading")
					.prop("accessibilityLabel", titleLocked === undefined ? t(h, "detail.titleTitletextEdit", { titleText }) : titleText)
					.prop("accessibilityState", busy(TITLE) ? { busy: true } : undefined)
					.children(h.text.style(s.title).children(titleText)),
				refusal(TITLE),
			),
			(props.tools ?? []).length > 0 &&
				h.view.style(s.tools).prop("role", "toolbar").prop("accessibilityLabel", t(h, "detail.tools")).children(
					(props.tools ?? []).map((tool) =>
						Pressable(h, { onPress: DetailMessage.PressedAction({ action: tool.id }), props: { ...pressFeedback(s.pressed), hitSlop: 4 } })
							.key(tool.id)
							.style(s.tool)
							.prop("role", "button")
							.prop("accessibilityLabel", tool.label)
							.prop("testID", `detail-tool-${tool.id}`)
							.children(Icon(h, tool.icon, { size: 16, color: theme.color.muted })),
					),
				),
			h.slots.body,
			// compact draws no panel with nothing in it
			(!compact || panelOf(props).length > 0) &&
				h.view.style({ gap: theme.space.sm }).children(
					h.text.style(compact ? { ...s.heading, ...s.compactHeading } : s.heading).prop("role", "heading").children(props.panelLabel ?? t(h, "detail.properties")),
					h.view.style(compact ? { ...s.fields, ...s.compactFields } : s.fields).children(panelOf(props).map(field)),
				),
			h.slots.activity,
			h.slots.footer,
			editor,
		)
	},
})
