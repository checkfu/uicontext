import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { ActionToolbar, type ActionToolbarItem } from "./ActionToolbar.ts"
import { Button } from "./Button.ts"
import { Dialog, DialogBody } from "./Dialog.ts"
import { Textarea } from "./FormControls.ts"
import { only } from "./Emit.ts"
import { iconPaths, type IconName } from "./icons/paths.ts"
import { choicesOf, chosenLabel, NONE } from "./InlineCreate.core.ts"
import { labels } from "./locale/labels.ts"
import { triageActionsLabels } from "./locale/en/triageActions.ts"
import { localeOf } from "./Locale.ts"
import { Menu } from "./Menu.ts"
import { type PageKey, pageKeys } from "./PageKeys.ts"
import { SnoozePicker } from "./SnoozePicker.ts"
import { Switch } from "./Switch.ts"
import { sx } from "./Sx.ts"
import { color, corner, font, icon, space, stroke, weight } from "./tokens.stylex.ts"
import {
	acceptValues,
	NOTE_MAX,
	snoozedDay,
	type TriageAction,
	triageActions,
	TriageActionsEvents,
	TriageActionsLogic,
	TriageActionsMessage,
	TriageActionsProps,
	triageKeys,
} from "./TriageActions.core.ts"

export { TriageActionsEvents, TriageActionsMessage, TriageActionsProps }

const { t } = labels(triageActionsLabels)

// Triage Actions: the four decisions on the item in front of you, as a row of icon buttons with
// their shortcuts in the tooltips. Accept and Decline open a window for a comment and Follow updates;
// Snooze opens the snooze picker, and once snoozed the button shows the day it comes back. Mark as
// duplicate asks the app to open its own search. The app keeps which window is open.
//
//   TriageActions(h, { key: issue.id, props: { subject: `${issue.id} ${issue.title}`, open: model.triage, now },
//     onEmit: { RequestedPanel: ({ panel }) => Msg.Opened({ panel }), Accepted: ({ note, subscribe }) => Msg.Accepted({ note, subscribe }),
//       Declined: …, RequestedDuplicate: () => Msg.SearchedDuplicate(), Snoozed: ({ until }) => Msg.Snoozed({ until }) } })

const styles = stylex.create({
	glyph: { width: icon.size, height: icon.size, flexShrink: 0, fill: "none", stroke: "currentColor", strokeWidth: icon.stroke, strokeLinecap: "round", strokeLinejoin: "round" },
	body: { display: "grid", gap: space.md },
	note: { resize: "vertical", minBlockSize: 96 },
	unsnooze: { justifySelf: "start" },
	chips: { display: "flex", flexWrap: "wrap", gap: space.xs },
	pair: { display: "grid", gap: space.xs },
	card: { display: "grid", gap: space.xxs, padding: space.md, borderRadius: corner.card, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, minWidth: 0 },
	original: { borderColor: color.accent },
	eyebrow: { fontSize: font.xs, color: color.muted },
	subject: { fontSize: font.sm, fontWeight: weight.medium, overflowWrap: "anywhere" },
	meta: { fontSize: font.xs, color: color.muted },
	hint: { margin: 0, fontSize: font.sm, color: color.muted },
})

const glyphs: Readonly<Record<TriageAction, IconName>> = { accept: "check", decline: "close", duplicate: "copy", snooze: "clock" }
const names: Readonly<Record<TriageAction, "triageActions.accept" | "triageActions.decline" | "triageActions.duplicate" | "triageActions.snooze">> = {
	accept: "triageActions.accept", decline: "triageActions.decline", duplicate: "triageActions.duplicate", snooze: "triageActions.snooze",
}

const press = (action: TriageAction) => TriageActionsMessage.PressedAction({ action })

// Shift+1 arrives as "!" on a US layout and as "1" with the code on others; both count
const keyRows: ReadonlyArray<PageKey<typeof TriageActionsMessage.Type>> = [
	{ key: "!", shift: true, message: press("accept") },
	{ key: "1", shift: true, message: press("accept") },
	{ key: "@", shift: true, message: press("decline") },
	{ key: "2", shift: true, message: press("decline") },
	{ key: "#", shift: true, message: press("duplicate") },
	{ key: "3", shift: true, message: press("duplicate") },
	{ key: "h", shift: false, message: press("snooze") },
]

