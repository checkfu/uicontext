import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { a11yState } from "../../../../native/AccessibilityState.ts"
import { Button } from "../../../../native/Button.ts"
import { Chip } from "../../../../native/Chip.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { Switch } from "../../../../native/Switch.ts"
import { TextField } from "../../../../native/TextField.ts"
import { RowSeparator } from "../../../../native/Separator.ts"
import { themed, themeOf, themeSource, pressFeedback } from "../../../../native/Theme.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { drawsLargeTitle, LargeTitle, PageProp, pageScroll } from "../../../../native/LargeTitle.ts"
import { EventColor, eventColors } from "../../../../schedule/Events.ts"
import { ReloadScheduling } from "../../queries/ReloadScheduling.ts"
import { EventTypeRecord, me } from "../../domain/Scheduling.ts"
import { ListEventTypes } from "../../queries/ListEventTypes.ts"
import { SchedulingRoute } from "../../routes.ts"
import { SaveEventType } from "../../writes.ts"

// Your booking pages: each event type with its length and where it happens, and a switch for
// whether it takes bookings. A row opens the page a visitor sees; Edit opens its settings in a
// sheet, as does New booking page: the title, the link, the lengths offered, where, and a color.

const LENGTHS = [15, 30, 45, 60, 90] as const

const Field = Schema.Literals(["title", "slug", "location", "description"])

const BookingPagesMessage = UiSchema.TaggedEnum({
	PressedType: { host: Schema.String, slug: Schema.String },
	PressedRetry: {},
	ToggledActive: { type: Schema.String, checked: Schema.Boolean },
	PressedEdit: { type: Schema.String },
	PressedNew: {},
	ChangedField: { field: Field, value: Schema.String },
	ToggledLength: { minutes: Schema.Number },
	PickedColor: { color: EventColor },
	PressedSave: {},
	ClosedEditor: {},
	SucceededSave: { title: Schema.String },
	FailedSave: { reason: Schema.String },
})

const BookingPagesModel = Schema.Struct({
	editing: Schema.NullOr(Schema.Struct({ draft: EventTypeRecord, tried: Schema.Boolean, error: Schema.NullOr(Schema.String), busy: Schema.Boolean })),
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { paddingVertical: t.space.lg, gap: t.space.lg },
	top: { paddingHorizontal: t.space.xl, alignItems: "flex-start" },
	list: { borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.control + t.space.lg, paddingStart: t.space.xl, paddingEnd: t.space.md, paddingVertical: t.space.sm, backgroundColor: t.color.panel },
	open: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: t.space.md, alignSelf: "stretch" },
	pressed: { opacity: t.state.pressed },
	dot: { width: 10, height: 10, borderRadius: t.corner.pill },
	text: { flex: 1, minWidth: 0, gap: t.space.xxs },
	title: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg },
	meta: { ...t.type.meta, color: t.color.muted },
	off: { opacity: 0.6 },
	form: { gap: t.space.lg },
	group: { gap: t.space.sm },
	label: { ...t.type.control, color: t.color.fg },
	chips: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm },
	swatch: { width: 32, height: 32, borderRadius: t.corner.pill, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: "transparent" },
	swatchOn: { borderColor: t.color.fg },
	swatchFill: { width: 22, height: 22, borderRadius: t.corner.pill },
	error: { ...t.type.meta, color: t.color.danger },
} as const))

const minutes = (n: number) => (n < 60 ? `${n} min` : n === 60 ? "1 hour" : `${n / 60} hours`)
const lengths = (type: EventTypeRecord) => type.durations.map(minutes).join(" or ")

const problemsOf = (draft: EventTypeRecord) => ({
	title: draft.title.trim() === "" ? "Give the page a title." : undefined,
	slug: /^[a-z0-9-]+$/u.test(draft.slug.trim().toLowerCase()) ? undefined : "Use letters, numbers and dashes.",
	durations: draft.durations.length === 0 ? "Offer at least one length." : undefined,
})

const blank: EventTypeRecord = { id: "", slug: "", host: me, title: "", durations: [30], location: "Video call", color: "blue", active: true }

const save = (type: EventTypeRecord) =>
	SaveEventType.make({ type }).pipe(Command.match({
		onSuccess: (saved) => BookingPagesMessage.SucceededSave({ title: saved.title }),
		onFailure: ({ reason }) => BookingPagesMessage.FailedSave({ reason }),
	}))

