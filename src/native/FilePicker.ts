import { Image } from "@effect/ui-native/kit/Image"
import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { formatBytes } from "../domain/Upload.ts"
import { FilePickerLogic, FilePickerMessage, isImage, type PickedFile } from "../FilePicker.core.ts"
import { labels, localeRead } from "../locale/labels.ts"
import { filePickerLabels } from "../locale/en/filePicker.ts"
import { Button } from "./Button.ts"
import { Icon } from "./Icon.ts"
import { themed, themeOf, pressFeedback, trackOf } from "./Theme.ts"

export { bytesOf, FilePickerEvents, FilePickerProps, filePickerLayer, PickFiles, sampleFilePicker, type PickedFile } from "../FilePicker.core.ts"

const { t } = labels(filePickerLabels)

// Choosing files and photos on a phone. `FilePicker` is a button that opens the system's picker
// (through the app's `PickFiles` source, ../FilePicker.core.ts) and emits `Picked`; a failure says
// why under it. `PickedFiles` shows what was chosen: photos as tiles, other files as rows, each with
// a remove button.
//
//   FilePicker(h, { key: "import", props: { label: "Import a file", accept: [".md", ".csv"], read: "text" },
//     onEmit: { Picked: ({ files }) => Msg.PickedImport({ file: files[0]! }) } })
//   PickedFiles(h, { files: model.photos, onRemove: (id) => Msg.PressedRemovePhoto({ id }) })

const styles = themed((t) => ({
	root: { gap: t.space.sm, alignSelf: "stretch" },
	failed: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	error: { ...t.type.meta, color: t.color.danger, flex: 1 },
	hint: { ...t.type.meta, color: t.color.muted },
	list: { gap: t.space.xs },
	tiles: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm },
	tile: {
		width: 88,
		height: 88,
		borderRadius: t.corner.control,
		borderCurve: "continuous",
		overflow: "hidden",
		borderWidth: t.stroke.hairline,
		borderColor: t.color.line,
		backgroundColor: t.color.raised,
	},
	photo: { width: "100%", height: "100%" },
	// the tile's remove button: a round mark in the corner, with a full touch target around it
	tileRemove: { position: "absolute", top: 0, end: 0, width: t.density.control, height: t.density.control, alignItems: "flex-end", padding: t.space.xs },
	tileMark: { width: 22, height: 22, borderRadius: t.corner.pill, alignItems: "center", justifyContent: "center", backgroundColor: t.color.mediaScrim },
	row: {
		flexDirection: "row",
		alignItems: "center",
		gap: t.space.md,
		minHeight: t.density.row,
		paddingStart: t.space.md,
		borderRadius: t.corner.control,
		borderWidth: t.stroke.hairline,
		borderColor: t.color.line,
		backgroundColor: t.color.panel,
	},
	thumb: { width: 28, height: 28, borderRadius: t.corner.control - 2, alignItems: "center", justifyContent: "center", backgroundColor: t.color.raised },
	ext: { fontSize: t.font.xxs, fontWeight: t.weight.semibold, color: t.color.muted, letterSpacing: trackOf(t, "caps", t.font.xxs) },
	body: { flex: 1, minWidth: 0 },
	name: { ...t.type.body, color: t.color.fg },
	size: { ...t.type.meta, color: t.color.muted },
	remove: { width: t.density.control, height: t.density.control, alignItems: "center", justifyContent: "center" },
	pressed: { backgroundColor: t.color.hover },
	pressedMark: { opacity: t.state.pressed },
} as const))

