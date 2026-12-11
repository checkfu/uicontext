import * as Native from "@effect/ui-native/Native"
import { refusalOf } from "../domain/Outcome.ts"
import { labels } from "../locale/labels.ts"
import { usageLabels } from "../locale/en/usage.ts"
import { amount, canClear, canEdit, isPending, statusText, tidy, usageLevel, UsageLimitLogic, UsageLimitMessage, type UsageNumbers, usageText } from "../Usage.core.ts"
import { Button } from "./Button.ts"
import { TextField } from "./TextField.ts"
import { type Theme, themed, themeOf } from "./Theme.ts"

export { UsageLimitEvents, UsageLimitProps, type UsageNumbers } from "../Usage.core.ts"

const { t } = labels(usageLabels)

// Usage on a phone (logic in ../Usage.core.ts): spend, credits or tasks against a limit. `UsageMeter`
// is the figures and a bar, near and at the limit marked in words as well as color, and what happens at
// the limit. `UsageLimit` adds the editor: a number field with the decimal pad, Save and Cancel, and
// Remove limit, or "request more" for people who can only ask.
//
//   UsageMeter(h, { label: "Monthly spend", used: 12.4, limit: 20, unit: "USD", currency: "USD", period: "this month" })

export interface UsageMeterOptions extends UsageNumbers {
	readonly key?: string | undefined
	/** what is counted: "Tasks", "Monthly spend" */
	readonly label: string
	/** whose usage, when there are several: "#design", "Workspace" */
	readonly scope?: string | undefined
	/** when it resets, formatted by the app: "Resets Dec 1" */
	readonly resets?: string | undefined
	/** what happens at the limit: "New runs pause until the 1st. Running work finishes." */
	readonly atLimit?: string | undefined
	readonly testID?: string | undefined
}

const styles = themed((t) => ({
	root: { gap: t.space.sm, minWidth: 0, alignSelf: "stretch" },
	head: { flexDirection: "row", alignItems: "baseline", gap: t.space.md, minWidth: 0 },
	label: { ...t.type.control, flex: 1, color: t.color.fg },
	scope: { fontWeight: t.weight.regular, color: t.color.muted },
	figures: { ...t.type.meta, flexShrink: 0, color: t.color.muted, fontVariant: ["tabular-nums"] },
	track: { flexDirection: "row", height: 6, overflow: "hidden", borderRadius: t.corner.pill, backgroundColor: t.color.selected },
	fill: { height: "100%", borderRadius: t.corner.pill },
	foot: { flexDirection: "row", flexWrap: "wrap", columnGap: t.space.md, rowGap: t.space.xxs },
	meta: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	status: { ...t.type.meta, fontWeight: t.weight.medium },
	consequence: { ...t.type.meta, color: t.color.muted },
	consequenceAt: { color: t.color.fg },
	limit: { gap: t.space.md },
	row: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: t.space.sm },
	warn: { ...t.type.meta, color: t.color.caution },
	error: { ...t.type.meta, color: t.color.danger },
	note: { ...t.type.meta, color: t.color.faint },
} as const))

const levelColor = (theme: Theme, level: ReturnType<typeof usageLevel>) =>
	level === "near" ? theme.color.caution : level === "at" || level === "over" ? theme.color.danger : theme.color.accent

