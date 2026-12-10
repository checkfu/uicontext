import * as Native from "@effect/ui-native/Native"
import { labels } from "../locale/labels.ts"
import { suggestLabels } from "../locale/en/suggest.ts"
import { acceptable, OUTCOME, SuggestLogic, SuggestMessage, waitingOn } from "../Suggest.core.ts"
import { Button } from "./Button.ts"
import { GlyphView } from "./Glyph.ts"
import { iconPaths, PathIcon } from "./Icon.ts"
import { Sheet } from "./Sheet.ts"
import { mix, themed, themeOf } from "./Theme.ts"

const { t } = labels(suggestLabels)

// A suggestion on a phone: the same rules as the browser's (../Suggest.core.ts). As a chip, the
// proposed value with Accept and Dismiss wide enough for a thumb and Why, which opens the reason in
// a sheet with the other values the model considered. As a card, a title, the reason, what the app
// puts in `detail`, and the answers as buttons. An auto-applied value says so and offers Undo.

const CHECK = "M3.5 8.5l3 3 6-7"
const CROSS = "M4 4l8 8M12 4l-8 8"

const styles = themed((t) => ({
	// one line: a wrapping row measured its own width short on a phone and pushed Why? under the rest
	chip: {
		flexDirection: "row",
		alignItems: "center",
		gap: t.space.xs,
		alignSelf: "flex-start",
		maxWidth: "100%",
		paddingStart: t.space.md,
		borderRadius: t.corner.control,
		borderWidth: t.stroke.hairline,
		borderStyle: "dashed",
		borderColor: t.color.controlLine,
		backgroundColor: t.color.panel,
	},
	settled: { borderStyle: "solid", borderColor: t.color.line, backgroundColor: "transparent" },
	spark: { color: t.color.agent, fontSize: t.font.sm },
	label: { ...t.type.body, flexShrink: 1, color: t.color.fg },
	quiet: { ...t.type.meta, color: t.color.faint },
	busy: { ...t.type.meta, color: t.color.faint, fontStyle: "italic", paddingEnd: t.space.md },
	notice: { ...t.type.meta, color: t.color.danger },
	// a chip with a notice under it
	noted: { alignSelf: "flex-start", maxWidth: "100%", gap: t.space.xs },
	auto: { ...t.type.meta, color: t.color.agent },
	card: { gap: t.space.md, padding: t.space.lg, borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: mix(t.color.agent, t.color.panel, 0.04) },
	cardHead: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	cardTitle: { ...t.type.cardTitle, flex: 1, color: t.color.fg },
	reason: { ...t.type.body, color: t.color.muted },
	buttons: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm },
	sheet: { gap: t.space.lg },
	whyText: { ...t.type.body, color: t.color.fg },
	alternatives: { gap: t.space.sm },
} as const))