/** A button that opens the picker; `Picked` hands over what the person chose. */
export const FilePicker = /* @__PURE__ */ Native.component(FilePickerLogic).make({
	view: (h, model) => {
		const props = h.props
		const s = styles(themeOf(h))
		const failed = model.failed
		const name = failed?.file ?? ""
		const why = failed === null ? null
			: failed.reason === "denied" ? t(h, props.from === "photos" ? "filePicker.deniedPhotos" : "filePicker.deniedFiles")
				: failed.reason === "unavailable" ? t(h, "filePicker.unavailable")
					: failed.reason === "unreadable" ? t(h, "filePicker.unreadable", { name })
						: t(h, "filePicker.refused", { name })
		return h.view.style(s.root).children(
			Button(h, {
				label: props.label,
				icon: Icon(h, props.from === "photos" ? "image" : "upload", { size: 16, color: themeOf(h).color.fg }),
				busy: model.picking,
				busyLabel: t(h, "filePicker.opening"),
				disabled: props.disabledReason !== undefined,
				onPress: FilePickerMessage.PressedPick(),
				testID: "file-picker",
			}),
			props.disabledReason === undefined ? null : h.text.style(s.hint).children(props.disabledReason),
			why === null ? null : h.view.style(s.failed).children(
				h.text.style(s.error).prop("role", "alert").prop("accessibilityLiveRegion", "polite").children(why),
				Button(h, { label: t(h, "filePicker.dismiss"), size: "sm", emphasis: "ghost", onPress: FilePickerMessage.PressedDismiss() }),
			),
		)
	},
})

export interface PickedFilesOptions<M> {
	readonly files: ReadonlyArray<PickedFile>
	/** the message Remove sends; without it the files can't be removed */
	readonly onRemove?: ((id: string) => M) | undefined
	/** the list's name for screen readers; "Chosen files" by default */
	readonly label?: string | undefined
}

// three letters fit the tile: DOC, XLS, PPT
const extension = (name: string) => (name.includes(".") ? name.split(".").at(-1)!.slice(0, 3).toUpperCase() : "")

/** What was chosen: photos as square tiles, other files as rows with their size. */
export const PickedFiles = <M>(h: Native.H<M>, options: PickedFilesOptions<M>) => {
	const s = styles(themeOf(h))
	const locale = localeRead(h)?.locale
	const photos = options.files.filter(isImage)
	const others = options.files.filter((file) => !isImage(file))
	const remove = (file: PickedFile, style: object, mark: Native.ViewElement<M, never, Native.ViewEvents, string> | null) =>
		options.onRemove === undefined ? null
			: Pressable(h, { onPress: options.onRemove(file.id), props: { ...pressFeedback(mark === null ? s.pressed : s.pressedMark) } })
				.style(style)
				.prop("role", "button")
				.prop("accessibilityLabel", t(h, "filePicker.removeName", { name: file.name }))
				.children(mark ?? Icon(h, "close", { size: 14, color: themeOf(h).color.muted }))
	if (options.files.length === 0) return null
	return h.view.style(s.list).prop("role", "list").prop("accessibilityLabel", options.label ?? t(h, "filePicker.picked")).children(
		photos.length === 0 ? null : h.view.style(s.tiles).children(
			...photos.map((file) =>
				h.view.key(file.id).style(s.tile).prop("accessible", options.onRemove === undefined).prop("accessibilityLabel", file.name).children(
					Image(h, { source: { uri: file.uri }, resizeMode: "cover" }).style(s.photo).prop("importantForAccessibility", "no"),
					remove(file, s.tileRemove, h.view.style(s.tileMark).children(Icon(h, "close", { size: 12, color: themeOf(h).color.onMedia }))),
				)),
		),
		...others.map((file) =>
			h.view.key(file.id).style(s.row).children(
				h.view.style(s.thumb).prop("importantForAccessibility", "no-hide-descendants").children(h.text.style(s.ext).children(extension(file.name))),
				h.view.style(s.body).children(
					h.text.style(s.name).prop("numberOfLines", 1).prop("ellipsizeMode", "middle").children(file.name),
					file.size > 0 ? h.text.style(s.size).children(formatBytes(file.size, locale)) : null,
				),
				remove(file, s.remove, null),
			)),
	)
}