/** Usage against a limit: the figures, a bar, and what happens at the limit. */
export const UsageMeter = <M>(h: Native.H<M>, options: UsageMeterOptions) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const level = usageLevel(options)
	const limit = options.limit
	const status = statusText[level]
	const atOrOver = level === "at" || level === "over"
	const words = usageText(options)
	const root = h.view.style(s.root).prop("testID", options.testID).children(
		h.view.style(s.head).children(
			h.text.style(s.label).children(options.label, options.scope === undefined ? null : h.text.style(s.scope).children(` · ${options.scope}`)),
			h.text.style(s.figures).children(words),
		),
		limit !== null && h.view
			.style(s.track)
			.prop("role", "meter")
			.prop("accessible", true)
			.prop("accessibilityLabel", options.scope === undefined ? options.label : `${options.label}, ${options.scope}`)
			.prop("accessibilityValue", { min: 0, max: Math.max(limit, 0), now: Math.min(Math.max(options.used, 0), Math.max(limit, 0)), text: status === null ? words : `${words}, ${status.toLowerCase()}` })
			.children(h.view.style({ ...s.fill, width: `${limit <= 0 ? 100 : Math.min(100, (Math.max(options.used, 0) / limit) * 100)}%`, backgroundColor: levelColor(theme, level) })),
		(status !== null || (options.held ?? 0) > 0 || options.resets !== undefined) && h.view.style(s.foot).children(
			status !== null && h.text.style({ ...s.status, color: levelColor(theme, level) }).children(level === "over" && limit !== null ? t(h, "usage.statusByNumber", { status, number: amount(options, options.used - limit) }) : status),
			(options.held ?? 0) > 0 && h.text.style(s.meta).children(tidy(t(h, "usage.numberUnitOnHold", { number: amount(options, options.held ?? 0), unit: options.currency === undefined ? options.unit : "" }))),
			options.resets !== undefined && h.text.style(s.meta).children(options.resets),
		),
		options.atLimit !== undefined && limit !== null && h.text.style({ ...s.consequence, ...(atOrOver ? s.consequenceAt : {}) }).children(options.atLimit),
	)
	return options.key === undefined ? root : root.key(options.key)
}

/** Usage against a limit, with the editor for people who can change it and "request more" for those who can't. */
export const UsageLimit = Native.component(UsageLimitLogic).make({
	view: (h, model) => {
		const s = styles(themeOf(h))
		const props = h.props
		const pending = isPending(props)
		const refusal = refusalOf(props.outcome)
		const draft = model.draft.trim() === "" ? Number.NaN : Number(model.draft.replaceAll(/[\s,$]/gu, ""))
		const id = (props.agentId ?? props.label).replaceAll(/\s+/gu, "-").toLowerCase()
		return h.view.style(s.limit).prop("testID", `usage-${id}`).children(
			UsageMeter(h, props),
			canEdit(props) && model.editing
				? h.view.style(s.limit).children(
					TextField(h, {
						key: "limit",
						label: t(h, "usage.newLimitUnit", { unit: props.unit }),
						value: model.draft,
						keyboard: "decimal-pad",
						returnKey: "done",
						autoFocus: true,
						onChange: (value) => UsageLimitMessage.UpdatedDraft({ value }),
						onSubmit: UsageLimitMessage.SubmittedLimit({ limit: draft }),
						...(model.error === null ? {} : { error: model.error }),
						testID: `usage-${id}-field`,
					}),
					model.error === null && Number.isFinite(draft) && draft < props.used && h.text.style(s.warn).prop("role", "status")
						.children(tidy(t(h, "usage.numberUnitAreAlready", { number: amount(props, props.used), unit: props.currency === undefined ? props.unit : "" }))),
					h.view.style(s.row).children(
						Button(h, { label: t(h, "usage.save"), tone: "primary", size: "sm", busy: pending, onPress: UsageLimitMessage.SubmittedLimit({ limit: draft }), testID: `usage-${id}-save` }),
						Button(h, { label: t(h, "usage.cancel"), emphasis: "ghost", size: "sm", onPress: UsageLimitMessage.ClickedCancel() }),
					),
				)
				: h.view.style(s.row).children(
					canEdit(props) && Button(h, { label: props.limit === null ? t(h, "usage.setALimit") : t(h, "usage.changeLimit"), size: "sm", disabled: pending, onPress: UsageLimitMessage.ClickedEdit(), testID: `usage-${id}-edit` }),
					canClear(props) && props.limit !== null && Button(h, { label: t(h, "usage.removeLimit"), size: "sm", emphasis: "ghost", disabled: pending, onPress: UsageLimitMessage.ClickedClearLimit() }),
					props.request !== undefined && Button(h, { label: props.request.sent === true ? t(h, "usage.requestSent") : props.request.label, size: "sm", tone: "primary", emphasis: "soft", disabled: props.request.sent === true, onPress: UsageLimitMessage.ClickedRequestMore() }),
					pending && h.text.style(s.note).prop("role", "status").children(t(h, "usage.saving")),
				),
			refusal !== null && h.text.style(s.error).prop("role", "alert").children(refusal),
			props.note !== undefined && h.text.style(s.note).children(props.note),
		)
	},
})
