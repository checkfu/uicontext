import * as Native from "@effect/ui-native/Native"
import {
	showsFork,
	showsRestore,
	checkpointName,
	CheckpointsLogic,
	CheckpointsMessage,
	confirmText,
	newestFirst,
	pendingRequest,
	refusalFor,
	summaryOf,
} from "../Checkpoints.core.ts"
import { formatTime } from "../domain/Time.ts"
import { countLabel, labels, localeRead } from "../locale/labels.ts"
import { checkpointsLabels } from "../locale/en/checkpoints.ts"
import { Button } from "./Button.ts"
import { themed, themeOf } from "./Theme.ts"

const { t } = labels(checkpointsLabels)

// Checkpoints on a phone: the same rules as the browser's (../Checkpoints.core.ts). Newest first on
// a rail, each with what was asked, how many files differ and when. Restore asks in place, with
// buttons a thumb can reach; Fork goes at once.

const styles = themed((t) => ({
	root: { gap: t.space.md },
	summary: { ...t.type.meta, color: t.color.muted },
	warn: { color: t.color.warning },
	item: { flexDirection: "row", gap: t.space.lg },
	rail: { width: 12, alignItems: "center" },
	line: { position: "absolute", top: 0, bottom: 0, width: t.stroke.hairline, backgroundColor: t.color.line },
	lineFirst: { top: 14 },
	lineLast: { position: "absolute", top: 0, height: 14, width: t.stroke.hairline, backgroundColor: t.color.line },
	dot: { marginTop: t.space.md, width: 10, height: 10, borderRadius: t.corner.pill, borderWidth: 1.5, borderColor: t.color.lineStrong, backgroundColor: t.color.panel },
	dotCurrent: { borderColor: t.color.accent, backgroundColor: t.color.accent },
	body: { flex: 1, minWidth: 0, gap: t.space.xxs, paddingTop: t.space.xs, paddingBottom: t.space.lg },
	head: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	name: { ...t.type.control, fontWeight: t.weight.semibold, color: t.color.fg },
	current: { ...t.type.meta, color: t.color.accent },
	when: { ...t.type.meta, marginStart: "auto", color: t.color.faint, fontVariant: ["tabular-nums"] },
	prompt: { ...t.type.body, color: t.color.muted },
	files: { ...t.type.meta, color: t.color.faint },
	actions: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm, paddingTop: t.space.xs },
	ghostFirst: { marginStart: -t.space.md },
	confirm: { gap: t.space.md, marginTop: t.space.xs, padding: t.space.lg, borderRadius: t.corner.control, backgroundColor: t.color.raised },
	confirmText: { ...t.type.body, color: t.color.fg },
	buttons: { flexDirection: "row", gap: t.space.sm },
	grow: { flex: 1 },
	refusal: { ...t.type.meta, color: t.color.danger },
} as const))

export const Checkpoints = Native.component(CheckpointsLogic).make({
	view: (h, model) => {
		const props = h.props
		const s = styles(themeOf(h))
		const read = localeRead(h)
		const locale = props.locale ?? read?.locale
		const timeZone = props.timeZone ?? read?.timeZone
		const rows = newestFirst(props.checkpoints)
		const summary = summaryOf(h, props)
		const pending = pendingRequest(props)
		const warn = props.dirty === true && props.blocked === undefined && rows.length > 0
		return h.view.style(s.root).prop("accessibilityLabel", props.label ?? t(h, "checkpoints.checkpoints")).children(
			summary !== null && h.text.style({ ...s.summary, ...(warn ? s.warn : {}) }).prop("accessibilityLiveRegion", "polite").children(summary),
			...rows.map((c, i) => {
				const name = checkpointName(h, c)
				const isCurrent = c.id === props.current && props.dirty !== true
				const confirming = model.confirming === c.id
				const refusal = refusalFor(props, c.id)
				const restoring = pending === `restore:${c.id}`
				const forking = pending === `fork:${c.id}`
				const restorable = showsRestore(props, c.id)
				const forkable = showsFork(props)
				const held = pending !== null
				const start = c.turn === 0
				const when = c.at === undefined ? null : formatTime(c.at, { ...(locale === undefined ? {} : { locale }), ...(timeZone === undefined ? {} : { timeZone }) }, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })
				return h.view.key(c.id).style(s.item).prop("testID", `checkpoint-${c.id}`).children(
					h.view.style(s.rail).prop("importantForAccessibility", "no-hide-descendants").children(
						rows.length > 1 && h.view.style(i === rows.length - 1 ? s.lineLast : { ...s.line, ...(i === 0 ? s.lineFirst : {}) }),
						h.view.style({ ...s.dot, ...(isCurrent ? s.dotCurrent : {}) }),
					),
					h.view.style(s.body).children(
						h.view.style(s.head).prop("accessible", true).prop("accessibilityLabel", [name, isCurrent ? t(h, "checkpoints.current") : null, when].filter((x) => x !== null).join(", ")).children(
							h.text.style(s.name).prop("role", "heading").children(name),
							isCurrent && h.text.style(s.current).children(t(h, "checkpoints.current")),
							when !== null && h.text.style(s.when).children(when),
						),
						c.prompt !== undefined && c.prompt !== "" && h.text.style(s.prompt).prop("numberOfLines", 2).children(c.prompt),
						h.text.style(s.files).children(c.files === 0 ? t(h, "checkpoints.noChanges") : countLabel(h, c.files, "file", locale)),
						confirming
							? h.view.style(s.confirm).children(
								h.text.style(s.confirmText).children(confirmText(h, c)),
								h.view.style(s.buttons).children(
									h.view.style(s.grow).children(Button(h, { label: t(h, "checkpoints.cancel"), emphasis: "outline", onPress: CheckpointsMessage.ClickedCancelRestore() })),
									h.view.style(s.grow).children(Button(h, { label: t(h, "checkpoints.restore"), tone: "primary", onPress: CheckpointsMessage.ClickedConfirmRestore() })),
								),
							)
							: (restorable || forkable) && h.view.style(restorable ? s.actions : { ...s.actions, ...s.ghostFirst }).children(
								restorable && Button(h, {
									label: t(h, "checkpoints.restore"),
									size: "sm",
									emphasis: "outline",
									busy: restoring,
									disabled: held && !restoring,
									busyLabel: t(h, "checkpoints.restoring"),
									testID: start ? "restore-start" : `restore-${c.turn}`,
									onPress: CheckpointsMessage.ClickedRestore({ checkpoint: c.id }),
								}).prop("accessibilityLabel", start ? t(h, "checkpoints.restoreStart") : t(h, "checkpoints.restoreTurn", { n: String(c.turn) })),
								forkable && Button(h, {
									label: t(h, "checkpoints.fork"),
									size: "sm",
									emphasis: "ghost",
									busy: forking,
									disabled: held && !forking,
									busyLabel: t(h, "checkpoints.forking"),
									onPress: CheckpointsMessage.ClickedFork({ checkpoint: c.id }),
								}).prop("accessibilityLabel", start ? t(h, "checkpoints.forkStart") : t(h, "checkpoints.forkTurn", { n: String(c.turn) })),
							),
						refusal !== null && h.text.style(s.refusal).prop("role", "alert").children(refusal),
					),
				)
			}),
		)
	},
})
