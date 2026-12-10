import * as Native from "@effect/ui-native/Native"
import { AiInputsLogic, AiInputsMessage, roomFor } from "../AiInputs.core.ts"
import { aiInputMaxBytes, AI_INPUTS_MAX, clockOf } from "../domain/AiInput.ts"
import { formatBytes } from "../domain/Upload.ts"
import { only } from "../Emit.ts"
import { labels } from "../locale/labels.ts"
import { aiInputsLabels } from "../locale/en/aiInputs.ts"
import { Button } from "./Button.ts"
import { PickedFiles } from "./FilePicker.ts"
import { Icon } from "./Icon.ts"
import { Menu } from "./Menu.ts"
import { themed, themeOf } from "./Theme.ts"

export { AiInputsEvents, AiInputsProps, RecordVoiceNote, sampleVoiceNotes, StopVoiceNote, type VoiceSource, voiceNotesLayer } from "../AiInputs.core.ts"

const { t } = labels(aiInputsLabels)

// AI Inputs on a phone: Attach offers photos or files from the app's pickers (`filePickerLayer`), the
// mic records a voice note through the app's recorder (`voiceNotesLayer`), and what's attached shows
// as photo tiles and file rows, each with Remove. What it does is in ../AiInputs.core.ts, shared with
// the browser. The app provides both sources:
//
//   AiInputs.pipe(Component.provide(Layer.mergeAll(filePickerLayer(pickers), voiceNotesLayer(recorder))))

const styles = themed((t) => ({
	root: { gap: t.space.sm, alignSelf: "stretch" },
	bar: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: t.space.sm },
	recording: { flexDirection: "row", alignItems: "center", gap: t.space.xs },
	dot: { width: 8, height: 8, borderRadius: t.corner.pill, backgroundColor: t.color.danger },
	recordingText: { ...t.type.meta, color: t.color.fg },
	clock: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	problem: { ...t.type.meta, color: t.color.danger },
} as const))

export const AiInputs = /* @__PURE__ */ Native.component(AiInputsLogic).make({
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const props = h.props
		const disabled = props.disabled === true
		const audio = props.audio !== false
		const trouble = model.trouble
		const why = trouble === null ? null : (() => {
			const names = trouble.names.join(", ")
			switch (trouble.why) {
				case "type": return t(h, "aiInputs.refusedType", { names })
				case "empty": return t(h, "aiInputs.refusedEmpty", { names })
				case "size": return t(h, "aiInputs.refusedSize", { names, image: formatBytes(aiInputMaxBytes.image), other: formatBytes(aiInputMaxBytes.document) })
				case "count": return t(h, "aiInputs.refusedCount", { max: AI_INPUTS_MAX })
				case "denied": return t(h, "aiInputs.denied")
				case "unavailable": return t(h, "aiInputs.unavailable")
				case "silent": return t(h, "aiInputs.silent")
				case "pick": return t(h, "aiInputs.pickFailed")
			}
		})()
		return h.view.style(s.root).prop("testID", "ai-inputs").children(
			h.view.style(s.bar).children(
				Menu(h, {
					key: "attach",
					props: {
						label: t(h, "aiInputs.attach"),
						size: "sm",
						disabled: disabled || model.picking || !roomFor(props),
						entries: [{ _tag: "Item", value: "photos", label: t(h, "aiInputs.photos") }, { _tag: "Item", value: "files", label: t(h, "aiInputs.files") }],
					},
					onEmit: only({ RequestedPick: ({ value }) => AiInputsMessage.PressedPick({ from: value === "photos" ? "photos" : "files" }) }),
				}),
				audio && model.recording === "idle" && Button(h, {
					label: t(h, "aiInputs.record"),
					size: "sm",
					emphasis: "ghost",
					disabled,
					icon: Icon(h, "mic", { size: 16, color: theme.color.fg }),
					onPress: AiInputsMessage.PressedRecord(),
					testID: "ai-inputs-record",
				}),
				audio && model.recording !== "idle" && h.view.style(s.recording).prop("accessibilityLiveRegion", "polite").children(
					h.view.style(s.dot).prop("importantForAccessibility", "no"),
					h.text.style(s.recordingText).children(t(h, model.recording === "stopping" ? "aiInputs.saving" : "aiInputs.recording")),
					model.recording === "recording" && h.text.style(s.clock).prop("role", "timer").children(clockOf(model.heard)),
				),
				audio && model.recording !== "idle" && Button(h, {
					label: t(h, "aiInputs.stop"),
					size: "sm",
					tone: "danger",
					emphasis: "soft",
					busy: model.recording === "stopping",
					onPress: AiInputsMessage.PressedStop(),
					testID: "ai-inputs-stop",
				}),
			),
			PickedFiles(h, { files: props.inputs, label: t(h, "aiInputs.list"), ...(disabled ? {} : { onRemove: (id: string) => AiInputsMessage.PressedRemove({ id }) }) }),
			why !== null && h.text.style(s.problem).prop("role", "alert").prop("accessibilityLiveRegion", "polite").children(why),
		)
	},
})
