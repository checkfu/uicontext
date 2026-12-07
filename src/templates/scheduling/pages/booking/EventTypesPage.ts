import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../../agent/Agent.ts"
import { Button, buttonStyle } from "../../../../Button.ts"
import { Checkbox } from "../../../../Checkbox.ts"
import { CopyButton } from "../../../../CopyButton.ts"
import { Dialog } from "../../../../Dialog.ts"
import { FormField, Input, InputGroup, Textarea } from "../../../../FormControls.ts"
import { EmptyState } from "../../../../States.ts"
import { eventColors } from "../../../../schedule/Events.ts"
import { eventTints } from "../../../../schedule/TimeGrid.ts"
import { Switch } from "../../../../Switch.ts"
import { sx } from "../../../../Sx.ts"
import { showToast, ToastProvider } from "../../../../Toast.ts"
import { choice, color, corner, font, space, stroke, weight, family } from "../../../../tokens.stylex.ts"
import { SwatchPicker } from "../../../../SwatchPicker.ts"
import { frame, PageBar, FrameIcon } from "../../../../AppFrame.ts"
import { QueryView } from "../../../../QueryView.ts"
import { BookingTag, EventTypeRecord, me } from "../../domain/Scheduling.ts"
import { ListEventTypes } from "../../queries/ListEventTypes.ts"
import { ListPeople } from "../../queries/ListPeople.ts"
import { ReloadScheduling } from "../../queries/ReloadScheduling.ts"
import { bookHref, SchedulingRoute, SIDEBAR } from "../../routes.ts"
import { Scheduling, SchedulingLive } from "../../services/Scheduling.ts"
import { localeSource } from "../../../../Locale.ts"

// `/booking`: the booking pages people can open from a link, one per kind of meeting. Each says
// how long, where, and whether it's taking bookings; its link copies in one press. Edit changes the
// title, the link, the lengths offered, the place and the notes.

const LENGTHS = [15, 30, 45, 60, 90] as const

export const EventTypesPageMessage = UiSchema.TaggedEnum({
	ToggledActive: { type: Schema.String, checked: Schema.Boolean },
	ClickedEdit: { type: Schema.String },
	ClickedNew: {},
	UpdatedField: { field: Schema.Literals(["title", "slug", "location", "description"]), value: Schema.String },
	ToggledLength: { minutes: Schema.Number, checked: Schema.Boolean },
	PickedColor: { value: Schema.String },
	SubmittedType: {},
	ClosedEditor: {},
	ClickedRetry: {},
	SucceededSaveType: { title: Schema.String },
	FailedSaveType: { reason: Schema.String },
})

export class SaveType extends Command.Service<SaveType>()("scheduling/SaveType", {
	args: { type: EventTypeRecord },
	success: EventTypesPageMessage,
	invalidates: () => [BookingTag],
}) {
	static readonly layer = this.toLayer(Scheduling.useSync((s) => ({ type }) =>
		s.saveType(type).pipe(Effect.match({
			onSuccess: (saved) => EventTypesPageMessage.SucceededSaveType({ title: saved.title }),
			onFailure: ({ reason }) => EventTypesPageMessage.FailedSaveType({ reason }),
		}))))
}

const EventTypesPageModel = Schema.Struct({
	editing: Schema.NullOr(Schema.Struct({ draft: EventTypeRecord, tried: Schema.Boolean, error: Schema.NullOr(Schema.String), busy: Schema.Boolean })),
})

const EventTypesAgent = Agent.contract({
	component: "EventTypesPage",
	message: EventTypesPageMessage,
	id: () => "scheduling-event-types",
	label: () => "Booking pages",
	snapshot: { schema: Schema.Struct({ editing: Schema.NullOr(Schema.String) }), from: (model: typeof EventTypesPageModel.Type) => ({ editing: model.editing?.draft.id ?? null }) },
	actions: {
		ToggledActive: { description: "Turn a booking page on or off by its id" },
		ClickedEdit: { description: "Open a booking page's settings by its id" },
		ClickedNew: { description: "Start a new booking page" },
	},
})

