import * as Native from "@effect/ui-native/Native"
import { only } from "../Emit.ts"
import { labels } from "../locale/labels.ts"
import { recordFilesLabels } from "../locale/en/recordFiles.ts"
import { inFlight, RecordFilesLogic, RecordFilesMessage, refusal, shownFiles } from "../RecordFiles.core.ts"
import { Button } from "./Button.ts"
import { PickedFiles } from "./FilePicker.ts"
import { Menu } from "./Menu.ts"
import { themed, themeOf } from "./Theme.ts"

export { RECORD_FILE_MAX_BYTES, RecordFile, RecordFilesEvents, RecordFilesProps } from "../RecordFiles.core.ts"

const { t } = labels(recordFilesLabels)

// Files on a record on a phone: photos as tiles and other files as rows, each with Remove; Add files
// offers photos or files from the app's pickers (`filePickerLayer`). The rules are
// ../RecordFiles.core.ts, shared with the browser. The app provides the pickers:
//
//   RecordFiles.pipe(Component.provide(filePickerLayer(pickers)))

const styles = themed((t) => ({
	root: { gap: t.space.sm, alignSelf: "stretch" },
	bar: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: t.space.sm },
	hint: { ...t.type.meta, color: t.color.faint },
	adding: { ...t.type.meta, color: t.color.muted },
	problem: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	problemText: { ...t.type.meta, color: t.color.danger, flex: 1 },
} as const))

export const RecordFiles = /* @__PURE__ */ Native.component(RecordFilesLogic).make({
	view: (h, model) => {
		const s = styles(themeOf(h))
		const props = h.props
		const files = shownFiles(props, model)
		const busy = inFlight(props, model) !== null
		const refused = refusal(props, model)
		const adds = props.can.includes("add")
		const problems = [...model.refused.map((r) => r.message), ...(refused === null ? [] : [refused]), ...(model.pickFailed ? [t(h, "recordFiles.pickFailed")] : [])]
		return h.view.style(s.root).prop("testID", `record-files-${props.id}`).children(
			PickedFiles(h, {
				files: files.filter((f) => f.pending !== true),
				label: t(h, "recordFiles.list"),
				...(props.can.includes("remove") && !busy ? { onRemove: (file: string) => RecordFilesMessage.ClickedRemove({ file }) } : {}),
			}),
			h.view.style(s.bar).children(
				adds && Menu(h, {
					key: "add",
					props: {
						label: t(h, "recordFiles.add"),
						size: "sm",
						disabled: busy || model.picking,
						entries: [{ _tag: "Item", value: "photos", label: t(h, "recordFiles.photos") }, { _tag: "Item", value: "files", label: t(h, "recordFiles.files") }],
					},
					onEmit: only({ RequestedPick: ({ value }) => RecordFilesMessage.PressedPick({ from: value === "photos" ? "photos" : "files" }) }),
				}),
				busy && model.sent?._tag === "Add" && h.text.style(s.adding).prop("accessibilityLiveRegion", "polite").children(t(h, "recordFiles.adding")),
				!busy && files.length === 0 && h.text.style(s.hint).children(t(h, "recordFiles.none")),
			),
			problems.length > 0 && h.view.style(s.problem).children(
				h.text.style(s.problemText).prop("role", "alert").prop("accessibilityLiveRegion", "polite").children(problems.join(" ")),
				Button(h, { label: t(h, "recordFiles.dismiss"), size: "sm", emphasis: "ghost", onPress: RecordFilesMessage.ClickedDismiss() }),
			),
		)
	},
})
