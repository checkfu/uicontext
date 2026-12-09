import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Button } from "./Button.ts"
import { CopyButton } from "./CopyButton.ts"
import { busyWith, EventTriggersEvents, EventTriggersLogic, EventTriggersMessage, EventTriggersProps, eventsOf } from "./EventTriggers.core.ts"
import { type EventTrigger, pollEvery, type TriggerAction, triggerActions } from "./domain/EventTrigger.ts"
import { refusalOf } from "./domain/Outcome.ts"
import { relativeTime } from "./domain/Time.ts"
import { only } from "./Emit.ts"
import { FormField, Input, Select } from "./FormControls.ts"
import { labels, localeOf } from "./Locale.ts"
import { eventTriggersLabels } from "./locale/en/eventTriggers.ts"
import { ShownOnce } from "./Secret.ts"
import { SegmentedControl } from "./SegmentedControl.ts"
import { StatusBadge } from "./StatusBadge.ts"
import { liveRegion, sx } from "./Sx.ts"
import { color, corner, family, font, space, stroke, weight } from "./tokens.stylex.ts"

// What starts work when an outside app has news: the triggers that stand, each with its address or
// schedule, its actions and its recent events; then a form to add a hook or a poll. A hook's secret
// shows once.
//
//   EventTriggers(h, { props: { triggers, events, apps, sources, now, made, outcome },
//     onEmit: only({ RequestedTrigger: ({ request }) => Msg.AskedAdd({ request }), RequestedAction: ({ id, action }) => Msg.AskedAction({ id, action }), RequestedDismiss: () => Msg.PutSecretAway() }) })

export { EventTriggersEvents, EventTriggersProps }

const { t } = labels(eventTriggersLabels)