export const TriageActions = /* @__PURE__ */ Html.component(TriageActionsLogic).make({
	subscriptions: ($) => [$.props.shortcuts !== false && pageKeys(keyRows.filter((row) => row.message._tag === "PressedAction" && triageActions($.props).includes(row.message.action)))],
	view: (h, model) => {
		const p = h.props
		const locale = localeOf(h, p.locale)
		const offered = triageActions(p)
		const svg = (name: IconName) => h.svg.attrs({ viewBox: "0 0 24 24", "aria-hidden": "true", ...sx(styles.glyph) }).children(h.path.attr("d", iconPaths[name]))
		const snoozed = p.snoozedUntil ?? null
		const items: ReadonlyArray<ActionToolbarItem<typeof TriageActionsMessage.Type>> = offered.map((action) => {
			const day = action === "snooze" && snoozed !== null ? snoozedDay(snoozed, locale) : null
			return {
				value: action,
				label: day === null ? t(h, names[action]) : t(h, "triageActions.snoozedUntil", { when: day }),
				icon: svg(glyphs[action]),
				iconOnly: day === null,
				...(p.shortcuts === false ? {} : { shortcut: triageKeys[action] }),
				...(p.busy === true ? { disabled: true } : {}),
			}
		})
		const deciding = p.open === "accept" || p.open === "decline" ? p.open : null
		const subscribe = model.subscribe ?? p.subscribe ?? true
		const values = acceptValues(p, model)
		const original = p.duplicateOf ?? null
		const card = (subject: string, meta: string | undefined, eyebrow: string | null) =>
			h.div.attrs(sx(styles.card, eyebrow !== null && styles.original)).children(
				eyebrow !== null && h.span.attrs(sx(styles.eyebrow)).children(eyebrow),
				h.span.attrs(sx(styles.subject)).children(subject),
				meta !== undefined && h.span.attrs(sx(styles.meta)).children(meta),
			)
		return h.div.children(
			ActionToolbar(h, {
				key: "triage",
				label: t(h, "triageActions.label"),
				items,
				onPress: (value) => press(offered.find((a) => a === value) ?? "accept"),
			}),
			Dialog(h, {
				key: "decide",
				open: deciding !== null,
				size: "sm",
				title: t(h, deciding === "decline" ? "triageActions.declineTitle" : "triageActions.acceptTitle", { subject: p.subject }),
				onOpenChange: (open) => TriageActionsMessage.ChangedOpen({ open }),
				onSubmit: TriageActionsMessage.PressedConfirm(),
				children: DialogBody(h, h.div.attrs(sx(styles.body)).children(
					Textarea(h, { size: "sm", style: styles.note })
						.attrs({ "aria-label": t(h, deciding === "decline" ? "triageActions.declineNote" : "triageActions.acceptNote"), placeholder: t(h, deciding === "decline" ? "triageActions.declineNote" : "triageActions.acceptNote"), rows: "3", maxlength: String(NOTE_MAX) })
						.value(model.note)
						.on("input", ({ value }) => TriageActionsMessage.EditedNote({ text: value })),
					deciding === "accept" && (p.fields ?? []).length > 0 && h.div.attrs({ role: "group", "aria-label": t(h, "triageActions.fields"), ...sx(styles.chips) }).children(
						...(p.fields ?? []).map((field) => {
							const value = values[field.key] ?? null
							return Menu(h, {
								key: `chip:${field.key}`,
								props: {
									label: t(h, "triageActions.chip", { field: field.label, value: chosenLabel(field, value) }),
									size: "sm",
									title: field.label,
									entries: [{ _tag: "Radio", group: field.key, label: field.label, value: value ?? NONE, options: choicesOf(field) }],
								},
								onEmit: only({ RequestedPickRadio: ({ group, value: picked }) => TriageActionsMessage.PickedValue({ key: group, value: picked }) }),
							})
						}),
					),
					Switch(h, { size: "sm", checked: subscribe, label: t(h, "triageActions.subscribe"), onToggle: (on) => TriageActionsMessage.ToggledSubscribe({ on }) }),
				)),
				footer: [
					Button(h, { emphasis: "outline" }).attrs({ type: "button" }).on("click", TriageActionsMessage.ChangedOpen({ open: false })).children(t(h, "triageActions.cancel")),
					Button(h, { tone: "primary" })
						.attrs({ type: "submit", "aria-disabled": p.busy === true ? "true" : undefined })
						.children(t(h, deciding === "decline" ? "triageActions.decline" : "triageActions.accept")),
				],
			}),
			original !== null && Dialog(h, {
				key: "duplicate",
				open: p.open === "duplicate",
				size: "sm",
				title: t(h, "triageActions.duplicateTitle", { subject: p.subject }),
				onOpenChange: (open) => TriageActionsMessage.ChangedOpen({ open }),
				onSubmit: TriageActionsMessage.PressedConfirm(),
				children: DialogBody(h, h.div.attrs(sx(styles.body)).children(
					h.div.attrs(sx(styles.pair)).children(
						card(p.subject, p.meta, null),
						card(original.subject, original.meta, t(h, "triageActions.duplicateOf")),
					),
					h.p.attrs(sx(styles.hint)).children(t(h, "triageActions.duplicateHint")),
				)),
				footer: [
					Button(h, { emphasis: "ghost" }).attrs({ type: "button" }).on("click", press("duplicate")).children(t(h, "triageActions.pickAnother")),
					Button(h, { emphasis: "outline" }).attrs({ type: "button" }).on("click", TriageActionsMessage.ChangedOpen({ open: false })).children(t(h, "triageActions.cancel")),
					Button(h, { tone: "primary" })
						.attrs({ type: "submit", "aria-disabled": p.busy === true ? "true" : undefined })
						.children(t(h, "triageActions.duplicate")),
				],
			}),
			p.now !== undefined && Dialog(h, {
				key: "snooze",
				open: p.open === "snooze",
				size: "sm",
				title: t(h, "triageActions.snoozeTitle", { subject: p.subject }),
				onOpenChange: (open) => TriageActionsMessage.ChangedOpen({ open }),
				children: DialogBody(h, h.div.attrs(sx(styles.body)).children(
					SnoozePicker(h, {
						now: p.now,
						text: model.snoozeText,
						locale,
						...(p.presets === undefined ? {} : { presets: p.presets }),
						onText: (text) => TriageActionsMessage.TypedSnooze({ text }),
						onChange: (until) => TriageActionsMessage.PickedSnooze({ until }),
					}),
					snoozed !== null && Button(h, { emphasis: "ghost", size: "sm", style: styles.unsnooze })
						.attrs({ type: "button" })
						.on("click", TriageActionsMessage.PressedUnsnooze())
						.children(t(h, "triageActions.unsnooze")),
				)),
			}),
		)
	},
})
