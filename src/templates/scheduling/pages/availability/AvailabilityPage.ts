import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import * as Agent from "../../../../agent/Agent.ts"
import { addDays, wallTime } from "../../../../dates/DateMath.ts"
import { Availability, computeSlots, slotsByDay } from "../../../../schedule/Availability.ts"
import { AvailabilityEditor } from "../../../../schedule/AvailabilityEditor.ts"
import { expandEvents, millis } from "../../../../schedule/Events.ts"
import { sx } from "../../../../Sx.ts"
import { color, corner, font, space, weight } from "../../../../tokens.stylex.ts"
import { frame, PageBar } from "../../../../AppFrame.ts"
import { QueryView } from "../../../../QueryView.ts"
import { EmptyState } from "../../../../States.ts"
import { BookingTag, me, timeZone } from "../../domain/Scheduling.ts"
import { ListAvailability } from "../../queries/ListAvailability.ts"
import { ListEvents } from "../../queries/ListEvents.ts"
import { ReloadScheduling } from "../../queries/ReloadScheduling.ts"
import { Scheduling, SchedulingLive } from "../../services/Scheduling.ts"
import { formatTime } from "../../../../domain/Time.ts"
import { SIDEBAR } from "../../routes.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"

// `/availability`: your weekly hours, date overrides and booking rules, saved as you change them.
// Beside them, the next times a 30-minute booking would be offered, so a change shows its effect
// at once: turn off Friday and Friday's times go.

export const AvailabilityPageMessage = UiSchema.TaggedEnum({
	RequestedChangeAvailability: { value: Availability },
	SucceededSaveAvailability: { seq: Schema.Number },
	FailedSaveAvailability: { seq: Schema.Number, reason: Schema.String },
	ClickedRetry: {},
})

export class SaveAvailability extends Command.Service<SaveAvailability>()("scheduling/SaveAvailability", {
	args: { value: Availability, seq: Schema.Number },
	success: AvailabilityPageMessage,
	mode: "switch",
	invalidates: () => [BookingTag],
}) {
	static readonly layer = this.toLayer(Scheduling.useSync((s) => ({ value, seq }) =>
		s.setAvailability(me, value).pipe(Effect.match({
			onSuccess: () => AvailabilityPageMessage.SucceededSaveAvailability({ seq }),
			onFailure: ({ reason }) => AvailabilityPageMessage.FailedSaveAvailability({ seq, reason }),
		}))))
}

const AvailabilityPageModel = Schema.Struct({
	/** what the person set, ahead of the saved value until the save lands */
	draft: Schema.NullOr(Availability),
	seq: Schema.Number,
	status: Schema.Literals(["idle", "saving", "saved", "failed"]),
	error: Schema.NullOr(Schema.String),
})

const AvailabilityAgent = Agent.contract({
	component: "AvailabilityPage",
	message: AvailabilityPageMessage,
	id: () => "scheduling-availability",
	label: () => "Availability",
	snapshot: { schema: Schema.Struct({ status: Schema.String }), from: (model: typeof AvailabilityPageModel.Type) => ({ status: model.status }) },
	actions: { RequestedChangeAvailability: { description: "Replace the weekly hours, overrides and booking rules with a whole new value" } },
})

const narrow = "@container (max-width: 900px)"
const styles = stylex.create({
	body: { display: "grid", gridTemplateColumns: { default: "minmax(0, 1fr) 280px", [narrow]: "minmax(0, 1fr)" }, gap: space.xxl, paddingInline: { default: space.xl, "@container (max-width: 639px)": space.md }, paddingBlock: space.xl, overflowY: "auto", overscrollBehavior: "contain", minBlockSize: 0, alignItems: "start" },
	status: { fontSize: font.sm, color: color.muted, fontVariantNumeric: "tabular-nums" },
	failed: { color: color.danger },
	preview: { display: "grid", gap: space.md, padding: space.lg, borderRadius: corner.card, backgroundColor: color.raised, position: { default: "sticky", [narrow]: "static" }, insetBlockStart: 0 },
	heading: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold },
	hint: { margin: 0, fontSize: font.xs, color: color.muted },
	days: { margin: 0, padding: 0, listStyle: "none", display: "grid", gap: space.sm },
	day: { display: "grid", gap: space.xxs, fontSize: font.sm },
	dayName: { fontWeight: weight.medium },
	times: { color: color.muted, fontVariantNumeric: "tabular-nums", fontSize: font.xs },
})

