import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { inlineAiLabels } from "../locale/en/inlineAi.ts"
import { labels } from "../locale/labels.ts"
import {
	allowed,
	discardable,
	fingerprint,
	generatedText,
	InlineAiLogic,
	InlineAiMessage,
	type InlineAiModel,
	type InlineAiProps,
	keepOptions,
	retryable,
	running,
} from "../InlineAi.core.ts"
import { a11yState } from "./AccessibilityState.ts"
import { Button } from "./Button.ts"
import { iconPaths, PathIcon } from "./Icon.ts"
import { Prose } from "./Prose.ts"
import { Stream } from "./Stream.ts"
import { TextField } from "./TextField.ts"
import { mix, pressFeedback, themed, themeOf } from "./Theme.ts"

const { t } = labels(inlineAiLabels)

// Inline AI on a phone: the same rules as the browser's (../InlineAi.core.ts). The block variant is
// what a sheet holds: the text being rewritten, the answer as it streams, a prompt with Send, the
// quick actions as full-width rows a thumb can hit, then Keep (each way), Discard and Try again.
// The cell variant is one line: the value, its AI mark, and Generate or Try again.

const styles = themed((t) => ({
	card: { gap: t.space.md },
	original: {
		...t.type.body,
		color: t.color.muted,
		paddingStart: t.space.sm,
		borderStartWidth: 2,
		borderStartColor: t.color.line,
	},
	answer: { gap: t.space.sm, padding: t.space.md, borderRadius: t.corner.card, backgroundColor: mix(t.color.agent, t.color.panel, 0.05) },
	notice: { ...t.type.meta, color: t.color.danger },
	refused: { color: t.color.muted },
	outcome: { ...t.type.meta, color: t.color.muted },
	prompt: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	field: { flex: 1 },
	presets: { gap: 0 },
	group: { ...t.type.meta, color: t.color.muted, paddingTop: t.space.md, paddingBottom: t.space.xs },
	preset: { flexDirection: "row", alignItems: "center", gap: t.space.sm, minHeight: t.density.row, paddingHorizontal: t.space.xs, borderRadius: t.corner.control },
	presetPressed: { backgroundColor: t.color.hover },
	presetText: { ...t.type.body, flex: 1, color: t.color.fg },
	footer: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: t.space.sm },
	meta: { ...t.type.meta, color: t.color.faint },
	cell: { flexDirection: "row", alignItems: "center", gap: t.space.sm, minHeight: t.density.row },
	cellText: { ...t.type.body, flex: 1, color: t.color.fg },
	cellMuted: { ...t.type.body, flex: 1, color: t.color.muted },
} as const))

type H = Native.H<InlineAiMessage>