export const BookingPages = Native.component({
	name: "SchedulingBookingPages",
	props: Schema.Struct({ page: Schema.optional(PageProp) }),
	model: BookingPagesModel,
	message: BookingPagesMessage,
	reads: { theme: themeSource },
	queries: { types: { query: ListEventTypes, args: () => ({}) } },
}).make({
	init: () => ({ editing: null }),
	update: ($, message) => {
		const types = AsyncResult.getOrElse($.queries.types, () => [])
		const editing = $.model.editing
		const edit = (patch: Partial<EventTypeRecord>) => (editing === null ? $.model : $.evolve({ editing: { ...editing, draft: { ...editing.draft, ...patch } } }))
		return BookingPagesMessage.match(message, {
			PressedRetry: () => $.run(ReloadScheduling.make()),
			PressedType: ({ host, slug }) => $.run(Router.push(SchedulingRoute, SchedulingRoute.Book({ params: { host, type: slug } })).pipe(Command.asNoop)),
			ToggledActive: ({ type, checked }) => {
				const found = types.find((t) => t.id === type)
				return found === undefined ? $.model : $.run(save({ ...found, active: checked }))
			},
			PressedEdit: ({ type }) => {
				const found = types.find((t) => t.id === type)
				return found === undefined ? $.model : $.evolve({ editing: { draft: found, tried: false, error: null, busy: false } })
			},
			PressedNew: () => $.evolve({ editing: { draft: blank, tried: false, error: null, busy: false } }),
			ChangedField: ({ field, value }) => edit({ [field]: field === "slug" ? value.toLowerCase().replaceAll(/\s+/gu, "-") : value }),
			ToggledLength: ({ minutes: n }) => {
				if (editing === null) return $.model
				const on = editing.draft.durations.includes(n)
				return edit({ durations: on ? editing.draft.durations.filter((d) => d !== n) : [...editing.draft.durations, n].sort((a, b) => a - b) })
			},
			PickedColor: ({ color }) => edit({ color }),
			PressedSave: () => {
				if (editing === null || editing.busy) return $.model
				const problems = problemsOf(editing.draft)
				if (problems.title !== undefined || problems.slug !== undefined || problems.durations !== undefined) return $.evolve({ editing: { ...editing, tried: true } })
				return $.evolve({ editing: { ...editing, tried: true, busy: true, error: null } }).run(save(editing.draft))
			},
			ClosedEditor: () => $.evolve({ editing: null }),
			// a switch's save answers here too: only the editor's says so
			SucceededSave: ({ title }) => (editing === null || !editing.busy ? $.model : $.evolve({ editing: null }).send(ToastProvider, showToast({ id: `type|${title}`, title: `Saved “${title}”`, variant: "success" }))),
			FailedSave: ({ reason }) => (editing === null || !editing.busy ? $.send(ToastProvider, showToast({ id: `type-failed|${reason}`, title: reason, variant: "danger" })) : $.evolve({ editing: { ...editing, busy: false, error: reason } })),
		})
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const page = h.props.page
		if (!AsyncResult.isSuccess(h.queries.types)) return h.view.style(s.screen).children(LargeTitle(h, page), QueryView(h, h.queries.types, { label: "Loading booking pages", fill: true, retry: BookingPagesMessage.PressedRetry(), ready: () => null }))
		const types = AsyncResult.getOrElse(h.queries.types, () => []).filter((t) => t.host === me)
		const editor = editorSheet(h, model.editing)
		if (types.length === 0) {
			return h.view.style(s.screen).children(
				LargeTitle(h, page),
				EmptyState(h, { title: "No booking pages yet", hint: "A booking page lets people pick a time on your calendar from a link.", actions: Button(h, { label: "Make one", tone: "primary", onPress: BookingPagesMessage.PressedNew(), testID: "type-new" }) }),
				editor,
			)
		}
		const row = (type: EventTypeRecord, i: number) =>
			h.view.key(type.id).style(s.row).children(
				Pressable(h, { onPress: BookingPagesMessage.PressedType({ host: type.host, slug: type.slug }), props: { ...pressFeedback(s.pressed) } })
					.style(type.active ? s.open : { ...s.open, ...s.off })
					.prop("role", "button")
					.prop("accessibilityLabel", [type.title, lengths(type), type.location, type.active ? undefined : "Paused"].filter((x) => x !== undefined).join(". "))
					.prop("accessibilityHint", "Opens the page people book on")
					.prop("testID", `type-${type.slug}`)
					.children(
						h.view.style({ ...s.dot, backgroundColor: theme.choice[type.color] }),
						h.view.style(s.text).children(
							h.text.style(s.title).prop("numberOfLines", 1).children(type.title),
							h.text.style(s.meta).prop("numberOfLines", 1).children(type.active ? `${lengths(type)} · ${type.location}` : `Paused · ${lengths(type)}`),
						),
					),
				Switch(h, { key: `active-${type.id}`, checked: type.active, ariaLabel: `Taking bookings: ${type.title}`, onToggle: (checked) => BookingPagesMessage.ToggledActive({ type: type.id, checked }), testID: `type-${type.slug}-active` }),
				Button(h, { label: "Edit", size: "sm", emphasis: "ghost", onPress: BookingPagesMessage.PressedEdit({ type: type.id }), testID: `type-${type.slug}-edit` }),
				// from the title's edge, the dot in the margin; the last closes the group edge to edge
				RowSeparator(h, i === types.length - 1 ? { inset: 0 } : { inset: theme.space.xl + 10 + theme.space.md }),
			)
		return h.view.style(s.screen).children(
			// the large title sits right under the bar, with no padding over it
			h.scroll.style(s.screen).contentContainerStyle(drawsLargeTitle(h, page) ? { ...s.content, paddingTop: 0 } : s.content).pipe(pageScroll(h, page)).children(
				LargeTitle(h, page),
				h.view.style(s.top).children(Button(h, { label: "New booking page", size: "sm", emphasis: "outline", onPress: BookingPagesMessage.PressedNew(), testID: "type-new" })),
				h.view.style(s.list).children(types.map(row)),
			),
			editor,
		)
	},
})

