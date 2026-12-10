import * as Native from "@effect/ui-native/Native"
import {
	ActivityEvents,
	ActivityMessage,
	ActivityModel,
	ActivityProps,
	ACTOR_MARKS,
	byDay,
	canRestore,
	dayLabel,
	entryText,
	FOLD,
	FOLDED_SHOWN,
	groupEntries,
	newestWindow,
	pageSize,
	timeText,
} from "../Activity.core.ts"
import type { ActivityEntry, ActivityValue } from "../domain/Activity.ts"
import { localeSource } from "../locale/key.ts"
import { countLabel, labels, localeRead } from "../locale/labels.ts"
import { activityLabels } from "../locale/en/activity.ts"
import { Avatar } from "./Avatar.ts"
import { Button } from "./Button.ts"
import { EmptyState } from "./EmptyState.ts"
import { Skeleton } from "./Skeleton.ts"
import { themed, themeOf, themeSource, trackOf } from "./Theme.ts"
import { a11yState } from "./AccessibilityState.ts"

const { t } = labels(activityLabels)

// An object's history on a phone: under a heading per day, who did what, from what to what, and
// when. Nearby entries by one actor share a mark, and a long run folds after three. A long history
// shows its newest page with "Show earlier". Each entry is one sentence to a screen reader; a
// restorable one has Restore, which asks the app.
//
//   Activity(h, { props: { label: "Activity", entries, now }, onEmit: { RequestedRestore: ({ entry }) => Msg.Restored({ entry }) } })

const MARK = 22

const styles = themed((t) => ({
	root: { gap: t.space.md },
	day: { gap: t.space.xs },
	dayLabel: { ...t.type.meta, fontWeight: t.weight.semibold, color: t.color.faint, textTransform: "uppercase", letterSpacing: trackOf(t, "caps", t.font.meta) },
	group: { flexDirection: "row", gap: t.space.md, paddingVertical: t.space.xs },
	compact: { borderBottomWidth: t.stroke.hairline, borderColor: t.color.line, paddingVertical: t.space.sm },
	mark: { width: MARK, height: MARK, borderRadius: MARK / 2, alignItems: "center", justifyContent: "center", backgroundColor: t.color.panel },
	markText: { ...t.type.meta, color: t.color.agent },
	body: { flex: 1, minWidth: 0, gap: t.space.xs },
	entry: { gap: t.space.xxs },
	line: { ...t.type.body, color: t.color.muted },
	name: { color: t.color.fg, fontWeight: t.weight.semibold },
	agent: { color: t.color.agent },
	value: { color: t.color.fg, fontWeight: t.weight.medium },
	time: { color: t.color.faint },
	detail: { ...t.type.body, color: t.color.muted, paddingStart: t.space.md, borderStartWidth: t.stroke.hairline, borderColor: t.color.line },
	actions: { flexDirection: "row", flexWrap: "wrap", gap: t.space.xs },
	note: { ...t.type.meta, color: t.color.muted },
} as const))