export const Suggest = Native.component(SuggestLogic).make({
	view: (h, model) => {
		const props = h.props
		const theme = themeOf(h)
		const s = styles(theme)
		const waiting = waitingOn(model, props)
		const label = `${props.field}: ${props.value.label}`
		const canAccept = acceptable(props)
		const accept = props.acceptLabel ?? t(h, "suggest.accept")
		const dismiss = props.dismissLabel ?? t(h, "suggest.dismiss")
		const busyText = waiting === "accept" ? t(h, "suggest.accepting") : waiting === "dismiss" ? t(h, "suggest.dismissing") : t(h, "suggest.undoing")
		const notice = props.notice !== undefined && h.text.style(s.notice).prop("role", "alert").children(props.notice)
		const icon = (d: string, text: string, onPress: typeof SuggestMessage.Type) =>
			Button(h, { label: text, iconOnly: true, emphasis: "ghost", size: "sm", icon: PathIcon(h, d, { size: 16, viewBox: 16, color: theme.color.muted }), onPress })
		const why = Sheet(h, {
			key: `why-${props.id}`,
			open: model.whyOpen,
			title: t(h, "suggest.whyLabel2", { label: props.value.label }),
			description: `${props.source ?? t(h, "suggest.ai")} ${t(h, "suggest.suggestsLabel", { label })}`,
			onOpenChange: (open) => SuggestMessage.ToggledWhy({ open }),
			children: h.view.style(s.sheet).children(
				props.reasonLoading === true || props.reason === undefined
					? h.text.style(s.quiet).prop("role", "status").children(props.reasonLoading === true ? t(h, "suggest.loadingTheReason") : t(h, "suggest.noReasonWasGiven"))
					: h.text.style(s.whyText).prop("selectable", true).children(props.reason),
				(props.alternatives ?? []).length > 0 && canAccept &&
					h.view.style(s.alternatives).children(
						h.text.style(s.quiet).children(t(h, "suggest.alsoConsidered")),
						...(props.alternatives ?? []).map((alt) =>
							h.view.key(alt.value).children(Button(h, { label: alt.label, emphasis: "outline", onPress: SuggestMessage.ClickedAccept({ value: alt.value }) }))),
					),
			),
		})
		const askWhy = props.reason !== undefined || props.reasonLoading === true || props.status === "pending"

		if (props.layout === "card") {
			return h.view.style(s.card).prop("testID", `suggest-${props.id}`).prop("accessibilityLabel", props.title ?? t(h, "suggest.suggestionLabel", { label })).children(
				h.view.style(s.cardHead).children(
					PathIcon(h, iconPaths.spark, { size: 14, color: theme.color.agent }),
					h.text.style(s.cardTitle).prop("role", "heading").children(props.title ?? label),
				),
				props.reason !== undefined && h.text.style(s.reason).children(props.reason),
				h.slots.detail,
				h.view.style(s.buttons).prop("accessibilityLiveRegion", "polite").children(
					props.status === "processing" && h.text.style(s.quiet).children(t(h, "suggest.findingASuggestedField", { field: props.field.toLowerCase() })),
					props.status === "pending" && waiting === null && [
						canAccept && Button(h, { label: accept, tone: "primary", emphasis: "solid", onPress: SuggestMessage.ClickedAccept({ value: props.value.value }) }),
						Button(h, { label: dismiss, onPress: SuggestMessage.ClickedDismiss() }),
						...(props.actions ?? []).map((a) => h.view.key(a.id).children(Button(h, { label: a.label, emphasis: "ghost", onPress: SuggestMessage.ClickedAction({ action: a.id }) }))),
					],
					waiting !== null && h.text.style(s.busy).children(busyText),
					props.status === "auto-applied" && [
						h.text.style(s.quiet).children(t(h, "suggest.appliedAutomatically")),
						waiting === null && Button(h, { label: t(h, "suggest.undo"), onPress: SuggestMessage.ClickedUndo() }),
					],
					OUTCOME[props.status] !== undefined && h.text.style(s.quiet).children(OUTCOME[props.status]),
					props.status === "undone" && canAccept && waiting === null &&
						Button(h, { label: props.reapply ?? t(h, "suggest.applyAgain"), onPress: SuggestMessage.ClickedAccept({ value: props.value.value }) }),
					props.notice !== undefined && h.text.style({ ...s.notice, width: "100%" }).prop("role", "alert").children(props.notice),
				),
			)
		}

		if (props.status === "processing") {
			return h.view.style(s.chip).prop("accessibilityLabel", t(h, "suggest.findingASuggestedField", { field: props.field.toLowerCase() })).children(
				h.text.style(s.spark).children("✦"),
				h.text.style(s.busy).children("…"),
			)
		}
		if (props.status === "auto-applied") {
			// a chip's notice goes under it, on its own line
			return h.view.style(s.noted).children(h.view.style({ ...s.chip, ...s.settled }).prop("accessibilityLabel", t(h, "suggest.labelAppliedAutomatically", { label })).children(
				props.value.glyph !== undefined && GlyphView(h, props.value.glyph),
				h.text.style(s.label).children(props.value.label),
				h.text.style(s.auto).children(t(h, "suggest.auto")),
				waiting === null ? Button(h, { label: t(h, "suggest.undo"), emphasis: "ghost", size: "sm", onPress: SuggestMessage.ClickedUndo() }) : h.text.style(s.busy).children(busyText),
				askWhy && Button(h, { label: t(h, "suggest.why"), emphasis: "ghost", size: "sm", onPress: SuggestMessage.ToggledWhy({ open: true }) }),
				why,
			), notice)
		}
		if (props.status === "undone") {
			return h.view.style(s.noted).children(h.view.style({ ...s.chip, ...s.settled }).prop("accessibilityLabel", t(h, "suggest.labelUndone", { label })).children(
				h.text.style(s.quiet).children(`${label} · ${OUTCOME.undone}`),
				canAccept && waiting === null && Button(h, { label: props.reapply ?? t(h, "suggest.applyAgain"), emphasis: "ghost", size: "sm", onPress: SuggestMessage.ClickedAccept({ value: props.value.value }) }),
				canAccept && waiting !== null && h.text.style(s.busy).children(t(h, "suggest.accepting")),
			), notice)
		}
		if (props.status !== "pending") {
			const outcome = OUTCOME[props.status]
			return h.text.style(s.quiet).prop("accessibilityLiveRegion", "polite").children(outcome === undefined ? "" : props.status === "none" ? outcome : `${label} · ${outcome}`)
		}
		return h.view.style(s.noted).children(h.view.style(s.chip).prop("testID", `suggest-${props.id}`).prop("accessibilityLabel", t(h, "suggest.suggestedLabel", { label })).children(
			h.text.style(s.spark).prop("importantForAccessibility", "no").children("✦"),
			props.value.glyph !== undefined && GlyphView(h, props.value.glyph),
			h.text.style(s.label).children(props.value.label),
			waiting !== null
				? h.text.style(s.busy).prop("accessibilityLiveRegion", "polite").children(busyText)
				: [
						canAccept && icon(CHECK, `${accept} ${props.value.label}`, SuggestMessage.ClickedAccept({ value: props.value.value })),
						icon(CROSS, `${dismiss} ${props.value.label}`, SuggestMessage.ClickedDismiss()),
						askWhy && Button(h, { label: t(h, "suggest.why"), emphasis: "ghost", size: "sm", onPress: SuggestMessage.ToggledWhy({ open: true }) }),
					],
			why,
		), notice)
	},
})
