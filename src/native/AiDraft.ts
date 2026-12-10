import * as Native from "@effect/ui-native/Native"
import { Pressable } from "@effect/ui-native/kit/Pressable"
import { AiDraftLogic, AiDraftMessage, type AiDraftRating, choiceOf, destinationOf, draftText, rates, writing } from "../AiDraft.core.ts"
import { a11yState } from "./AccessibilityState.ts"
import { aiDraftLabels } from "../locale/en/aiDraft.ts"
import { labels } from "../locale/labels.ts"
import { Button } from "./Button.ts"
import { Icon, iconPaths, PathIcon } from "./Icon.ts"
import { RadioGroup } from "./RadioGroup.ts"
import { SegmentedControl } from "./SegmentedControl.ts"
import { Stream } from "./Stream.ts"
import { TextField } from "./TextField.ts"
import { pressFeedback, themed, themeOf } from "./Theme.ts"

export { AiDraftEvents, AiDraftOption, AiDraftProps, AiDraftRating, AiDraftStatus } from "../AiDraft.core.ts"

const { t } = labels(aiDraftLabels)

// AI Draft on a phone (logic in ../AiDraft.core.ts), for a sheet: what was asked, the text as it
// streams with Stop, then the draft to edit, where it goes as a list of places to tap, and the confirm
// full width, named for that place, with Discard under it.

const styles = themed((t) => ({
	root: { gap: t.space.lg },
	head: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	title: { ...t.type.body, flex: 1, fontWeight: t.weight.semibold, color: t.color.fg },
	source: { ...t.type.meta, color: t.color.muted },
	problem: { ...t.type.meta, color: t.color.danger },
	note: { ...t.type.body, color: t.color.fg },
	actions: { gap: t.space.sm },
	thumbs: { flexDirection: "row", alignItems: "center", marginVertical: -t.space.sm, marginEnd: -t.space.sm },
	thumb: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: t.corner.control, borderCurve: "continuous" },
	thumbOn: { backgroundColor: t.color.selected },
	pressed: { backgroundColor: t.color.hover, transform: [{ scale: t.motion.press }] },
} as const))

export const AiDraft = Native.component(AiDraftLogic).make({
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const props = h.props
		const busy = writing(props.status)
		const editing = props.status === "draft" || props.status === "settling"
		const settling = props.status === "settling"
		const destination = destinationOf(props, model)
		const choice = choiceOf(props, model)
		const problem = model.empty ? t(h, "aiDraft.empty") : (props.problem ?? (props.status === "failed" ? t(h, "aiDraft.failed") : null))
		const thumb = (kind: AiDraftRating) => {
			const on = props.rating === kind
			return Pressable(h, { onPress: AiDraftMessage.PressedRate({ rating: kind }), props: { ...pressFeedback(s.pressed) } }).key(kind)
				.style(on ? { ...s.thumb, ...s.thumbOn } : s.thumb)
				.prop("role", "button")
				.prop("accessibilityLabel", kind === "up" ? t(h, "aiDraft.helpful") : t(h, "aiDraft.notHelpful"))
				.prop("accessibilityState", a11yState({ selected: on }))
				.prop("testID", `ai-draft-rate-${kind}`)
				.children(Icon(h, kind === "up" ? "thumbUp" : "thumbDown", { size: 18, color: on ? theme.color.fg : theme.color.faint }))
		}
		return h.view.style(s.root).prop("accessibilityLabel", `${t(h, "aiDraft.region")}: ${props.title}`).prop("testID", `ai-draft-${props.id}`).children(
			h.view.style(s.head).children(
				PathIcon(h, iconPaths.spark, { size: 16, color: theme.color.agent }),
				h.text.style(s.title).prop("role", "heading").children(props.title),
				rates(props) && h.view.style(s.thumbs).prop("accessibilityLabel", t(h, "aiDraft.rate")).children(thumb("up"), thumb("down")),
			),
			props.source !== undefined && h.text.style(s.source).children(editing ? `${props.source}. ${t(h, "aiDraft.hint")}` : props.source),
			busy && Stream(h, {
				key: `stream:${props.id}`,
				status: props.text === "" ? "waiting" : "streaming",
				text: props.text,
				waitingLabel: props.status === "stopping" ? t(h, "aiDraft.stopping") : (props.writingLabel ?? t(h, "aiDraft.writing")),
				...(props.status === "writing" ? { onStop: AiDraftMessage.PressedStop() } : {}),
			}),
			editing && TextField(h, {
				key: "text",
				label: t(h, "aiDraft.text"),
				value: draftText(props, model),
				multiline: true,
				disabled: settling,
				onChange: (value) => AiDraftMessage.EditedText({ value }),
				testID: "ai-draft-text",
			}),
			editing && props.destinations.length > 1 && RadioGroup(h, {
				key: "place",
				label: t(h, "aiDraft.putIt"),
				value: destination?.id ?? null,
				options: props.destinations.map((d) => ({ value: d.id, label: d.label })),
				onChange: (value) => AiDraftMessage.PickedDestination({ value }),
				testID: "ai-draft-place",
			}),
			editing && choice !== null && SegmentedControl(h, {
				key: "choice",
				label: choice.label,
				value: choice.value,
				options: choice.options.map((o) => ({ value: o.id, label: o.label })),
				onChange: (value) => AiDraftMessage.PickedChoice({ value }),
				fullWidth: true,
				disabled: settling,
				testID: "ai-draft-choice",
			}),
			problem !== null && h.text.style(s.problem).prop("role", "alert").prop("accessibilityLiveRegion", "polite").children(problem),
			props.status === "applied" && h.text.style(s.note).prop("accessibilityLiveRegion", "polite").children(props.note ?? ""),
			editing && h.view.style(s.actions).children(
				Button(h, { label: destination?.label ?? "", tone: "primary", size: "lg", busy: settling, busyLabel: t(h, "aiDraft.working"), onPress: AiDraftMessage.PressedConfirm(), testID: "ai-draft-confirm" }),
				Button(h, { label: t(h, "aiDraft.discard"), emphasis: "ghost", disabled: settling, onPress: AiDraftMessage.PressedDiscard(), testID: "ai-draft-discard" }),
			),
			(props.status === "applied" || props.status === "failed") &&
				Button(h, { label: t(h, "aiDraft.close"), emphasis: "outline", onPress: AiDraftMessage.PressedClose(), testID: "ai-draft-close" }),
		)
	},
})
