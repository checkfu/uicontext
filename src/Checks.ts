import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "./agent/Agent.ts"
import { buttonStyle, ButtonLabel } from "./Button.ts"
import { formatNumber } from "./domain/Format.ts"
import { ringRoom } from "./ringRoom.ts"
import { sx } from "./Sx.ts"
import { Switch } from "./Switch.ts"
import { color, corner, density, font, space, stroke, weight } from "./tokens.stylex.ts"
import type { CheckRun } from "./domain/Checks.ts"
import { canRerun, checksSummary, checksText, ChecksLogic, ChecksMessage, type ChecksProps, pendingRequest, refusalOf, statusWords } from "./Checks.core.ts"
import { formatElapsed, Spinner } from "./ToolCallGroup.ts"
import { iconStroke } from "./IconStroke.ts"
import { countLabel, labels, localeOf } from "./Locale.ts"
import { checksLabels } from "./locale/en/checks.ts"

const { t } = labels(checksLabels)

// CI Checks: a branch's CI checks. A row of counts (in progress, passed, failed, skipped), then each
// check with its status in words, how long it took and why it failed, with Re-run on a failed one.
// Below, two switches hand the loop to the agent: Auto-fix (a failed check goes back to the agent to
// fix) and Auto-merge (the branch merges once every required check passes). Everything is a request;
// the app owns the checks and the switches. `ChecksBadge` is the same state as a chip, for a branch
// strip or a row.
//
//   Checks(h, { props: { id: "512", checks, autoFix: false, autoMerge: true, can: ["rerun", "auto"] },
//     onEmit: { RequestedRerun: ..., RequestedAutoFix: ..., RequestedAutoMerge: ... } })

export { CheckRun, type ChecksState, checksSummary, checksText, ChecksEvents, ChecksLogic, ChecksProps } from "./Checks.core.ts"

const ChecksAgent = Agent.contract({
	component: "Checks",
	message: ChecksMessage,
	id: (props: ChecksProps) => props.agentId ?? `checks:${props.id}`,
	label: (_model: Record<string, never>, props) => props.label ?? "CI checks",
	snapshot: {
		schema: Schema.Struct({
			checks: Schema.Array(Schema.Struct({ name: Schema.String, status: Schema.String, description: Schema.NullOr(Schema.String) })),
			autoFix: Schema.NullOr(Schema.Boolean),
			autoMerge: Schema.NullOr(Schema.Boolean),
		}),
		from: (_model, props) => ({
			checks: props.checks.map((c) => ({ name: c.name, status: c.status, description: c.description ?? null })),
			autoFix: props.autoFix ?? null,
			autoMerge: props.autoMerge ?? null,
		}),
	},
	actions: {
		ClickedRerun: {
			description: "Run a failed check again, by its name",
			consequential: false,
			check: (_model, props, m: { readonly check: string }) => (canRerun(props, m.check) ? undefined : `${m.check} isn't a failed check that can run again.`),
		},
		ToggledAutoFix: { description: "Turn on or off sending failed checks back to the agent", consequential: false, enabled: (_m, props) => props.can.includes("auto") && props.autoFix !== undefined },
		ToggledAutoMerge: {
			description: "Turn on or off merging once every required check passes",
			consequential: true,
			enabled: (_m, props) => props.can.includes("auto") && props.autoMerge !== undefined,
			target: (_m, props) => ({ change: props.id, autoMerge: props.autoMerge ?? false }),
		},
	},
})