export const Activity = Native.component({
	name: "Activity",
	props: ActivityProps,
	model: ActivityModel,
	message: ActivityMessage,
	events: ActivityEvents,
	reads: { theme: themeSource, locale: localeSource },
}).make({
	init: () => ({ more: 0, open: [] }),
	update: {
		ClickedShowEarlier: ($) => $.evolve({ more: (n) => n + 1 }),
		ClickedShowGroup: ($, { group }) => $.evolve({ open: (open) => (open.includes(group) ? open : [...open, group]) }),
		ClickedRestore: ($, { entry }) => (canRestore($.props, entry) ? $.emit(ActivityEvents.RequestedRestore({ entry })) : $.model),
	},
	view: (h, model) => {
		const props = h.props
		const theme = themeOf(h)
		const s = styles(theme)
		const locale = props.locale ?? localeRead(h)?.locale
		if (props.loading === true) {
			return h.view.style(s.root).prop("accessibilityLabel", props.label).prop("accessibilityState", a11yState({ busy: true })).children(
				...[0, 1, 2].map((i) => h.view.key(String(i)).children(Skeleton(h, { lines: 2 }))),
			)
		}
		const compact = props.presentation === "compact"
		const newestFirst = props.order === "newest-first"
		const size = pageSize(props)
		const visible = newestWindow(props, size * (model.more + 1))
		const hidden = props.entries.length - visible.length
		const when = (at: string) => timeText(at, props.now, locale, props.timeZone)

		const value = (v: ActivityValue | null | undefined) =>
			v === undefined || v === null ? [] : [" ", h.text.style(s.value).children(v.label)]
		const entryView = (entry: ActivityEntry, first: boolean) => {
			const agent = entry.actor.kind !== "person"
			const who = entry.onBehalfOf === undefined ? entry.actor.name : t(h, "activity.actorFor", { actor: entry.actor.name, onBehalfOf: entry.onBehalfOf.name })
			return h.view.key(entry.id).style(s.entry).children(
				h.text
					.style(s.line)
					.prop("accessibilityLabel", `${entryText(entry)}, ${when(entry.at)}`)
					.children(
						first && h.text.style({ ...s.name, ...(agent ? s.agent : {}) }).children(who),
						first && entry.via !== undefined && ` ${t(h, "activity.viaVia", { via: entry.via })}`,
						first ? ` ${entry.action}` : entry.action,
						...value(entry.from),
						entry.from != null && entry.to != null && " → ",
						...value(entry.to),
						h.text.style(s.time).children(` · ${when(entry.at)}`),
					),
				entry.detail !== undefined && h.text.style(s.detail).children(entry.detail),
				entry.restore !== undefined &&
					h.view.style(s.actions).children(
						Button(h, { label: entry.restore, size: "sm", emphasis: "ghost", ...(props.restoreDisabled === undefined ? { onPress: ActivityMessage.ClickedRestore({ entry: entry.id }) } : { disabled: true }) }),
					),
			)
		}

		const groupView = (group: ReadonlyArray<ActivityEntry>) => {
			const first = group[0]!
			const actor = first.actor
			// a group stays open when earlier entries join it and its first entry changes
			const folded = group.length > FOLD && !group.some((e) => model.open.includes(e.id))
			const shown = folded ? group.slice(0, FOLDED_SHOWN) : group
			return h.view.key(first.id).style({ ...s.group, ...(compact ? s.compact : {}) }).children(
				h.view.style(s.mark).prop("importantForAccessibility", "no-hide-descendants").prop("accessibilityElementsHidden", true).children(
					actor.kind === "person" ? Avatar(h, { id: actor.id, name: actor.name, size: "xs" }) : h.text.style(s.markText).children(ACTOR_MARKS[actor.kind]),
				),
				h.view.style(s.body).children(
					...shown.map((entry, i) => entryView(entry, i === 0)),
					folded &&
						Button(h, {
							label: t(h, "activity.showFormatcountByName", { formatCount: countLabel(h, group.length - FOLDED_SHOWN, "moreChange"), name: actor.name }),
							size: "sm",
							emphasis: "ghost",
							onPress: ActivityMessage.ClickedShowGroup({ group: first.id, reveal: group[FOLDED_SHOWN]!.id }),
						}),
				),
			)
		}
		const list = (entries: ReadonlyArray<ActivityEntry>) => (compact ? entries.map((e) => [e]) : groupEntries(entries)).map(groupView)

		const earlier = hidden > 0 &&
			h.view.key("earlier").style(s.actions).children(Button(h, {
				label: hidden > size
					? t(h, "activity.showSizeEarlierTolocalestring", { size, toLocaleString: hidden.toLocaleString(locale) })
					: t(h, "activity.showHiddenEarlier", { hidden }),
				size: "sm",
				emphasis: "ghost",
				onPress: ActivityMessage.ClickedShowEarlier(),
			}))
		const restoreOff = props.restoreDisabled !== undefined && props.entries.some((e) => e.restore !== undefined)

		return h.view.style(s.root).prop("accessibilityLabel", props.label).children(
			restoreOff && h.text.key("restore-why").style(s.note).children(props.restoreDisabled ?? ""),
			!newestFirst && earlier,
			props.entries.length === 0 && h.view.key("empty").children(EmptyState(h, { title: t(h, "activity.nothingHasHappenedHere"), hint: t(h, "activity.nothingHasHappenedHereHint"), density: "compact" })),
			...(compact
				? [h.view.key("all").children(...list(visible))]
				: byDay(visible, props.timeZone).map(({ day, entries }) =>
						h.view.key(day).style(s.day).children(
							h.text.style(s.dayLabel).prop("role", "heading").children(dayLabel(entries[0]!.at, props.now, locale, props.timeZone)),
							...list(entries),
						))),
			newestFirst && earlier,
		)
	},
})
