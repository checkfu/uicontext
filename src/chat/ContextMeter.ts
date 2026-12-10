import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Button } from "../Button.ts"
import { CONTEXT_WARNING, contextShare, ContextUsage, formatTokens, usedTokens } from "../domain/Chat.ts"
import { Popover } from "../Popover.ts"
import { sx } from "../Sx.ts"
import { color, corner, density, font, leading, motion, space, stroke, weight } from "../tokens.stylex.ts"
import { iconStroke } from "../IconStroke.ts"
import { anchorName } from "../Anchor.ts"
import { labels, localeSource } from "../Locale.ts"
import { contextMeterLabels } from "../locale/en/contextMeter.ts"

const { t } = labels(contextMeterLabels)

// Context Meter: how much of the model's context window a conversation has used. A small ring in the
// composer fills as the chat grows; pressing it opens where the tokens go (instructions, files, the
// conversation) out of the limit. Near the limit the ring turns amber and the panel offers to start
// a new chat that carries a summary over (`RequestedSummary`), before the model starts dropping the
// oldest messages. The app counts the tokens and passes `usage`.
//
//   ContextMeter(h, { props: { usage: { limit: 200_000, system: 2_100, files: 18_400, conversation: 54_000 } },
//     onEmit: { RequestedSummary: () => Msg.ClickedSummarize() } })

export const ContextMeterEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** start a new chat that begins with a summary of this one */
	RequestedSummary: {},
})

const ContextMeterMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ToggledPanel: { open: Schema.Boolean },
	ClickedSummary: {},
})

