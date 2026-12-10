import * as Native from "@effect/ui-native/Native"
import { only } from "../Emit.ts"
import { choicesOf, chosenLabel, NONE } from "../InlineCreate.core.ts"
import { labels, localeRead } from "../locale/labels.ts"
import { triageActionsLabels } from "../locale/en/triageActions.ts"
import { acceptValues, snoozedDay, type TriageAction, triageActions, TriageActionsLogic, TriageActionsMessage } from "../TriageActions.core.ts"
import { Button } from "./Button.ts"
import type { IconName } from "../icons/paths.ts"
import { Icon } from "./Icon.ts"
import { Menu } from "./Menu.ts"
import { Sheet } from "./Sheet.ts"
import { SnoozePicker } from "./SnoozePicker.ts"
import { Switch } from "./Switch.ts"
import { TextField } from "./TextField.ts"
import { themed, themeOf } from "./Theme.ts"

export { TriageActionsEvents, TriageActionsMessage, TriageActionsProps } from "../TriageActions.core.ts"

const { t } = labels(triageActionsLabels)

// Triage Actions on a phone: the same four decisions as icon buttons, each named for what it does.
// Accept and Decline open a sheet for a comment and Follow updates (Accept with a chip per field);
// Snooze opens a sheet with the snooze picker; a duplicate the app found opens a sheet comparing the
// two. No shortcuts: a phone has no keys to press.

const styles = themed((t) => ({
	row: { flexDirection: "row", alignItems: "center", gap: t.space.xxs },
	body: { gap: t.space.lg },
	footer: { flexDirection: "row", justifyContent: "flex-end", flexWrap: "wrap", gap: t.space.sm },
	chips: { flexDirection: "row", flexWrap: "wrap", gap: t.space.xs },
	pair: { gap: t.space.xs },
	card: { gap: t.space.xxs, padding: t.space.md, borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.raised },
	original: { borderColor: t.color.accent, borderWidth: t.stroke.control },
	eyebrow: { fontSize: t.font.xs, color: t.color.muted },
	subject: { fontSize: t.font.sm, fontWeight: t.weight.medium, color: t.color.fg },
	meta: { fontSize: t.font.xs, color: t.color.muted },
	hint: { fontSize: t.font.sm, color: t.color.muted },
} as const))

const glyphs: Readonly<Record<TriageAction, IconName>> = { accept: "check", decline: "close", duplicate: "copy", snooze: "clock" }
const names = { accept: "triageActions.accept", decline: "triageActions.decline", duplicate: "triageActions.duplicate", snooze: "triageActions.snooze" } as const

