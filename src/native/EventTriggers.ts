import * as Native from "@effect/ui-native/Native"
import { Redacted } from "effect"
import { busyWith, EventTriggersLogic, EventTriggersMessage } from "../EventTriggers.core.ts"
import { type EventTrigger, pollEvery, type TriggerAction, triggerActions } from "../domain/EventTrigger.ts"
import { refusalOf } from "../domain/Outcome.ts"
import { relativeTime } from "../domain/Time.ts"
import { labels, localeRead } from "../locale/labels.ts"
import { eventTriggersLabels } from "../locale/en/eventTriggers.ts"
import { a11yState } from "./AccessibilityState.ts"
import { Button } from "./Button.ts"
import { Chip } from "./Chip.ts"
import { CopyButton } from "./CopyButton.ts"
import { SegmentedControl } from "./SegmentedControl.ts"
import { StatusBadge } from "./StatusBadge.ts"
import { TextField } from "./TextField.ts"
import { themed, themeOf } from "./Theme.ts"

export { EventTriggersEvents, EventTriggersProps } from "../EventTriggers.core.ts"

const { t } = labels(eventTriggersLabels)

// What starts work when an outside app has news, on a phone: the browser's piece
// (../EventTriggers.core.ts). Each trigger is a card with its actions as buttons; the form picks
// with chips, since a phone has no room for selects side by side.

const styles = themed((t) => ({
	root: { gap: t.space.xl },
	card: { gap: t.space.lg, padding: t.space.lg, borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	heading: { ...t.type.body, fontWeight: t.weight.semibold, color: t.color.fg },
	label: { ...t.type.meta, fontWeight: t.weight.medium, color: t.color.fg },
	hint: { ...t.type.meta, color: t.color.muted },
	why: { ...t.type.meta, color: t.color.danger },
	secret: { ...t.type.code, padding: t.space.md, borderRadius: t.corner.control, backgroundColor: t.color.raised, color: t.color.fg },
	address: { ...t.type.code, flex: 1, color: t.color.fg },
	chips: { flexDirection: "row", flexWrap: "wrap", gap: t.space.xs },
	row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: t.space.sm },
	list: { borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel, overflow: "hidden" },
	trigger: { gap: t.space.sm, paddingVertical: t.space.md, paddingHorizontal: t.space.lg, borderTopWidth: t.stroke.hairline, borderTopColor: t.color.line },
	first: { borderTopWidth: 0 },
	name: { ...t.type.body, fontWeight: t.weight.medium, color: t.color.fg, flexShrink: 1 },
	confirm: { gap: t.space.sm, padding: t.space.md, borderRadius: t.corner.control, backgroundColor: t.color.raised },
	body: { ...t.type.body, color: t.color.fg },
	event: { gap: t.space.xxs, paddingVertical: t.space.xs },
	kind: { ...t.type.code, color: t.color.fg },
	refused: { ...t.type.meta, color: t.color.danger },
} as const))

const stageTone = { listening: "success", paused: "neutral", failing: "danger" } as const
const eventTone = { taken: "success", ignored: "neutral", failed: "danger" } as const