/** The settings of a page, new or not, in a sheet: what the browser's dialog asks. */
const editorSheet = (h: Native.H<typeof BookingPagesMessage.Type>, editing: typeof BookingPagesModel.Type["editing"]) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const draft = editing?.draft ?? blank
	const problems = editing !== null && editing.tried ? problemsOf(draft) : { title: undefined, slug: undefined, durations: undefined }
	const field = (key: typeof Field.Type, label: string, extra: { readonly placeholder?: string; readonly hint?: string; readonly error?: string | undefined; readonly optional?: boolean; readonly multiline?: boolean; readonly autoCapitalize?: "none" } = {}) =>
		TextField(h, {
			key, label, value: draft[key] ?? "", testID: `type-${key}`,
			onChange: (value) => BookingPagesMessage.ChangedField({ field: key, value }),
			...(extra.placeholder === undefined ? {} : { placeholder: extra.placeholder }),
			...(extra.hint === undefined ? {} : { hint: extra.hint }),
			...(extra.error === undefined ? {} : { error: extra.error }),
			...(extra.optional === true ? { optional: true } : {}),
			...(extra.multiline === true ? { multiline: true } : {}),
			...(extra.autoCapitalize === undefined ? {} : { autoCapitalize: extra.autoCapitalize }),
		})
	return Sheet(h, {
		key: "type-editor",
		open: editing !== null,
		title: draft.id === "" ? "New booking page" : "Edit booking page",
		onOpenChange: (open) => (open ? undefined : BookingPagesMessage.ClosedEditor()),
		children: h.view.style(s.form).children(
			field("title", "Title", { placeholder: "Intro call", error: problems.title }),
			field("slug", "Link", { placeholder: "intro", hint: `/book/${me}/${draft.slug === "" ? "…" : draft.slug}`, error: problems.slug, autoCapitalize: "none" }),
			h.view.style(s.group).prop("role", "group").prop("accessibilityLabel", "Lengths").children(
				h.text.style(s.label).children("Lengths"),
				h.view.style(s.chips).children(LENGTHS.map((n) => h.view.key(String(n)).children(Chip(h, {
					label: minutes(n), selected: draft.durations.includes(n), onPress: BookingPagesMessage.ToggledLength({ minutes: n }), testID: `type-length-${n}`,
				})))),
				problems.durations !== undefined && h.text.style(s.error).prop("role", "alert").children(problems.durations),
			),
			field("location", "Where", { placeholder: "Video call, a phone number or an address" }),
			field("description", "What it's for", { optional: true, multiline: true }),
			h.view.style(s.group).children(
				h.text.style(s.label).children("Color"),
				h.view.style(s.chips).prop("role", "radiogroup").prop("accessibilityLabel", "Color").children(eventColors.map((c) => {
					const on = draft.color === c
					return Pressable(h, { onPress: BookingPagesMessage.PickedColor({ color: c }), props: { ...pressFeedback(s.pressed) } })
						.key(c)
						.style(on ? { ...s.swatch, ...s.swatchOn } : s.swatch)
						.prop("role", "radio")
						.prop("accessibilityLabel", c[0]!.toUpperCase() + c.slice(1))
						.prop("accessibilityState", a11yState({ checked: on }))
						.prop("testID", `type-color-${c}`)
						.children(h.view.style({ ...s.swatchFill, backgroundColor: theme.choice[c] }))
				})),
			),
			editing?.error !== null && editing?.error !== undefined && h.text.style(s.error).prop("role", "alert").children(editing.error),
		),
		footer: [
			Button(h, { label: "Cancel", emphasis: "ghost", onPress: BookingPagesMessage.ClosedEditor() }).key("cancel"),
			Button(h, { label: "Save", tone: "accent", busy: editing?.busy === true, busyLabel: "Saving…", onPress: BookingPagesMessage.PressedSave(), testID: "type-save" }).key("save"),
		],
	})
}