const styles = stylex.create({
	root: { display: "flex", flexDirection: "column", gap: space.md, minWidth: 0 },
	counts: { display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: space.xs, margin: 0, padding: 0 },
	count: { display: "flex", flexDirection: "column", gap: space.xxs, minWidth: 0, paddingInline: space.md, paddingBlock: space.sm, borderRadius: corner.control, backgroundColor: color.raised },
	countLabel: { margin: 0, display: "flex", alignItems: "center", gap: space.xs, color: color.muted, fontSize: font.xs, whiteSpace: "nowrap" },
	countValue: { margin: 0, fontSize: font.lg, fontWeight: weight.semibold, fontVariantNumeric: "tabular-nums", color: color.fg },
	list: { display: "flex", flexDirection: "column", margin: 0, padding: 0, listStyle: "none" },
	row: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		minWidth: 0,
		minBlockSize: `calc(${density.row} + 4px)`,
		paddingBlock: space.xs,
		borderBottomWidth: stroke.hairline,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
	},
	icon: { display: "grid", placeItems: "center", flexShrink: 0, inlineSize: 16 },
	text: { display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0 },
	name: { fontSize: font.sm, fontWeight: weight.medium, color: color.fg, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	nameLink: { color: { default: color.fg, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.fg } }, textDecoration: { default: "none", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": "underline" } }, outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, borderRadius: `calc(${corner.control} - 2px)` },
	required: { marginInlineStart: space.sm, color: color.faint, fontSize: font.xs, fontWeight: weight.regular },
	description: { fontSize: font.xs, color: color.muted, overflowWrap: "anywhere" },
	descriptionFailed: { color: color.danger },
	meta: { flexShrink: 0, fontSize: font.xs, color: color.faint, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
	toggles: { display: "flex", flexDirection: "column", gap: space.sm, paddingBlockStart: space.xs },
	toggle: { display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: space.lg },
	toggleText: { display: "flex", flexDirection: "column", gap: 1, minWidth: 0 },
	toggleName: { fontSize: font.sm, fontWeight: weight.medium, color: color.fg },
	toggleHint: { fontSize: font.xs, color: color.muted },
	refusal: { margin: 0, fontSize: font.xs, color: color.danger },
	ok: { color: color.success },
	bad: { color: color.danger },
	quiet: { color: color.faint },
})

const marks = {
	passed: "m3.5 8.5 3 3 6-7",
	failed: "m4 4 8 8M12 4l-8 8",
	skipped: "M4 8h8",
} as const

const Mark = <M>(h: Html.H<M>, d: string, style: stylex.StyleXStyles) =>
	h.svg.attrs({ width: "14", height: "14", viewBox: "0 0 16 16", fill: "none", "aria-hidden": "true", ...sx(style) })
		.children(h.path.attrs({ d, stroke: "currentColor", "stroke-width": "1.75", "stroke-linecap": "round", "stroke-linejoin": "round", ...sx(iconStroke.w175) }))


/** A check's status as a mark: a check, a cross, a dash, or a turning arc. */
export const CheckMark = <M>(h: Html.H<M>, status: CheckRun["status"]) =>
	status === "pending" ? Spinner(h, statusWords.pending)
		: Mark(h, marks[status], status === "passed" ? styles.ok : status === "failed" ? styles.bad : styles.quiet)

const badgeStyles = stylex.create({
	badge: { display: "inline-flex", alignItems: "center", gap: space.xs, whiteSpace: "nowrap", fontSize: font.xs, fontWeight: weight.medium, color: color.muted, fontVariantNumeric: "tabular-nums" },
})

/** The whole run as a chip: its mark and "2 failed", "3 running" or "All 6 passed". */
export const ChecksBadge = <M>(h: Html.H<M>, checks: ReadonlyArray<CheckRun>, locale?: string) => {
	const { state } = checksSummary(checks)
	return h.span.attrs(sx(badgeStyles.badge)).children(
		state === "none" ? null : state === "pending" ? Spinner(h, "Checks running") : Mark(h, state === "passed" ? marks.passed : marks.failed, state === "passed" ? styles.ok : styles.bad),
		checksText(checks, locale, h),
	)
}

export const Checks = /* @__PURE__ */ Html.component(ChecksLogic).make({
	subscriptions: ($) => [ChecksAgent($)],
	view: (h) => {
		const props = h.props
		const locale = localeOf(h, props.locale)
		const { counts } = checksSummary(props.checks)
		const pending = pendingRequest(props)
		const refusal = refusalOf(props)
		const tiles = [
			["In progress", counts.pending, "pending"],
			["Passed", counts.passed, "passed"],
			["Failed", counts.failed, "failed"],
			["Skipped", counts.skipped, "skipped"],
		] as const
		return h.section.attrs({ "aria-label": props.label ?? t(h, "checks.ciChecks"), ...sx(styles.root) }).children(
			h.dl.attrs(sx(styles.counts)).children(tiles.map(([label, n, status]) =>
				h.div.key(label).attrs(sx(styles.count)).children(
					h.dt.attrs(sx(styles.countLabel)).children(CheckMark(h, status === "pending" && n === 0 ? "skipped" : status), label),
					h.dd.attrs(sx(styles.countValue)).children(formatNumber(n, locale)),
				))),
			props.checks.length > 0 && h.ul.attrs({ "aria-label": t(h, "checks.checks"), ...sx(styles.list) }).children(props.checks.map((check) =>
				h.li.key(check.name).attrs(sx(styles.row)).children(
					h.span.attrs(sx(styles.icon)).children(CheckMark(h, check.status)),
					h.div.attrs(sx(styles.text)).children(
						h.span.attrs(sx(ringRoom, styles.name)).children(
							check.href === undefined ? check.name : h.a.attrs({ href: check.href, ...sx(styles.nameLink) }).children(check.name),
							check.required && h.span.attrs(sx(styles.required)).children(t(h, "checks.required")),
						),
						h.span.attrs(sx(styles.description, check.status === "failed" && styles.descriptionFailed)).children(
							`${statusWords[check.status]}${check.description === undefined ? "" : ` · ${check.description}`}`,
						),
					),
					check.duration !== undefined && check.status !== "pending" && h.span.attrs(sx(styles.meta)).children(formatElapsed(check.duration)),
					check.status === "failed" && props.can.includes("rerun") && h.button
						.attrs({ type: "button", "aria-label": t(h, "checks.reRunName", { name: check.name }), ...sx(...buttonStyle({ size: "sm", emphasis: "outline" })) })
						.disabled(pending !== null)
						.on("click", ChecksMessage.ClickedRerun({ check: check.name }))
						.children(ButtonLabel(h, pending === `rerun:${check.name}`, t(h, "checks.reRun"), t(h, "checks.starting"))),
				))),
			refusal !== null && h.p.attrs({ role: "alert", ...sx(styles.refusal) }).children(refusal),
			(props.autoFix !== undefined || props.autoMerge !== undefined) && h.div.attrs(sx(styles.toggles)).children(
				props.autoFix !== undefined && h.div.attrs(sx(styles.toggle)).children(
					h.div.attrs(sx(styles.toggleText)).children(
						h.span.attrs(sx(styles.toggleName)).children(t(h, "checks.autoFix")),
						h.span.attrs(sx(styles.toggleHint)).children(t(h, "checks.aFailedCheckGoes")),
					),
					Switch(h, { key: "auto-fix", checked: props.autoFix, disabled: !props.can.includes("auto"), size: "sm", ariaLabel: "Auto-fix", onToggle: (on) => ChecksMessage.ToggledAutoFix({ on }) }),
				),
				props.autoMerge !== undefined && h.div.attrs(sx(styles.toggle)).children(
					h.div.attrs(sx(styles.toggleText)).children(
						h.span.attrs(sx(styles.toggleName)).children(t(h, "checks.autoMerge")),
						h.span.attrs(sx(styles.toggleHint)).children(
							counts.failed > 0 ? t(h, "checks.waitsOnFormatcount", { formatCount: countLabel(h, counts.failed, "failedCheck") }) : t(h, "checks.mergesOnceEveryRequired"),
						),
					),
					Switch(h, { key: "auto-merge", checked: props.autoMerge, disabled: !props.can.includes("auto"), size: "sm", ariaLabel: "Auto-merge", onToggle: (on) => ChecksMessage.ToggledAutoMerge({ on }) }),
				),
			),
		)
	},
})