export const EventTriggers = /* @__PURE__ */ Native.component(EventTriggersLogic).make({
	view: (h, model) => {
		const props = h.props
		const s = styles(themeOf(h))
		const locale = props.locale ?? localeRead(h)?.locale
		const busy = busyWith(props)
		const refusal = refusalOf(props.outcome)
		const made = props.made ?? null
		const when = (iso: string) => relativeTime(iso, props.now, locale === undefined ? {} : { locale })
		const line = (tr: EventTrigger) =>
			tr.source === "hook"
				? t(h, "eventTriggers.hookLine", { app: tr.app, events: tr.events })
				: `${t(h, "eventTriggers.pollLine", { app: tr.app, tool: tr.tool ?? "", every: String(tr.every ?? 15), events: tr.events })} · ${tr.checkedAt === undefined ? t(h, "eventTriggers.notChecked") : t(h, "eventTriggers.checked", { when: when(tr.checkedAt) })}`
		const action = (tr: EventTrigger, a: TriggerAction) =>
			Button(h, { label: t(h, `eventTriggers.${a}`), size: "sm", ...(a === "remove" ? { emphasis: "ghost" as const } : {}), disabled: busy !== null, onPress: EventTriggersMessage.ClickedAction({ id: tr.id, action: a }), testID: `${a}-${tr.id}` })
				.key(a)
				.prop("accessibilityLabel", `${t(h, `eventTriggers.${a}`)} ${tr.label}`)
		const chips = (label: string, items: ReadonlyArray<{ readonly value: string; readonly label: string }>, picked: string, pick: (value: string) => typeof EventTriggersMessage.Type, error?: string) =>
			h.view.prop("role", "radiogroup").prop("accessibilityLabel", label).style({ gap: themeOf(h).space.md }).children(
				h.text.style(s.label).prop("importantForAccessibility", "no").children(label),
				h.view.style(s.chips).children(items.map((item) => Chip(h, { label: item.label, selected: item.value === picked, onPress: pick(item.value) }).key(item.value))),
				error !== undefined && h.text.style(s.refused).children(error),
			)
		const pickProblem = (field: "app" | "source" | "tool") => (model.problem === field ? t(h, "eventTriggers.pickProblem") : undefined)
		const source = props.sources.find((x) => x.id === model.pollSource)
		return h.view.style(s.root).prop("testID", "event-triggers").children(
			made !== null && h.view.key("made").style(s.card).prop("testID", "trigger-secret").children(
				h.text.style(s.heading).prop("role", "heading").children(t(h, "eventTriggers.secretFor", { label: made.label })),
				h.text.style(s.hint).children(t(h, "eventTriggers.secretHint")),
				h.text.style(s.secret).prop("selectable", true).prop("numberOfLines", 2).children(Redacted.value(made.secret)),
				h.view.style(s.row).children(
					CopyButton(h, { key: "copy-secret", props: { value: Redacted.value(made.secret), label: t(h, "eventTriggers.secretFor", { label: made.label }) } }),
					Button(h, { label: t(h, "eventTriggers.done"), size: "sm", onPress: EventTriggersMessage.ClickedDone(), testID: "trigger-secret-done" }),
				),
			),
			h.view.style({ gap: themeOf(h).space.md }).children(
				h.text.style(s.heading).prop("role", "heading").children(t(h, "eventTriggers.heading")),
				props.triggers.length === 0
					? h.text.style(s.hint).children(t(h, "eventTriggers.none"))
					: h.view.style(s.list).children(props.triggers.map((tr, i) => {
						const events = props.events.filter((e) => e.trigger === tr.id)
						const shown = model.shown === tr.id
						const refused = props.outcome?.request === tr.id ? refusal : null
						return h.view.key(tr.id).style({ ...s.trigger, ...(i === 0 ? s.first : {}) }).prop("testID", `trigger-${tr.id}`).children(
							h.view.style(s.row).children(
								h.text.style(s.name).prop("numberOfLines", 1).children(tr.label),
								StatusBadge(h, { label: t(h, `eventTriggers.${tr.stage}`), tone: stageTone[tr.stage] }),
							),
							h.text.style(s.hint).children(line(tr)),
							tr.stage === "failing" && tr.reason !== undefined && h.text.style(s.why).children(t(h, "eventTriggers.why", { reason: tr.reason })),
							tr.address !== undefined && h.view.style(s.row).children(
								h.text.style(s.address).prop("numberOfLines", 1).prop("ellipsizeMode", "middle").prop("selectable", true).children(tr.address),
								CopyButton(h, { key: `copy-${tr.id}`, props: { value: tr.address, label: t(h, "eventTriggers.copy"), accessibleName: `${t(h, "eventTriggers.copyAddress")}: ${tr.label}` } }),
							),
							model.confirming === tr.id
								? h.view.style(s.confirm).children(
									h.text.style(s.body).children(t(h, "eventTriggers.removeAsk", { label: tr.label })),
									h.view.style(s.row).children(
										Button(h, { label: t(h, "eventTriggers.remove"), size: "sm", tone: "danger", disabled: busy !== null, onPress: EventTriggersMessage.ConfirmedRemove({ id: tr.id }), testID: `confirm-remove-${tr.id}` }),
										Button(h, { label: t(h, "eventTriggers.keep"), size: "sm", onPress: EventTriggersMessage.ClickedKeep() }),
									),
								)
								: h.view.style(s.row).children(
									...triggerActions(tr).filter((a) => a !== "remove").map((a) => action(tr, a)),
									Button(h, { label: shown ? t(h, "eventTriggers.hideEvents") : (events.length === 0 ? t(h, "eventTriggers.events") : `${t(h, "eventTriggers.events")} ${events.length}`), size: "sm", emphasis: "ghost", onPress: EventTriggersMessage.ToggledEvents({ id: tr.id }), testID: `events-${tr.id}` })
										.prop("accessibilityState", a11yState({ expanded: shown })),
									action(tr, "remove"),
								),
							refused !== null && h.text.style(s.refused).prop("role", "alert").children(refused),
							shown && (events.length === 0
								? h.text.style(s.hint).children(t(h, "eventTriggers.noEvents"))
								: h.view.children(events.map((e) => h.view.key(e.id).style(s.event).children(
									h.view.style(s.row).children(
										StatusBadge(h, { label: t(h, `eventTriggers.${e.stage}`), tone: eventTone[e.stage] }),
										h.text.style(s.kind).children(e.kind),
										h.text.style(s.hint).children(when(e.at)),
									),
									h.text.style(s.hint).prop("numberOfLines", 2).children(e.preview),
								)))),
						)
					})),
			),
			h.view.key("form").style(s.card).prop("testID", "trigger-form").children(
				h.text.style(s.heading).prop("role", "heading").children(t(h, "eventTriggers.add")),
				SegmentedControl(h, {
					key: "kind", label: t(h, "eventTriggers.kind"), value: model.source, fullWidth: true, testID: "trigger-kind",
					options: [{ value: "hook", label: t(h, "eventTriggers.hook") }, { value: "poll", label: t(h, "eventTriggers.poll") }],
					onChange: (value) => EventTriggersMessage.PickedSource({ source: value === "poll" ? "poll" : "hook" }),
				}),
				h.text.style(s.hint).children(t(h, model.source === "hook" ? "eventTriggers.hookHint" : "eventTriggers.pollHint")),
				...(model.source === "hook"
					? [
						chips(t(h, "eventTriggers.app"), props.apps.map((a) => ({ value: a.id, label: a.name })), model.app, (app) => EventTriggersMessage.PickedApp({ app }), pickProblem("app")),
						TextField(h, {
							key: "events", label: t(h, "eventTriggers.eventsFilter"), description: t(h, "eventTriggers.eventsHint"), value: model.events,
							autoCapitalize: "none", returnKey: "done", onChange: (text) => EventTriggersMessage.TypedEvents({ text }), testID: "trigger-events",
						}),
					]
					: props.sources.length === 0
						? [h.text.style(s.hint).children(t(h, "eventTriggers.noSources"))]
						: [
							chips(t(h, "eventTriggers.source"), props.sources.map((x) => ({ value: x.id, label: x.name })), model.pollSource, (id) => EventTriggersMessage.PickedPollSource({ id }), pickProblem("source")),
							chips(t(h, "eventTriggers.tool"), (source?.tools ?? []).map((tool) => ({ value: tool, label: tool })), model.tool, (tool) => EventTriggersMessage.PickedTool({ tool }), pickProblem("tool")),
							chips(t(h, "eventTriggers.every"), pollEvery.map((n) => ({ value: String(n), label: t(h, "eventTriggers.everyMinutes", { n: String(n) }) })), String(model.every), (value) => EventTriggersMessage.PickedEvery({ every: Number(value) })),
						]),
				TextField(h, {
					key: "label", label: t(h, "eventTriggers.label"), description: t(h, "eventTriggers.labelHint"), value: model.label,
					autoCapitalize: "sentences", returnKey: "done", onChange: (text) => EventTriggersMessage.TypedLabel({ text }), onSubmit: EventTriggersMessage.ClickedAdd(),
					...(model.problem === "label" ? { error: t(h, "eventTriggers.labelProblem") } : {}),
					testID: "trigger-label",
				}),
				Button(h, {
					label: t(h, "eventTriggers.add"), tone: "accent", busy: busy === "add", busyLabel: t(h, "eventTriggers.adding"),
					disabled: busy !== null || made !== null || (model.source === "poll" && props.sources.length === 0), onPress: EventTriggersMessage.ClickedAdd(), testID: "trigger-add",
				}),
				refusal !== null && props.outcome?.request === "add" && h.text.style(s.refused).prop("role", "alert").children(refusal),
			),
		)
	},
})