export const AvailabilityPageNoDeps = Html.component({
	name: "AvailabilityPage",
	props: Schema.Struct({ now: Schema.String }),
	model: AvailabilityPageModel,
	message: AvailabilityPageMessage,
	reads: { locale: localeSource },
	queries: { availability: { query: ListAvailability, args: () => ({}) }, events: { query: ListEvents, args: () => ({}) } },
	restore: (model) => ({ ...model, status: model.status === "saving" ? "idle" : model.status }),
}).make({
	init: () => ({ draft: null, seq: 0, status: "idle", error: null }),
	subscriptions: ($) => [AvailabilityAgent($)],
	update: {
		RequestedChangeAvailability: ($, { value }) => $.evolve({ draft: value, seq: (n) => n + 1, status: "saving", error: null })
			.run(SaveAvailability.make({ value, seq: $.model.seq + 1 }).pipe(Command.afterRefetch("3 seconds"))),
		// only the newest save speaks; an older one's answer is stale
		SucceededSaveAvailability: ($, { seq }) => (seq === $.model.seq ? $.evolve({ status: "saved", draft: null }) : $.model),
		FailedSaveAvailability: ($, { seq, reason }) => (seq === $.model.seq ? $.evolve({ status: "failed", error: reason }) : $.model),
		ClickedRetry: ($) => $.run(ReloadScheduling.make()),
	},
	view: (h, model) => {
		const now = h.props.now
		const saved = AsyncResult.getOrElse(h.queries.availability, () => ({}) as Readonly<Record<string, Availability>>)[me]
		const value = model.draft ?? saved
		const events = AsyncResult.getOrElse(h.queries.events, () => [])
		const today = wallTime(millis(now), timeZone).date
		const busy = expandEvents(events.filter((e) => e.calendar === me && e.free !== true), `${today}T00:00:00Z`, `${addDays(today, 16)}T00:00:00Z`).filter((o) => o.allDay !== true)
		const preview = value === undefined ? [] : [...slotsByDay(computeSlots({ availability: value, duration: 30, step: 30, busy, now, from: today, to: addDays(today, 14), zone: timeZone }), timeZone).entries()].slice(0, 5)
		const time = (value: string | number | Date) => formatTime(value, { locale: localeOf(h, undefined) ?? "en-US" }, { hour: "numeric", minute: "2-digit", timeZone })
		const dayName = (value: string | number | Date) => formatTime(value, { locale: localeOf(h, undefined) ?? "en-US" }, { weekday: "long", month: "short", day: "numeric", timeZone: "UTC" })
		const status = model.status === "saving" ? "Saving…" : model.status === "saved" ? "Saved" : model.status === "failed" ? (model.error ?? "Couldn't save") : ""
		return h.div.attrs(sx(frame.page)).children(
			PageBar(h, { sidebarId: SIDEBAR, trail: [{ label: "Availability" }], actions: [h.span.attrs({ role: "status", ...sx(styles.status, model.status === "failed" && styles.failed) }).children(status)] }),
			QueryView(h, AsyncResult.all({ availability: h.queries.availability, events: h.queries.events }), {
				label: "Loading your hours",
				fill: true,
				loading: () => h.p.attrs({ role: "status", ...sx(styles.body, styles.status) }).children("Loading…"),
				isEmpty: () => value === undefined,
				empty: () => EmptyState(h, { headingLevel: 2, title: "No hours set", hint: "Your weekly hours aren’t set up yet." }),
				copy: { Unreachable: "Couldn’t load your availability." },
				retry: AvailabilityPageMessage.ClickedRetry(),
				ready: () => value !== undefined && h.div.attrs(sx(styles.body)).children(
					AvailabilityEditor(h, { key: "availability", props: { value, now, locale: localeOf(h, undefined) ?? "en-US" }, onEmit: { RequestedChange: ({ value: next }) => AvailabilityPageMessage.RequestedChangeAvailability({ value: next }) } }),
					h.aside.attrs({ "aria-labelledby": "availability-preview", ...sx(styles.preview) }).children(
						h.h2.attrs({ id: "availability-preview", ...sx(styles.heading) }).children("Next open times"),
						h.p.attrs(sx(styles.hint)).children("For a 30-minute booking, after your calendar and notice."),
						preview.length === 0
							? h.p.attrs(sx(styles.hint)).children("Nothing in the next two weeks. Add hours to open times.")
							: h.ul.attrs(sx(styles.days)).children(preview.map(([day, slots]) => h.li.key(day).attrs(sx(styles.day)).children(
								h.span.attrs(sx(styles.dayName)).children(dayName(Date.parse(`${day}T00:00:00Z`))),
								h.span.attrs(sx(styles.times)).children(`${slots.slice(0, 6).map((s) => time(millis(s.start))).join(", ")}${slots.length > 6 ? ` and ${slots.length - 6} more` : ""}`),
							))),
					),
				),
			}),
		)
	},
})

export const AvailabilityPage = AvailabilityPageNoDeps.pipe(Component.provide(
	Layer.mergeAll(ListAvailability.layer, ListEvents.layer, SaveAvailability.layer).pipe(Layer.provide(SchedulingLive)),
))