const styles = stylex.create({
	trigger: {
		display: "inline-flex",
		alignItems: "center",
		gap: space.xs,
		height: density.control,
		minWidth: density.control,
		justifyContent: "center",
		paddingInline: space.sm,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.muted,
		fontFamily: "inherit",
		fontSize: font.xs,
		fontWeight: weight.medium,
		fontVariantNumeric: "tabular-nums",
		cursor: "pointer",
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "background-color, transform, color",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
	},
	warn: { color: color.caution },
	full: { color: color.danger },
	ring: { flexShrink: 0, transform: "rotate(-90deg)" },
	track: { stroke: color.line },
	arc: { stroke: "currentColor", transitionProperty: "stroke-dasharray", transitionDuration: motion.slow, transitionTimingFunction: motion.easeOut },
	panel: { width: "min(18rem, calc(100vw - 16px))", display: "flex", flexDirection: "column", gap: space.lg, padding: space.lg },
	head: { display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: space.md },
	title: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold },
	total: { color: color.muted, fontSize: font.xs, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
	bar: { display: "block", width: "100%", height: 8, borderRadius: corner.pill, overflow: "hidden" },
	system: { fill: color.muted },
	files: { fill: color.info },
	conversation: { fill: color.agent },
	free: { fill: color.selected },
	rows: { display: "grid", gap: space.xs, margin: 0, padding: 0, listStyle: "none" },
	row: { display: "grid", gridTemplateColumns: "10px minmax(0, 1fr) auto", alignItems: "center", gap: space.sm, fontSize: font.sm },
	swatch: { width: 8, height: 8, borderRadius: `calc(${corner.tag} - 4px)` },
	systemSwatch: { backgroundColor: color.muted },
	filesSwatch: { backgroundColor: color.info },
	conversationSwatch: { backgroundColor: color.agent },
	freeSwatch: { backgroundColor: color.selected, boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.lineStrong}` },
	rowLabel: { color: color.muted },
	rowValue: { fontVariantNumeric: "tabular-nums", color: color.fg },
	note: { margin: 0, color: color.muted, fontSize: font.xs, lineHeight: leading.body },
	warning: { display: "grid", gap: space.md, paddingTop: space.md, borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line },
	warningText: { margin: 0, fontSize: font.sm, lineHeight: leading.body, color: color.fg },
})

const RING = 14
const RADIUS = 5.5
const CIRCUMFERENCE = 2 * Math.PI * RADIUS

/** "38%": whole percents, but never 0% for a chat that has started, nor 100% before it's full. */
export const percentText = (share: number) => {
	const percent = share * 100
	if (percent > 0 && percent < 1) return "1%"
	if (percent < 100 && percent > 99) return "99%"
	return `${Math.round(percent)}%`
}

export const ContextMeter = /* @__PURE__ */ Html.component({
	name: "ContextMeter",
	props: Schema.Struct({
		usage: ContextUsage,
		/** show the percentage beside the ring; on by default, off where space is tight */
		showPercent: Schema.optional(Schema.Boolean),
	}),
	model: Schema.Struct({ open: Schema.Boolean }),
	message: ContextMeterMessage,
	events: ContextMeterEvents,
	reads: { locale: localeSource },
	restore: () => ({ open: false }),
}).make({
	init: () => ({ open: false }),
	update: {
		ToggledPanel: ($, { open }) => $.evolve({ open }),
		ClickedSummary: ($) => $.evolve({ open: false }).emit(ContextMeterEvents.RequestedSummary()),
	},
	view: (h, model) => {
		const usage = h.props.usage
		const used = usedTokens(usage)
		const share = contextShare(usage)
		const warn = share >= CONTEXT_WARNING
		const full = used >= usage.limit
		const id = h.id("context")
		const free = Math.max(0, usage.limit - used)
		const parts = [
			{ key: "system", label: t(h, "contextMeter.instructionsAndMemory"), tokens: usage.system, fill: styles.system, swatch: styles.systemSwatch },
			{ key: "files", label: t(h, "contextMeter.files"), tokens: usage.files, fill: styles.files, swatch: styles.filesSwatch },
			{ key: "conversation", label: t(h, "contextMeter.conversation"), tokens: usage.conversation, fill: styles.conversation, swatch: styles.conversationSwatch },
		] as const
		// the bar draws in thousandths of the limit, so a tiny part still shows as a sliver
		let x = 0
		const segments = parts.map((part) => {
			const width = usage.limit <= 0 ? 0 : Math.min(1000 - x, part.tokens === 0 ? 0 : Math.max(4, (part.tokens / usage.limit) * 1000))
			const segment = { ...part, x, width }
			x += width
			return segment
		})
		const percent = percentText(share)
		return h.div.children(
			h.button
				.attrs({
					type: "button",
					popovertarget: id,
					"aria-label": t(h, "contextMeter.contextPercentUsedFormattokens", { percent, formatTokens: formatTokens(used), formatTokens2: formatTokens(usage.limit) }),
					"aria-expanded": model.open ? "true" : "false",
					...sx(styles.trigger, warn && styles.warn, full && styles.full, anchorName(id)),
				})
				.children(
					h.svg.attrs({ width: String(RING), height: String(RING), viewBox: `0 0 ${RING} ${RING}`, fill: "none", "aria-hidden": "true", ...sx(styles.ring) }).children(
						h.circle.attrs({ cx: "7", cy: "7", r: String(RADIUS), "stroke-width": "2", ...sx(iconStroke.w200, styles.track) }),
						h.circle.attrs({
							cx: "7",
							cy: "7",
							r: String(RADIUS),
							"stroke-width": "2",
							"stroke-linecap": share > 0 ? "round" : "butt",
							"stroke-dasharray": `${(share * CIRCUMFERENCE).toFixed(2)} ${CIRCUMFERENCE.toFixed(2)}`,
							...sx(styles.arc),
						}),
					),
					h.props.showPercent !== false && h.span.attrs({ "aria-hidden": "true" }).children(percent),
				),
			Popover(h, {
				id,
				open: model.open,
				onOpenChange: (open) => ContextMeterMessage.ToggledPanel({ open }),
				side: "top", align: "start",
				label: t(h, "contextMeter.contextWindow"),
				children: [
					h.div.attrs(sx(styles.panel)).children(
						h.div.attrs(sx(styles.head)).children(
							h.p.attrs(sx(styles.title)).children(t(h, "contextMeter.contextWindow")),
							h.span.attrs(sx(styles.total)).children(t(h, "contextMeter.formattokensOfFormattokensPercent", { formatTokens: formatTokens(used), formatTokens2: formatTokens(usage.limit), percent })),
						),
						h.svg.attrs({ viewBox: "0 0 1000 8", preserveAspectRatio: "none", role: "img", "aria-label": t(h, "contextMeter.percentOfTheContext", { percent }), ...sx(styles.bar) }).children(
							h.rect.attrs({ x: "0", y: "0", width: "1000", height: "8", ...sx(styles.free) }),
							...segments.map((s) => h.rect.key(s.key).attrs({ x: String(s.x), y: "0", width: String(s.width), height: "8", ...sx(s.fill) })),
						),
						h.ul.attrs(sx(styles.rows)).children(
							...parts.map((part) => h.li.key(part.key).attrs(sx(styles.row)).children(
								h.span.attrs({ "aria-hidden": "true", ...sx(styles.swatch, part.swatch) }),
								h.span.attrs(sx(styles.rowLabel)).children(part.label),
								h.span.attrs(sx(styles.rowValue)).children(formatTokens(part.tokens)),
							)),
							h.li.key("free").attrs(sx(styles.row)).children(
								h.span.attrs({ "aria-hidden": "true", ...sx(styles.swatch, styles.freeSwatch) }),
								h.span.attrs(sx(styles.rowLabel)).children(t(h, "contextMeter.free")),
								h.span.attrs(sx(styles.rowValue)).children(formatTokens(free)),
							),
						),
						warn
							? h.div.attrs(sx(styles.warning)).children(
								h.p.attrs(sx(styles.warningText)).children(full ? t(h, "contextMeter.thisChatIsFull") : t(h, "contextMeter.thisChatIsNear")),
								Button(h, { size: "sm", tone: "primary" }).on("click", ContextMeterMessage.ClickedSummary()).children(t(h, "contextMeter.startANewChat")),
							)
							: h.p.attrs(sx(styles.note)).children(t(h, "contextMeter.longChatsFillThe")),
					),
				],
			}),
		)
	},
})