const styles = stylex.create({
	root: { display: "grid", gap: space.xl, minWidth: 0 },
	section: { display: "grid", gap: space.sm, minWidth: 0 },
	heading: { margin: 0, fontSize: font.base, fontWeight: weight.semibold, color: color.fg },
	list: {
		listStyle: "none", margin: 0, padding: 0, display: "grid",
		borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel, overflow: "hidden",
	},
	row: {
		display: "grid", gap: space.sm, minWidth: 0, paddingBlock: space.md, paddingInline: space.lg,
		borderTopWidth: { default: stroke.hairline, ":first-child": 0 }, borderTopStyle: "solid", borderTopColor: color.line,
	},
	head: { display: "flex", alignItems: "center", gap: space.sm, minWidth: 0 },
	name: { fontSize: font.sm, fontWeight: weight.medium, color: color.fg, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 },
	meta: { margin: 0, fontSize: font.xs, color: color.muted, overflowWrap: "anywhere" },
	why: { margin: 0, fontSize: font.xs, color: color.danger },
	address: { display: "flex", alignItems: "center", gap: space.sm, minWidth: 0 },
	code: {
		margin: 0, flexGrow: 1, minWidth: 0, paddingBlock: space.xs, paddingInline: space.sm, borderRadius: corner.control, backgroundColor: color.raised, color: color.fg,
		fontFamily: family.mono, fontSize: font.xs, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
	},
	actions: { display: "flex", alignItems: "center", gap: space.sm, flexWrap: "wrap" },
	ask: { margin: 0, fontSize: font.sm, color: color.fg, flexBasis: "100%" },
	events: { listStyle: "none", margin: 0, padding: 0, display: "grid", gap: space.xs },
	event: { display: "grid", gridTemplateColumns: "auto minmax(0, 1fr) auto", columnGap: space.sm, alignItems: "baseline", fontSize: font.xs },
	kind: { fontFamily: family.mono, color: color.fg },
	preview: { color: color.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", minWidth: 0 },
	when: { color: color.muted, fontVariantNumeric: "tabular-nums" },
	none: { margin: 0, fontSize: font.sm, color: color.muted },
	form: {
		display: "grid", gap: space.lg, padding: space.lg, minWidth: 0,
		borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel,
	},
	pair: { display: "grid", gap: space.lg, alignItems: "start", gridTemplateColumns: { default: "minmax(0, 1fr) minmax(0, 1fr)", "@container (max-width: 520px)": "minmax(0, 1fr)" } },
	refused: { margin: 0, fontSize: font.sm, color: color.danger },
})

const stageTone = { listening: "success", paused: "neutral", failing: "danger" } as const
const eventTone = { taken: "success", ignored: "neutral", failed: "danger" } as const

export const EventTriggers = /* @__PURE__ */ Html.component(EventTriggersLogic).make({
	view: (h, model) => {
		const p = h.props
		const locale = localeOf(h, p.locale)
		const busy = busyWith(p)
		const refusal = refusalOf(p.outcome)
		const id = h.id("event-triggers")
		const made = p.made ?? null
		const when = (iso: string) => relativeTime(iso, p.now, { locale })
		const line = (tr: EventTrigger) =>
			tr.source === "hook"
				? t(h, "eventTriggers.hookLine", { app: tr.app, events: tr.events })
				: `${t(h, "eventTriggers.pollLine", { app: tr.app, tool: tr.tool ?? "", every: String(tr.every ?? 15), events: tr.events })} · ${tr.checkedAt === undefined ? t(h, "eventTriggers.notChecked") : t(h, "eventTriggers.checked", { when: when(tr.checkedAt) })}`
		const action = (tr: EventTrigger, a: TriggerAction) =>
			Button(h, { size: "sm", ...(a === "remove" ? { emphasis: "ghost" as const } : {}) })
				.key(a)
				.attrs({ "aria-label": `${t(h, `eventTriggers.${a}`)} ${tr.label}` })
				.disabled(busy !== null)
				.on("click", EventTriggersMessage.ClickedAction({ id: tr.id, action: a }))
				.children(t(h, `eventTriggers.${a}`))
		const problem = (field: "app" | "source" | "tool" | "label") =>
			model.problem === field ? { error: t(h, field === "label" ? "eventTriggers.labelProblem" : "eventTriggers.pickProblem") } : {}
		const sources = p.sources
		const source = sources.find((s) => s.id === model.pollSource)
		return h.div.attrs(sx(styles.root)).children(
			made !== null &&
				ShownOnce(h, {
					key: "secret",
					props: { label: t(h, "eventTriggers.secretFor", { label: made.label }), value: made.secret, description: t(h, "eventTriggers.secretHint"), doneLabel: t(h, "eventTriggers.done") },
					onEmit: only({ RequestedDone: () => EventTriggersMessage.ClickedDone() }),
				}),
			h.section.attrs({ "aria-labelledby": `${id}-list`, ...sx(styles.section) }).children(
				h.h3.attrs({ id: `${id}-list`, ...sx(styles.heading) }).children(t(h, "eventTriggers.heading")),
				p.triggers.length === 0
					? h.p.attrs(sx(styles.none)).children(t(h, "eventTriggers.none"))
					: h.ul.attrs({ "aria-labelledby": `${id}-list`, ...sx(styles.list) }).children(p.triggers.map((tr) => {
						const shown = model.shown === tr.id
						const events = eventsOf(p, tr.id)
						const refused = p.outcome?.request === tr.id ? refusal : null
						return h.li.key(tr.id).attrs({ "aria-label": tr.label, "data-trigger": tr.id, ...sx(styles.row) }).children(
							h.div.attrs(sx(styles.head)).children(
								h.span.attrs({ dir: "auto", ...sx(styles.name) }).children(tr.label),
								StatusBadge(h, { label: t(h, `eventTriggers.${tr.stage}`), tone: stageTone[tr.stage] }),
							),
							h.p.attrs(sx(styles.meta)).children(line(tr)),
							h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.why) }).children(tr.stage === "failing" && tr.reason !== undefined ? t(h, "eventTriggers.why", { reason: tr.reason }) : null),
							tr.address !== undefined && h.div.attrs(sx(styles.address)).children(
								h.code.attrs({ "aria-label": t(h, "eventTriggers.address"), title: tr.address, ...sx(styles.code) }).children(tr.address),
								CopyButton(h, { key: `copy-${tr.id}`, props: { value: tr.address, label: t(h, "eventTriggers.copy"), accessibleName: `${t(h, "eventTriggers.copyAddress")}: ${tr.label}`, emphasis: "ghost" } }),
							),
							model.confirming === tr.id
								? h.div.attrs(sx(styles.actions)).children(
									h.p.attrs({ role: "status", ...sx(styles.ask) }).children(t(h, "eventTriggers.removeAsk", { label: tr.label })),
									Button(h, { tone: "danger", size: "sm" }).disabled(busy !== null).on("click", EventTriggersMessage.ConfirmedRemove({ id: tr.id })).children(t(h, "eventTriggers.remove")),
									Button(h, { size: "sm", emphasis: "ghost" }).on("click", EventTriggersMessage.ClickedKeep()).children(t(h, "eventTriggers.keep")),
								)
								: h.div.attrs(sx(styles.actions)).children(
									...triggerActions(tr).filter((a) => a !== "remove").map((a) => action(tr, a)),
									Button(h, { size: "sm", emphasis: "ghost" }).attrs({ "aria-expanded": shown ? "true" : "false", "aria-controls": `${id}-${tr.id}-events` })
										.on("click", EventTriggersMessage.ToggledEvents({ id: tr.id }))
										.children(shown ? t(h, "eventTriggers.hideEvents") : (events.length === 0 ? t(h, "eventTriggers.events") : `${t(h, "eventTriggers.events")} ${events.length}`)),
									action(tr, "remove"),
								),
							refused !== null && h.p.attrs({ role: "alert", ...sx(styles.refused) }).children(refused),
							shown && (events.length === 0
								? h.p.attrs({ id: `${id}-${tr.id}-events`, ...sx(styles.none) }).children(t(h, "eventTriggers.noEvents"))
								: h.ul.attrs({ id: `${id}-${tr.id}-events`, "aria-label": `${t(h, "eventTriggers.events")}: ${tr.label}`, ...sx(styles.events) }).children(events.map((e) =>
									h.li.key(e.id).attrs(sx(styles.event)).children(
										StatusBadge(h, { label: t(h, `eventTriggers.${e.stage}`), tone: eventTone[e.stage] }),
										h.span.attrs({ title: e.preview, ...sx(styles.preview) }).children(h.span.attrs(sx(styles.kind)).children(e.kind), ` · ${e.preview}`),
										h.span.attrs(sx(styles.when)).children(when(e.at)),
									)))),
						)
					})),
			),
			h.form.attrs({ "aria-labelledby": `${id}-add`, novalidate: "", ...sx(styles.form) }).on("submit", EventTriggersMessage.ClickedAdd()).children(
				h.h3.attrs({ id: `${id}-add`, ...sx(styles.heading) }).children(t(h, "eventTriggers.add")),
				FormField(h, { id: `${id}-kind`, label: t(h, "eventTriggers.kind"), group: true, description: t(h, model.source === "hook" ? "eventTriggers.hookHint" : "eventTriggers.pollHint") }, (field) =>
					SegmentedControl(h, {
						key: "kind", field, value: model.source,
						options: [{ value: "hook", label: t(h, "eventTriggers.hook") }, { value: "poll", label: t(h, "eventTriggers.poll") }],
						onChange: (value) => EventTriggersMessage.PickedSource({ source: value === "poll" ? "poll" : "hook" }),
					})),
				model.source === "hook"
					? h.div.key("hook").attrs(sx(styles.pair)).children(
						FormField(h, { id: `${id}-app`, label: t(h, "eventTriggers.app"), ...problem("app") }, (attrs) =>
							Select(h).attrs({ ...attrs, name: "app" }).value(model.app).on("change", ({ value }) => EventTriggersMessage.PickedApp({ app: value })).children(
								...p.apps.map((a) => h.option.key(a.id).attrs({ value: a.id }).children(a.name)),
							)),
						FormField(h, { id: `${id}-events`, label: t(h, "eventTriggers.eventsFilter"), description: t(h, "eventTriggers.eventsHint") }, (attrs) =>
							Input(h).attrs({ ...attrs, name: "events", autocomplete: "off", spellcheck: "false" }).value(model.events).on("input", ({ value }) => EventTriggersMessage.TypedEvents({ text: value }))),
					)
					: sources.length === 0
						? h.p.key("no-sources").attrs(sx(styles.none)).children(t(h, "eventTriggers.noSources"))
						: h.div.key("poll").attrs(sx(styles.pair)).children(
							FormField(h, { id: `${id}-source`, label: t(h, "eventTriggers.source"), ...problem("source") }, (attrs) =>
								Select(h).attrs({ ...attrs, name: "source" }).value(model.pollSource).on("change", ({ value }) => EventTriggersMessage.PickedPollSource({ id: value })).children(
									...sources.map((s) => h.option.key(s.id).attrs({ value: s.id }).children(s.name)),
								)),
							FormField(h, { id: `${id}-tool`, label: t(h, "eventTriggers.tool"), ...problem("tool") }, (attrs) =>
								Select(h).attrs({ ...attrs, name: "tool" }).value(model.tool).on("change", ({ value }) => EventTriggersMessage.PickedTool({ tool: value })).children(
									...(source?.tools ?? []).map((tool) => h.option.key(tool).attrs({ value: tool }).children(tool)),
								)),
							FormField(h, { id: `${id}-every`, label: t(h, "eventTriggers.every") }, (attrs) =>
								Select(h).attrs({ ...attrs, name: "every" }).value(String(model.every)).on("change", ({ value }) => EventTriggersMessage.PickedEvery({ every: Number(value) })).children(
									...pollEvery.map((n) => h.option.key(String(n)).attrs({ value: String(n) }).children(t(h, "eventTriggers.everyMinutes", { n: String(n) }))),
								)),
						),
				FormField(h, { id: `${id}-label`, label: t(h, "eventTriggers.label"), description: t(h, "eventTriggers.labelHint"), ...problem("label") }, (attrs) =>
					Input(h).attrs({ ...attrs, name: "label", autocomplete: "off", maxlength: "80" }).value(model.label).on("input", ({ value }) => EventTriggersMessage.TypedLabel({ text: value }))),
				h.div.attrs(sx(styles.actions)).children(
					Button(h, { tone: "primary" }).attrs({ type: "submit", "aria-busy": busy === "add" ? "true" : undefined }).disabled(busy !== null || made !== null || (model.source === "poll" && sources.length === 0))
						.children(busy === "add" ? t(h, "eventTriggers.adding") : t(h, "eventTriggers.add")),
					refusal !== null && p.outcome?.request === "add" && h.p.attrs({ role: "alert", ...sx(styles.refused) }).children(refusal),
				),
			),
		)
	},
})
