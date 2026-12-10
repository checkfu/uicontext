import * as Native from "@effect/ui-native/Native"
import { type CheckRun, checksSummary, ChecksLogic, ChecksMessage, pendingRequest, refusalOf, statusWords } from "../Checks.core.ts"
import { formatNumber } from "../domain/Format.ts"
import { formatElapsed } from "../domain/Time.ts"
import { countLabel, labels, localeRead } from "../locale/labels.ts"
import { checksLabels } from "../locale/en/checks.ts"
import { Button } from "./Button.ts"
import { Icon } from "./Icon.ts"
import { Switch } from "./Switch.ts"
import { type Theme, themed, themeOf } from "./Theme.ts"

export { ChecksEvents, ChecksProps } from "../Checks.core.ts"

const { t } = labels(checksLabels)

// CI checks on a phone: the same checks and switches as the browser's (../Checks.core.ts). Counts on
// top, then each check with its status in words, how long it took and why it failed, Re-run on a
// failed one, and the Auto-fix and Auto-merge switches below.

const styles = themed((t) => ({
	root: { gap: t.space.lg },
	counts: { flexDirection: "row", gap: t.space.xs },
	count: { flex: 1, gap: t.space.xxs, paddingHorizontal: t.space.md, paddingVertical: t.space.sm, borderRadius: t.corner.control, backgroundColor: t.color.raised },
	countLabel: { ...t.type.meta, color: t.color.muted },
	countValue: { ...t.type.figure, color: t.color.fg, fontVariant: ["tabular-nums"] },
	list: { borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.listRow, paddingHorizontal: t.space.lg, paddingVertical: t.space.sm },
	rowLine: { borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
	text: { flex: 1, minWidth: 0, gap: t.space.xxs },
	nameRow: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	name: { ...t.type.control, flexShrink: 1, fontWeight: t.weight.medium, color: t.color.fg },
	required: { ...t.type.meta, color: t.color.muted },
	description: { ...t.type.meta, color: t.color.muted },
	descriptionFailed: { color: t.color.danger },
	time: { ...t.type.meta, color: t.color.faint, fontVariant: ["tabular-nums"] },
	refusal: { ...t.type.meta, color: t.color.danger },
	toggles: { gap: t.space.md },
} as const))

const markOf = (theme: Theme, status: CheckRun["status"]) =>
	status === "passed" ? { name: "check" as const, color: theme.color.success }
		: status === "failed" ? { name: "close" as const, color: theme.color.danger }
		: status === "pending" ? { name: "clock" as const, color: theme.color.info }
		: { name: "minus" as const, color: theme.color.faint }

export const Checks = Native.component(ChecksLogic).make({
	view: (h) => {
		const props = h.props
		const theme = themeOf(h)
		const s = styles(theme)
		const locale = props.locale ?? localeRead(h)?.locale
		const { counts } = checksSummary(props.checks)
		const pending = pendingRequest(props)
		const refusal = refusalOf(props)
		const tiles = [
			// "In progress" overflows a quarter of a phone
			["Running", counts.pending],
			["Passed", counts.passed],
			["Failed", counts.failed],
			["Skipped", counts.skipped],
		] as const
		return h.view.style(s.root).prop("accessibilityLabel", props.label ?? t(h, "checks.ciChecks")).children(
			h.view.style(s.counts).children(...tiles.map(([label, n]) =>
				h.view.key(label).style(s.count).prop("accessible", true).prop("accessibilityLabel", `${label}: ${formatNumber(n, locale)}`).children(
					h.text.style(s.countLabel).prop("numberOfLines", 1).children(label),
					h.text.style(s.countValue).children(formatNumber(n, locale)),
				))),
			props.checks.length > 0 && h.view.style(s.list).prop("accessibilityLabel", t(h, "checks.checks")).children(...props.checks.map((check, i) => {
				const mark = markOf(theme, check.status)
				const words = `${statusWords[check.status]}${check.description === undefined ? "" : ` · ${check.description}`}`
				return h.view.key(check.name).style(i === 0 ? s.row : { ...s.row, ...s.rowLine }).children(
					Icon(h, mark.name, { size: 16, color: mark.color }),
					h.view.style(s.text).prop("accessible", true).prop("accessibilityLabel", `${check.name}${check.required ? `, ${t(h, "checks.required")}` : ""}, ${words}`).children(
						h.view.style(s.nameRow).children(
							h.text.style(s.name).prop("numberOfLines", 1).children(check.name),
							check.required && h.text.style(s.required).children(t(h, "checks.required")),
						),
						h.text.style({ ...s.description, ...(check.status === "failed" ? s.descriptionFailed : {}) }).prop("numberOfLines", 3).children(words),
					),
					check.duration !== undefined && check.status !== "pending" && h.text.style(s.time).children(formatElapsed(check.duration)),
					check.status === "failed" && props.can.includes("rerun") && Button(h, {
						label: t(h, "checks.reRun"),
						size: "sm",
						emphasis: "outline",
						busy: pending === `rerun:${check.name}`,
						busyLabel: t(h, "checks.starting"),
						disabled: pending !== null && pending !== `rerun:${check.name}`,
						onPress: ChecksMessage.ClickedRerun({ check: check.name }),
					}).prop("accessibilityLabel", t(h, "checks.reRunName", { name: check.name })),
				)
			})),
			refusal !== null && h.text.style(s.refusal).prop("role", "alert").children(refusal),
			(props.autoFix !== undefined || props.autoMerge !== undefined) && h.view.style(s.toggles).children(
				props.autoFix !== undefined && Switch(h, {
					key: "auto-fix",
					checked: props.autoFix,
					disabled: !props.can.includes("auto"),
					label: t(h, "checks.autoFix"),
					description: t(h, "checks.aFailedCheckGoes"),
					onToggle: (on) => ChecksMessage.ToggledAutoFix({ on }),
				}),
				props.autoMerge !== undefined && Switch(h, {
					key: "auto-merge",
					checked: props.autoMerge,
					disabled: !props.can.includes("auto"),
					label: t(h, "checks.autoMerge"),
					description: counts.failed > 0 ? t(h, "checks.waitsOnFormatcount", { formatCount: countLabel(h, counts.failed, "failedCheck") }) : t(h, "checks.mergesOnceEveryRequired"),
					onToggle: (on) => ChecksMessage.ToggledAutoMerge({ on }),
				}),
			),
		)
	},
})