const blockView = (h: H, props: InlineAiProps, model: InlineAiModel) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const busy = running(props.status)
	const showAnswer = busy || props.status === "proposed" || props.status === "succeeded" || ((props.status === "failed" || props.status === "refused") && props.result !== "")
	const canAsk = allowed(props) && !busy && props.status !== "kept" && props.status !== "discarded"
	const presets = props.presets ?? []
	const showPresets = canAsk && model.draft === "" && presets.length > 0 && (props.status === "idle" || props.status === "failed")
	const keep = keepOptions(props).map((o) => (props.keepOptions !== undefined && props.keepOptions.length > 0 ? o : { ...o, label: t(h, "inlineAi.keep") }))
	const spark = PathIcon(h, iconPaths.spark, { size: 14, color: theme.color.agent })
	let group = ""
	return h.view.style(s.card).prop("accessibilityLabel", t(h, "inlineAi.aiWriting")).prop("testID", `inline-ai-${props.id}`).children(
		props.original !== undefined && props.original.trim() !== "" && h.text.style(s.original).prop("numberOfLines", 3).children(props.original),
		showAnswer &&
			h.view.style(s.answer).prop("accessibilityLiveRegion", "polite").children(
				busy
					? Stream(h, { key: props.id, status: props.status === "waiting" ? "waiting" : "streaming", text: props.result, waitingLabel: "Writing…", onStop: InlineAiMessage.ClickedStop() })
					: Prose(h, { key: `answer:${props.id}`, props: { text: props.result } }),
			),
		(props.status === "failed" || props.status === "refused") &&
			h.text
				.style({ ...s.notice, ...(props.status === "refused" ? s.refused : {}) })
				.prop("role", "alert")
				.children(props.notice ?? (props.status === "failed" ? t(h, "inlineAi.couldnTWriteThat") : t(h, "inlineAi.aiIsnTAvailable"))),
		(props.status === "kept" || props.status === "discarded") &&
			h.text.style(s.outcome).prop("accessibilityLiveRegion", "polite").children(props.status === "kept" ? t(h, "inlineAi.kept") : t(h, "inlineAi.discarded")),
		canAsk &&
			h.view.style(s.prompt).children(
				h.view.style(s.field).children(
					TextField(h, {
						label: props.status === "proposed" ? t(h, "inlineAi.tellAiWhatTo") : t(h, "inlineAi.askAi"),
						hideLabel: true,
						value: model.draft,
						placeholder: props.placeholder ?? (props.status === "proposed" ? t(h, "inlineAi.tellAiWhatTo2") : t(h, "inlineAi.askAiToEdit")),
						returnKey: "send",
						onChange: (value) => InlineAiMessage.UpdatedDraft({ value }),
						onSubmit: InlineAiMessage.SubmittedDraft(),
						testID: `inline-ai-prompt-${props.id}`,
					}),
				),
				Button(h, {
					label: t(h, "inlineAi.send"),
					iconOnly: true,
					tone: "primary",
					icon: PathIcon(h, "M8 13V3M3.5 7.5L8 3l4.5 4.5", { size: 16, viewBox: 16, color: theme.color.accentFg }),
					disabled: model.draft.trim() === "",
					onPress: InlineAiMessage.SubmittedDraft(),
				}),
			),
		showPresets &&
			h.view.style(s.presets).prop("role", "list").prop("accessibilityLabel", t(h, "inlineAi.quickActions")).children(
				...presets.flatMap((preset) => {
					const heading = preset.group !== undefined && preset.group !== group ? preset.group : null
					group = preset.group ?? group
					const row = Pressable(h, { onPress: InlineAiMessage.ClickedPreset({ preset: preset.id }), props: { ...pressFeedback(s.presetPressed) } })
						.key(preset.id)
						.style(s.preset)
						.prop("role", "button")
						.prop("accessibilityLabel", preset.label)
						.prop("testID", `inline-ai-preset-${preset.id}`)
						.children(spark, h.text.style(s.presetText).children(preset.label))
					return heading === null ? [row] : [h.text.key(`g:${heading}`).style(s.group).prop("role", "heading").children(heading), row]
				}),
			),
		props.status !== "idle" &&
			h.view.style(s.footer).children(
				props.status === "proposed" &&
					allowed(props) &&
					keep.map((option, i) =>
						h.view.key(option.id).children(
							Button(h, {
								label: option.label,
								size: "sm",
								...(i === 0 ? { tone: "primary" as const } : {}),
								emphasis: i === 0 ? "solid" : "outline",
								disabled: model.keeping === fingerprint(props.result),
								onPress: InlineAiMessage.ClickedKeep({ option: option.id }),
								testID: `inline-ai-keep-${option.id}`,
							}),
						)),
				props.status === "proposed" && Button(h, { label: t(h, "inlineAi.discard"), size: "sm", emphasis: "ghost", onPress: InlineAiMessage.ClickedDiscard() }),
				retryable(props) && Button(h, { label: t(h, "inlineAi.tryAgain"), size: "sm", emphasis: "ghost", onPress: InlineAiMessage.ClickedRetry() }),
				props.status !== "proposed" && discardable(props) && !busy && Button(h, { label: t(h, "inlineAi.discard"), size: "sm", emphasis: "ghost", onPress: InlineAiMessage.ClickedDiscard() }),
				props.usage !== undefined && h.text.style(s.meta).children(props.usage),
				props.generatedAt !== undefined && h.text.style(s.meta).children(generatedText(props)),
			),
	)
}

const cellView = (h: H, props: InlineAiProps) => {
	const theme = themeOf(h)
	const s = styles(theme)
	const label = props.label ?? t(h, "inlineAi.generatedByAi")
	const run = (text: string) => allowed(props) && Button(h, { label: text, size: "sm", emphasis: "ghost", icon: PathIcon(h, iconPaths.spark, { size: 14, color: theme.color.agent }), onPress: props.status === "idle" ? InlineAiMessage.ClickedRun() : InlineAiMessage.ClickedRetry() })
	const body = (() => {
		switch (props.status) {
			case "idle":
				return [h.text.style(s.cellMuted).children("—"), run("Generate")]
			case "waiting":
			case "streaming":
				return [
					h.text.style(props.result === "" ? s.cellMuted : s.cellText).prop("numberOfLines", 2).children(props.result === "" ? `${t(h, "inlineAi.generating")}…` : props.result),
					Button(h, { label: t(h, "inlineAi.stop"), size: "sm", emphasis: "ghost", onPress: InlineAiMessage.ClickedStop() }),
				]
			case "failed":
				return [h.text.style({ ...s.cellText, color: theme.color.danger }).prop("role", "alert").children(props.notice ?? t(h, "inlineAi.failed")), run(t(h, "inlineAi.tryAgain"))]
			case "refused":
				return [h.text.style(s.cellMuted).children(props.notice ?? t(h, "inlineAi.notAvailable"))]
			case "stale":
				return [h.text.style(s.cellText).prop("numberOfLines", 2).children(props.result), h.text.style(s.meta).children(t(h, "inlineAi.inputsChanged")), run(t(h, "inlineAi.tryAgain"))]
			case "edited":
				return [h.text.style(s.cellText).prop("numberOfLines", 2).children(props.result)]
			default:
				return [PathIcon(h, iconPaths.spark, { size: 12, color: theme.color.agent }), h.text.style(s.cellText).prop("numberOfLines", 2).children(props.result)]
		}
	})()
	return h.view.style(s.cell).prop("accessibilityLabel", label).prop("accessibilityState", a11yState({ busy: running(props.status) })).children(...body)
}

export const InlineAi = /* @__PURE__ */ Native.component(InlineAiLogic).make({
	view: (h, model) => (h.props.variant === "cell" ? cellView(h, h.props) : blockView(h, h.props, model)),
})