const narrow = "@container (max-width: 639px)"
const styles = stylex.create({
	body: { display: "grid", gap: space.xl, paddingInline: { default: space.xl, [narrow]: space.md }, paddingBlock: space.xl, overflowY: "auto", overscrollBehavior: "contain", minBlockSize: 0, alignContent: "start" },
	heading: { margin: 0, fontSize: font.base, fontWeight: weight.semibold },
	list: { margin: 0, padding: 0, listStyle: "none", display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 300px), 1fr))", gap: space.md },
	card: {
		display: "grid", gap: space.md, padding: space.lg, borderRadius: corner.card, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, backgroundColor: color.panel,
		borderInlineStartWidth: 4, minWidth: 0,
	},
	// the color marks the edge; the card stays quiet
	cardQuiet: { backgroundColor: color.panel, borderBlockStartColor: color.line, borderBlockEndColor: color.line, borderInlineEndColor: color.line },
	off: { opacity: 0.7 },
	cardHead: { display: "flex", alignItems: "start", justifyContent: "space-between", gap: space.md },
	title: { margin: 0, fontSize: font.base, fontWeight: weight.semibold, overflowWrap: "anywhere" },
	meta: { margin: 0, fontSize: font.sm, color: color.muted },
	link: { fontFamily: family.mono, fontSize: font.xs, color: color.muted, overflowWrap: "anywhere" },
	actions: { display: "flex", flexWrap: "wrap", gap: space.sm, alignItems: "center" },
	form: { display: "grid", gap: space.lg, paddingInline: space.xxl, paddingBlockEnd: space.lg },
	lengths: { display: "flex", flexWrap: "wrap", gap: space.md },
	error: { margin: 0, color: color.danger, fontSize: font.sm },
})

const minutes = (n: number) => (n < 60 ? `${n} min` : n === 60 ? "1 hour" : `${n / 60} hours`)

const problemsOf = (draft: EventTypeRecord) => ({
	title: draft.title.trim() === "" ? "Give the page a title." : undefined,
	slug: /^[a-z0-9-]+$/u.test(draft.slug.trim().toLowerCase()) ? undefined : "Use letters, numbers and dashes.",
	durations: draft.durations.length === 0 ? "Offer at least one length." : undefined,
})