export const TriageActions = Native.component(TriageActionsLogic).make({
	view: (h, model) => {
		const props = h.props
		const theme = themeOf(h)
		const s = styles(theme)
		const locale = props.locale ?? localeRead(h)?.locale
		const snoozed = props.snoozedUntil ?? null
		const deciding = props.open === "accept" || props.open === "decline" ? props.open : null
		const subscribe = model.subscribe ?? props.subscribe ?? true
		const close = TriageActionsMessage.ChangedOpen({ open: false })
		const values = acceptValues(props, model)
		const original = props.duplicateOf ?? null
		const card = (key: string, subject: string, meta: string | undefined, eyebrow: string | null) =>
			h.view.key(key).style({ ...s.card, ...(eyebrow === null ? {} : s.original) }).children(
				eyebrow !== null && h.text.style(s.eyebrow).children(eyebrow),
				h.text.style(s.subject).children(subject),
				meta !== undefined && h.text.style(s.meta).children(meta),
			)
		return h.view.children(
			h.view.style(s.row).prop("accessibilityLabel", t(h, "triageActions.label")).children(
				...triageActions(props).map((action) => {
					const day = action === "snooze" && snoozed !== null ? snoozedDay(snoozed, locale) : null
					return Button(h, {
						...(day === null ? { label: t(h, names[action]), iconOnly: true } : { label: day, accessibilityLabel: t(h, "triageActions.snoozedUntil", { when: day }) }),
						emphasis: "ghost",
						size: "sm",
						disabled: props.busy === true,
						icon: Icon(h, glyphs[action], { size: 18, color: theme.color.muted }),
						onPress: TriageActionsMessage.PressedAction({ action }),
						testID: `triage-${action}`,
					})
				}),
			),
			Sheet(h, {
				key: "decide",
				open: deciding !== null,
				title: t(h, deciding === "decline" ? "triageActions.declineTitle" : "triageActions.acceptTitle", { subject: props.subject }),
				onOpenChange: (open) => TriageActionsMessage.ChangedOpen({ open }),
				children: h.view.style(s.body).children(
					TextField(h, {
						key: "note",
						label: t(h, deciding === "decline" ? "triageActions.declineNote" : "triageActions.acceptNote"),
						hideLabel: true,
						multiline: true,
						value: model.note,
						placeholder: t(h, deciding === "decline" ? "triageActions.declineNote" : "triageActions.acceptNote"),
						onChange: (text) => TriageActionsMessage.EditedNote({ text }),
					}),
					deciding === "accept" && (props.fields ?? []).length > 0 && h.view.key("chips").style(s.chips).prop("accessibilityLabel", t(h, "triageActions.fields")).children(
						...(props.fields ?? []).map((field) => {
							const value = values[field.key] ?? null
							return Menu(h, {
								key: `chip:${field.key}`,
								props: {
									label: t(h, "triageActions.chip", { field: field.label, value: chosenLabel(field, value) }),
									size: "sm",
									title: field.label,
									entries: [{ _tag: "Radio", group: field.key, value: value ?? NONE, options: choicesOf(field) }],
								},
								onEmit: only({ RequestedPickRadio: ({ group, value: picked }) => TriageActionsMessage.PickedValue({ key: group, value: picked }) }),
							})
						}),
					),
					Switch(h, { key: "subscribe", checked: subscribe, label: t(h, "triageActions.subscribe"), onToggle: (on) => TriageActionsMessage.ToggledSubscribe({ on }) }),
				),
				footer: h.view.style(s.footer).children(
					Button(h, { label: t(h, "triageActions.cancel"), emphasis: "outline", onPress: close }),
					Button(h, { label: t(h, deciding === "decline" ? "triageActions.decline" : "triageActions.accept"), tone: "primary", busy: props.busy === true, onPress: TriageActionsMessage.PressedConfirm(), testID: "triage-confirm" }),
				),
			}),
			original !== null && Sheet(h, {
				key: "duplicate",
				open: props.open === "duplicate",
				title: t(h, "triageActions.duplicateTitle", { subject: props.subject }),
				onOpenChange: (open) => TriageActionsMessage.ChangedOpen({ open }),
				children: h.view.style(s.body).children(
					h.view.key("pair").style(s.pair).children(
						card("this", props.subject, props.meta, null),
						card("original", original.subject, original.meta, t(h, "triageActions.duplicateOf")),
					),
					h.text.key("hint").style(s.hint).children(t(h, "triageActions.duplicateHint")),
				),
				footer: h.view.style(s.footer).children(
					Button(h, { label: t(h, "triageActions.pickAnother"), emphasis: "ghost", onPress: TriageActionsMessage.PressedAction({ action: "duplicate" }), testID: "triage-pick-another" }),
					Button(h, { label: t(h, "triageActions.duplicate"), tone: "primary", busy: props.busy === true, onPress: TriageActionsMessage.PressedConfirm(), testID: "triage-confirm-duplicate" }),
				),
			}),
			props.now !== undefined && Sheet(h, {
				key: "snooze",
				open: props.open === "snooze",
				title: t(h, "triageActions.snoozeTitle", { subject: props.subject }),
				onOpenChange: (open) => TriageActionsMessage.ChangedOpen({ open }),
				children: h.view.style(s.body).children(
					SnoozePicker(h, {
						now: props.now,
						text: model.snoozeText,
						...(locale === undefined ? {} : { locale }),
						...(props.presets === undefined ? {} : { presets: props.presets }),
						onText: (text) => TriageActionsMessage.TypedSnooze({ text }),
						onChange: (until) => TriageActionsMessage.PickedSnooze({ until }),
					}),
					snoozed !== null && Button(h, { label: t(h, "triageActions.unsnooze"), emphasis: "ghost", onPress: TriageActionsMessage.PressedUnsnooze(), testID: "triage-unsnooze" }),
				),
			}),
		)
	},
})
