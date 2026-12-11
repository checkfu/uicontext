import type { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Button } from "./Button.ts"
import { only } from "./Emit.ts"
import { labels } from "./Locale.ts"
import { settingCardLabels } from "./locale/en/settingCard.ts"
import { Menu } from "./Menu.ts"
import { Switch } from "./Switch.ts"
import { liveRegion, sx } from "./Sx.ts"
import { color, corner, font, space, stroke, weight } from "./tokens.stylex.ts"
import { choiceEntries, choiceLabel, choicePicked, type SettingControl, type SettingSave } from "./SettingCard.core.ts"

export { choiceLabel, type SettingControl, type SettingOption, type SettingSave } from "./SettingCard.core.ts"

const { t } = labels(settingCardLabels)

// Setting Card: a live setting inside an agent's answer. Asked "turn on auto-merge for the web
// repo", the agent shows the switch itself rather than steps to find it: a title, a line on what it
// does, the switch or choice, and Open settings for the rest. The value is the caller's: `onChange`
// asks for a new one, the app saves it and passes back `save` (Saving…, Saved, or why it failed).
// With `locked`, the control shows its value but can't change, and the card says why.
//
//   SettingCard(h, { key: "auto-merge", title: "Auto-merge", description: "Merge once checks pass",
//     control: { _tag: "Switch", on: s.autoMerge }, save: s.save,
//     onChange: (value) => Msg.ChangedSetting({ id: "auto-merge", value }), openSettings: Msg.OpenedSettings() })

export interface SettingCardOptions<M> {
	/** names the card among others in the same answer */
	readonly key: string
	readonly title: string
	/** one line on what it does */
	readonly description?: string | undefined
	readonly control: SettingControl
	/** asks for a new value: a boolean for a switch, an option's value for a choice */
	readonly onChange: (value: boolean | string) => M
	/** how saving the last change went */
	readonly save?: SettingSave | undefined
	/** why it can't be changed here, such as "Only admins change this"; the control shows its value */
	readonly locked?: string | undefined
	/** pressing Open settings; left out, there is none */
	readonly openSettings?: M | undefined
}

const styles = stylex.create({
	card: {
		display: "grid", gap: space.sm, padding: space.md, minWidth: 0, maxWidth: "36rem",
		borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.raised,
	},
	row: { display: "flex", alignItems: "center", gap: space.md, minWidth: 0 },
	words: { display: "grid", gap: space.xxs, flexGrow: 1, minWidth: 0 },
	title: { margin: 0, fontSize: font.sm, fontWeight: weight.medium, color: color.fg, overflowWrap: "anywhere" },
	description: { margin: 0, fontSize: font.xs, color: color.muted, overflowWrap: "anywhere" },
	locked: { margin: 0, fontSize: font.xs, color: color.faint },
	control: { flexShrink: 0 },
	foot: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.sm, minHeight: "1.5rem" },
	status: { fontSize: font.xs, color: color.muted },
	saved: { color: color.success },
	failed: { color: color.danger },
	// at the end even while the status is empty and takes no room
	open: { marginInlineStart: "auto" },
})

export const SettingCard = <M>(h: Html.H<M>, o: SettingCardOptions<M>) => {
	const save = o.save ?? { _tag: "Idle" }
	const busy = save._tag === "Saving"
	const locked = o.locked !== undefined
	const control = o.control
	const status = save._tag === "Saving" ? t(h, "settingCard.saving") : save._tag === "Saved" ? t(h, "settingCard.saved") : save._tag === "Failed" ? save.reason : null
	return h.section.attrs({ "aria-label": o.title, ...sx(styles.card) }).children(
		h.div.attrs(sx(styles.row)).children(
			h.div.attrs(sx(styles.words)).children(
				h.p.attrs({ id: `setting-${o.key}`, ...sx(styles.title) }).children(o.title),
				o.description !== undefined && h.p.attrs(sx(styles.description)).children(o.description),
				locked && h.p.attrs(sx(styles.locked)).children(o.locked),
			),
			h.div.attrs(sx(styles.control)).children(control._tag === "Switch"
				? Switch(h, { key: `setting:${o.key}`, checked: control.on, ariaLabel: o.title, readOnly: locked, disabled: busy, onToggle: (on) => o.onChange(on) })
				: Menu(h, {
					key: `setting:${o.key}`,
					props: { label: choiceLabel(control), emphasis: "outline", size: "sm", disabled: busy || locked, entries: choiceEntries(o.title, control) },
					onEmit: only({ RequestedPickRadio: ({ value }) => {
						const next = choicePicked(control, value)
						return next === null ? undefined : o.onChange(next)
					} }),
				})),
		),
		(status !== null || o.openSettings !== undefined) && h.div.attrs(sx(styles.foot)).children(
			h.span.attrs({ role: save._tag === "Failed" ? "alert" : "status", ...sx(liveRegion.quiet, styles.status, save._tag === "Saved" && styles.saved, save._tag === "Failed" && styles.failed) }).children(status),
			o.openSettings !== undefined && h.span.attrs(sx(styles.open)).children(Button(h, { size: "sm", emphasis: "ghost" }).on("click", o.openSettings).children(t(h, "settingCard.openSettings"))),
		),
	)
}
