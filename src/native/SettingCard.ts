import type * as Native from "@effect/ui-native/Native"
import { only } from "../Emit.ts"
import { labels } from "../locale/labels.ts"
import { settingCardLabels } from "../locale/en/settingCard.ts"
import { choiceEntries, choiceLabel, choicePicked, type SettingControl, type SettingSave } from "../SettingCard.core.ts"
import { Button } from "./Button.ts"
import { Menu } from "./Menu.ts"
import { Switch } from "./Switch.ts"
import { themed, themeOf } from "./Theme.ts"

export { choiceLabel, type SettingControl, type SettingOption, type SettingSave } from "../SettingCard.core.ts"

const { t } = labels(settingCardLabels)

// Setting Card on a phone: a live setting inside an agent's answer, as in the browser's
// SettingCard.ts. A title, a line on what it does, the switch or choice (a sheet), how saving went,
// and Open settings. The value is the caller's.
//
//   SettingCard(h, { key: "auto-merge", title: "Auto-merge", control: { _tag: "Switch", on },
//     onChange: (value) => Msg.ChangedSetting({ id: "auto-merge", value }) })

export interface SettingCardOptions<M> {
	readonly key: string
	readonly title: string
	readonly description?: string | undefined
	readonly control: SettingControl
	readonly onChange: (value: boolean | string) => M
	readonly save?: SettingSave | undefined
	readonly locked?: string | undefined
	readonly openSettings?: M | undefined
}

const styles = themed((t) => ({
	card: { gap: t.space.sm, padding: t.space.md, borderWidth: t.stroke.hairline, borderColor: t.color.line, borderRadius: t.corner.card, borderCurve: "continuous", backgroundColor: t.color.raised },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md },
	words: { flex: 1, minWidth: 0, gap: t.space.xxs },
	title: { ...t.type.body, fontWeight: t.weight.semibold, color: t.color.fg },
	description: { ...t.type.meta, color: t.color.muted },
	locked: { ...t.type.meta, color: t.color.faint },
	foot: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: t.space.sm },
	status: { ...t.type.meta, color: t.color.muted, flexShrink: 1 },
	saved: { ...t.type.meta, color: t.color.success, flexShrink: 1 },
	failed: { ...t.type.meta, color: t.color.danger, flexShrink: 1 },
} as const))

export const SettingCard = <M>(h: Native.H<M>, o: SettingCardOptions<M>) => {
	const s = styles(themeOf(h))
	const save = o.save ?? { _tag: "Idle" }
	const busy = save._tag === "Saving"
	const locked = o.locked !== undefined
	const control = o.control
	const status = save._tag === "Saving" ? t(h, "settingCard.saving") : save._tag === "Saved" ? t(h, "settingCard.saved") : save._tag === "Failed" ? save.reason : null
	return h.view.key(o.key).style(s.card).prop("accessibilityLabel", o.title).children(
		h.view.style(s.row).children(
			h.view.style(s.words).children(
				h.text.style(s.title).children(o.title),
				o.description !== undefined && h.text.style(s.description).children(o.description),
				locked && h.text.style(s.locked).children(o.locked),
			),
			control._tag === "Switch"
				? Switch(h, { key: `setting:${o.key}`, checked: control.on, ariaLabel: o.title, readOnly: locked, disabled: busy, onToggle: (on) => o.onChange(on) })
				: Menu(h, {
					key: `setting:${o.key}`,
					props: { label: choiceLabel(control), title: o.title, emphasis: "outline", size: "sm", disabled: busy || locked, entries: choiceEntries(o.title, control) },
					onEmit: only({ RequestedPickRadio: ({ value }) => {
						const next = choicePicked(control, value)
						return next === null ? undefined : o.onChange(next)
					} }),
				}),
		),
		(status !== null || o.openSettings !== undefined) && h.view.style(s.foot).children(
			h.text.style(save._tag === "Saved" ? s.saved : save._tag === "Failed" ? s.failed : s.status)
				.prop("accessibilityLiveRegion", save._tag === "Failed" ? "assertive" : "polite")
				.children(status ?? ""),
			o.openSettings !== undefined && Button(h, { label: t(h, "settingCard.openSettings"), size: "sm", emphasis: "ghost", onPress: o.openSettings }),
		),
	)
}