export const EventTypesPageNoDeps = Html.component({
	name: "EventTypesPage",
	props: Schema.Struct({}),
	model: EventTypesPageModel,
	message: EventTypesPageMessage,
	queries: { types: { query: ListEventTypes, args: () => ({}) }, people: { query: ListPeople, args: () => ({}) } },
	restore: () => ({ editing: null }),
	reads: { locale: localeSource, toast: { owner: ToastProvider, optional: true } },
}).make({
	init: () => ({ editing: null }),
	subscriptions: ($) => [EventTypesAgent($)],
	update: ($, message) => {
		const types = AsyncResult.getOrElse($.queries.types, () => [])
		const editing = $.model.editing
		const edit = (patch: Partial<EventTypeRecord>) => (editing === null ? $.model : $.evolve({ editing: { ...editing, draft: { ...editing.draft, ...patch } } }))
		return EventTypesPageMessage.match(message, {
			ToggledActive: ({ type, checked }) => {
				const found = types.find((t) => t.id === type)
				return found === undefined ? $.model : $.run(SaveType.make({ type: { ...found, active: checked } }).pipe(Command.afterRefetch("3 seconds")))
			},
			ClickedEdit: ({ type }) => {
				const found = types.find((t) => t.id === type)
				return found === undefined ? $.model : $.evolve({ editing: { draft: found, tried: false, error: null, busy: false } })
			},
			ClickedNew: () => $.evolve({ editing: { draft: { id: "", slug: "", host: me, title: "", durations: [30], location: "Video call", color: "blue", active: true }, tried: false, error: null, busy: false } }),
			UpdatedField: ({ field, value }) => edit({ [field]: field === "slug" ? value.toLowerCase().replaceAll(/\s+/gu, "-") : value }),
			ToggledLength: ({ minutes: n, checked }) => {
				if (editing === null) return $.model
				const list = checked ? [...new Set([...editing.draft.durations, n])].sort((a, b) => a - b) : editing.draft.durations.filter((d) => d !== n)
				return edit({ durations: list })
			},
			PickedColor: ({ value }) => (eventColors.includes(value as (typeof eventColors)[number]) ? edit({ color: value as (typeof eventColors)[number] }) : $.model),
			SubmittedType: () => {
				if (editing === null) return $.model
				const problems = problemsOf(editing.draft)
				if (problems.title !== undefined || problems.slug !== undefined || problems.durations !== undefined) return $.evolve({ editing: { ...editing, tried: true } })
				return $.evolve({ editing: { ...editing, tried: true, busy: true, error: null } }).run(SaveType.make({ type: editing.draft }).pipe(Command.afterRefetch("3 seconds")))
			},
			ClosedEditor: () => $.evolve({ editing: null }),
			ClickedRetry: () => $.run(ReloadScheduling.make()),
			SucceededSaveType: ({ title }) => editing === null ? $.model : $.evolve({ editing: null }).send(ToastProvider, showToast({ id: `type|${title}`, title: `Saved “${title}”`, variant: "success" })),
			FailedSaveType: ({ reason }) => (editing === null ? $.send(ToastProvider, showToast({ id: `type-failed|${reason}`, title: reason, variant: "danger" })) : $.evolve({ editing: { ...editing, busy: false, error: reason } })),
		})
	},
	view: (h, model) => {
		const types = AsyncResult.getOrElse(h.queries.types, () => [])
		const people = AsyncResult.getOrElse(h.queries.people, () => [])
		const origin = typeof location === "undefined" ? "" : location.origin
		const card = (t: EventTypeRecord) => {
			const host = people.find((p) => p.id === t.host)
			const href = bookHref(host?.id ?? t.host, t.slug)
			return h.li.key(t.id).attrs({ "aria-label": t.title, ...sx(styles.card, eventTints[t.color], styles.cardQuiet, !t.active && styles.off) }).children(
				h.div.attrs(sx(styles.cardHead)).children(
					h.div.children(
						h.h3.attrs(sx(styles.title)).children(t.title),
						h.p.attrs(sx(styles.meta)).children([t.durations.map(minutes).join(" or "), t.location, t.host === me ? null : host?.name].filter((x) => x !== null && x !== undefined).join(" · ")),
					),
					Switch(h, { key: `active-${t.id}`, checked: t.active, ariaLabel: `Taking bookings: ${t.title}`, size: "sm", disabled: t.host !== me, onToggle: (checked) => EventTypesPageMessage.ToggledActive({ type: t.id, checked }) }),
				),
				h.span.attrs(sx(styles.link)).children(href),
				h.div.attrs(sx(styles.actions)).children(
					CopyButton(h, { key: `copy-${t.id}`, props: { value: `${origin}${href}`, label: "Copy link", accessibleName: `Copy the link to ${t.title}` } }),
					h.a.attrs({ href, ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) }).children("Open"),
					t.host === me && Button(h, { size: "sm", emphasis: "ghost" }).attrs({ "aria-label": `Edit ${t.title}` }).on("click", EventTypesPageMessage.ClickedEdit({ type: t.id })).children("Edit"),
				),
			)
		}
		const editing = model.editing
		const problems = editing !== null && editing.tried ? problemsOf(editing.draft) : { title: undefined, slug: undefined, durations: undefined }
		const mine = types.filter((t) => t.host === me)
		const team = types.filter((t) => t.host !== me)
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Booking pages" }], actions: [Button(h, { tone: "primary", size: "sm" }).on("click", EventTypesPageMessage.ClickedNew()).children(FrameIcon(h, "plus"), "New page")] }),
			h.div.attrs(sx(styles.body)).children(
				QueryView(h, AsyncResult.all({ types: h.queries.types, people: h.queries.people }), {
					label: "Loading booking pages",
					fill: true,
					loading: () => h.p.attrs({ role: "status", ...sx(styles.meta) }).children("Loading…"),
					isEmpty: ({ types }) => types.length === 0,
					empty: () => EmptyState(h, { headingLevel: 2, title: "No booking pages yet", hint: "A booking page lets people pick a time on your calendar from a link.", actions: [Button(h, { tone: "primary", size: "sm" }).on("click", EventTypesPageMessage.ClickedNew()).children("Make one")] }),
					copy: { Unreachable: "Couldn’t load your booking pages." },
					retry: EventTypesPageMessage.ClickedRetry(),
					ready: () => [
						h.h2.key("mine-h").attrs(sx(styles.heading)).children("Yours"),
						mine.length === 0 ? h.p.key("mine-empty").attrs(sx(styles.meta)).children("None yet.") : h.ul.key("mine").attrs(sx(styles.list)).children(mine.map(card)),
						team.length > 0 && h.h2.key("team-h").attrs(sx(styles.heading)).children("Your team's"),
						team.length > 0 && h.ul.key("team").attrs(sx(styles.list)).children(team.map(card)),
						h.p.key("hours").attrs(sx(styles.meta)).children("Times come from your ", h.a.attrs({ href: SchedulingRoute.print(SchedulingRoute.Availability()) }).children("availability"), " and your calendar."),
					],
				}),
			),
			editing !== null && Dialog(h, {
				key: "type-editor", open: true, onOpenChange: () => EventTypesPageMessage.ClosedEditor(), title: editing.draft.id === "" ? "New booking page" : "Edit booking page",
				children: [
					h.form.attrs({ id: "type-editor-form", novalidate: "", ...sx(styles.form) }).on("submit", EventTypesPageMessage.SubmittedType(), { preventDefault: true }).children(
						FormField(h, { id: "type-title", label: "Title", ...(problems.title === undefined ? {} : { error: problems.title }) }, (attrs) =>
							Input(h, { invalid: problems.title !== undefined }).attrs({ ...attrs, value: editing.draft.title, placeholder: "Intro call", autofocus: "" }).on("input", ({ value }) => EventTypesPageMessage.UpdatedField({ field: "title", value }))),
						FormField(h, { id: "type-slug", label: "Link", ...(problems.slug === undefined ? {} : { error: problems.slug }) }, (attrs) =>
							InputGroup(h, { start: `/book/${me}/` }, Input(h, { invalid: problems.slug !== undefined }).attrs({ ...attrs, value: editing.draft.slug, placeholder: "intro", autocomplete: "off", spellcheck: "false" }).on("input", ({ value }) => EventTypesPageMessage.UpdatedField({ field: "slug", value })))),
						FormField(h, { id: "type-lengths", label: "Lengths", group: true, ...(problems.durations === undefined ? {} : { error: problems.durations }) }, (field) =>
							h.div.attrs({ role: "group", "aria-labelledby": field["aria-labelledby"], ...sx(styles.lengths) }).children(LENGTHS.map((n) =>
								Checkbox(h, { key: `len-${n}`, checked: editing.draft.durations.includes(n), label: minutes(n), onToggle: (checked) => EventTypesPageMessage.ToggledLength({ minutes: n, checked }) })))),
						FormField(h, { id: "type-location", label: "Where" }, (attrs) =>
							Input(h).attrs({ ...attrs, value: editing.draft.location, placeholder: "Video call, a phone number or an address" }).on("input", ({ value }) => EventTypesPageMessage.UpdatedField({ field: "location", value }))),
						FormField(h, { id: "type-description", label: "What it's for", optional: true }, (attrs) =>
							Textarea(h).attrs({ ...attrs, rows: "3", value: editing.draft.description ?? "" }).on("input", ({ value }) => EventTypesPageMessage.UpdatedField({ field: "description", value }))),
						SwatchPicker(h, {
							name: "type-color",
							label: "Color",
							size: "sm",
							// the theme's own colors, so each swatch matches its event in light and dark
							swatches: eventColors.map((c) => ({ value: choice[c], name: c[0]!.toUpperCase() + c.slice(1), ink: "scheme" as const })),
							value: choice[editing.draft.color],
							onChange: (value) => EventTypesPageMessage.PickedColor({ value: eventColors.find((c) => choice[c] === value) ?? "gray" }),
						}),
						editing.error !== null && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(editing.error),
					),
				],
				footer: [
					Button(h).key("cancel").on("click", EventTypesPageMessage.ClosedEditor()).children("Cancel"),
					Button(h, { tone: "primary", type: "submit" }).key("save").attrs({ form: "type-editor-form", disabled: editing.busy ? "" : undefined }).children(editing.busy ? "Saving…" : "Save"),
				],
			}),
		)
	},
})

export const EventTypesPage = EventTypesPageNoDeps.pipe(Component.provide(
	Layer.mergeAll(ListEventTypes.layer, ListPeople.layer, SaveType.layer).pipe(Layer.provide(SchedulingLive)),
))
