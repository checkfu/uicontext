import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { coverIds, exportBounds } from "../../canvas/Export.ts"
import {
	can, cardMeta, confirmingOf, emptyNote, fileEntries, FileLibraryLogic, FileLibraryMessage, folderEntries, type LibraryFile, NEW_FOLDER, renamingFolder, shownFiles, TRASH,
} from "../../canvas/FileLibrary.core.ts"
import { relativeTime } from "../../domain/Time.ts"
import { labels, localeRead } from "../../locale/labels.ts"
import { fileLibraryLabels } from "../../locale/en/fileLibrary.ts"
import { Button } from "../Button.ts"
import { ConfirmDialog } from "../Dialog.ts"
import { EmptyState } from "../EmptyState.ts"
import { Icon } from "../Icon.ts"
import { Menu } from "../Menu.ts"
import { themed, themeOf, pressFeedback } from "../Theme.ts"
import { Toggle } from "../Toggle.ts"
import { drawScene } from "./Viewport.ts"

const { t } = labels(fileLibraryLabels)

// The team's canvas files on a phone, over the browser's logic (../../canvas/FileLibrary.core.ts):
// a search field and New file at the top, then a row of places (every file, each folder, the
// trash), then the files as rows, each with its first page drawn small. A press opens a file; a
// long press renames it; its ⋯ opens the rest of its menu as a sheet.

const COVER = { w: 72, h: 48 } as const

const styles = themed((t) => ({
	root: { gap: t.space.sm },
	// the search, the places and the covers line up with the screen's large title
	top: { flexDirection: "row", alignItems: "center", gap: t.space.sm, paddingHorizontal: t.space.xl },
	search: {
		...t.type.body,
		lineHeight: undefined,
		flex: 1,
		minHeight: t.density.control,
		paddingHorizontal: t.space.md,
		borderRadius: t.corner.control,
		borderCurve: "continuous",
		backgroundColor: t.color.hover,
		color: t.color.fg,
	},
	places: { flexGrow: 0 },
	placeRow: { flexDirection: "row", alignItems: "center", gap: t.space.xs, paddingHorizontal: t.space.xl },
	name: {
		...t.type.body,
		lineHeight: undefined,
		minHeight: 36,
		minWidth: 140,
		paddingHorizontal: t.space.sm,
		borderRadius: t.corner.control,
		borderWidth: t.stroke.hairline,
		borderColor: t.color.info,
		backgroundColor: t.color.panel,
		color: t.color.fg,
	},
	list: { paddingHorizontal: t.space.xs },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: COVER.h + t.space.md * 2, paddingVertical: t.space.sm, paddingStart: t.space.xl - t.space.xs, paddingEnd: t.space.xs, borderRadius: t.corner.card, borderCurve: "continuous" },
	pressed: { backgroundColor: t.color.hover },
	// an empty file's cover says so, rather than showing a blank page
	blank: { alignItems: "center", justifyContent: "center" },
	blankText: { ...t.type.meta, fontSize: t.font.xs, color: t.color.muted },
	cover: { width: COVER.w, height: COVER.h, overflow: "hidden", borderRadius: t.corner.control, borderCurve: "continuous", borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.app },
	text: { flex: 1, minWidth: 0, gap: t.space.xxs },
	title: { ...t.type.body, fontWeight: t.weight.medium, color: t.color.fg },
	meta: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	trashed: { opacity: 0.72 },
}) as const)

/** A file's first page, scaled to fit its cover and centred. */
const Cover = <M>(h: Native.H<M>, file: LibraryFile) => {
	const s = styles(themeOf(h))
	const look = file.look ?? "design"
	const box = exportBounds(file.cover, coverIds(file.cover), look)
	if (box === null || box.w <= 0 || box.h <= 0)
		return h.view.style({ ...s.cover, ...s.blank }).prop("importantForAccessibility", "no-hide-descendants").prop("accessibilityElementsHidden", true).children(
			h.text.style(s.blankText).prop("numberOfLines", 1).children(t(h, "fileLibrary.empty")),
		)
	const pad = 4
	const zoom = Math.min((COVER.w - pad * 2) / box.w, (COVER.h - pad * 2) / box.h)
	const x = (COVER.w - box.w * zoom) / 2 - box.x * zoom
	const y = (COVER.h - box.h * zoom) / 2 - box.y * zoom
	return h.view.style(s.cover).prop("importantForAccessibility", "no-hide-descendants").prop("accessibilityElementsHidden", true).children(
		h.view
			.style({ position: "absolute", top: 0, left: 0, width: 1, height: 1, transformOrigin: [0, 0, 0], transform: [{ translateX: x }, { translateY: y }, { scale: zoom }] })
			.prop("pointerEvents", "none")
			.children(...drawScene(h, file.cover, look === "board")),
	)
}

/** The team's canvas files as rows, with places to narrow them and a menu on each. */
export const FileLibrary = Native.component(FileLibraryLogic).make({
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const props = h.props
		const locale = localeRead(h)?.locale
		const files = shownFiles(props, model.query)
		const folder = props.folders.find((f) => f.id === props.place)
		const renaming = renamingFolder(model.naming)
		const nameField = (label: string, key: string) =>
			h.input
				.key(key)
				.style(s.name)
				.value(model.draft)
				.prop("autoFocus", true)
				.prop("selectTextOnFocus", true)
				.prop("returnKeyType", "done")
				.prop("accessibilityLabel", label)
				.prop("testID", key)
				.on("input", ({ value }) => FileLibraryMessage.TypedDraft({ name: value }))
				.on("submit", FileLibraryMessage.CommittedDraft())
				.on("blur", FileLibraryMessage.CommittedDraft())
		const place = (id: string | null, name: string) =>
			Toggle(h, { label: name, pressed: props.place === id, size: "sm", onPress: FileLibraryMessage.PickedPlace({ place: id }), testID: `place-${id ?? "all"}` }).key(id ?? "all")
		const places = h.scroll.horizontal(true).style(s.places).contentContainerStyle(s.placeRow).keyboardShouldPersistTaps("handled").prop("role", "toolbar").prop("accessibilityLabel", t(h, "fileLibrary.folders")).children(
			place(null, props.allLabel ?? t(h, "fileLibrary.allFiles")),
			...props.folders.map((f) => (renaming === f.id ? nameField(t(h, "fileLibrary.folderName"), `rename-${f.id}`) : place(f.id, f.name))),
			place(TRASH, t(h, "fileLibrary.trash")),
			model.naming === NEW_FOLDER
				? nameField(t(h, "fileLibrary.folderName"), "new-folder")
				: Button(h, { label: `+ ${t(h, "fileLibrary.newFolder")}`, emphasis: "ghost", size: "sm", onPress: FileLibraryMessage.PressedNewFolder() }).key("new-folder"),
			folder !== undefined && renaming === null &&
				Menu(h, {
					key: "folder-menu",
					props: { label: t(h, "fileLibrary.folderActions"), title: folder.name, entries: folderEntries(h), iconOnly: true, emphasis: "ghost", size: "sm" },
					onEmit: { RequestedPick: ({ value }) => FileLibraryMessage.PickedFolderAction({ value }), RequestedToggle: () => undefined, RequestedPickRadio: () => undefined },
				}),
		)
		const row = (file: LibraryFile) => {
			const edited = relativeTime(file.edited, props.now, { locale }, "narrow")
			const meta = cardMeta(h, file, edited, props)
			const entries = fileEntries(h, file, props.folders)
			const naming = model.naming === file.id
			const text = h.view.style(s.text).children(
				naming
					? nameField(t(h, "fileLibrary.fileName"), `rename-${file.id}`)
					: h.text.style(s.title).prop("numberOfLines", 1).children(file.name),
				h.text.style(s.meta).prop("numberOfLines", 1).children(meta),
			)
			const menu = entries.length > 0 && !naming &&
				Menu(h, {
					key: `menu-${file.id}`,
					props: { label: t(h, "fileLibrary.actionsFor", { name: file.name }), title: file.name, entries, iconOnly: true, emphasis: "ghost", size: "sm" },
					onEmit: {
						RequestedPick: ({ value }) => FileLibraryMessage.PickedFileAction({ id: file.id, value }),
						RequestedToggle: () => undefined,
						RequestedPickRadio: ({ value }) => FileLibraryMessage.PickedMoveTo({ id: file.id, folder: value }),
					},
				})
			if (file.trashed || naming)
				return h.view.key(file.id).style({ ...s.row, ...(file.trashed ? s.trashed : {}) }).prop("testID", `file-${file.id}`).children(Cover(h, file), text, menu)
			return Pressable(h, {
				onPress: FileLibraryMessage.PressedFile({ id: file.id }),
				...(can(file.role, "editor") && file.joined !== false ? { onLongPress: FileLibraryMessage.PickedFileAction({ id: file.id, value: "rename" }) } : {}),
				props: { ...pressFeedback(s.pressed) },
			})
				.key(file.id)
				.style(s.row)
				.prop("role", "button")
				.prop("accessibilityLabel", `${file.name}, ${meta}`)
				.prop("testID", `file-${file.id}`)
				.children(Cover(h, file), text, menu)
		}
		const empty = emptyNote(h, props.place, model.query)
		const pending = confirmingOf(props, model.confirming)
		return h.view.style(s.root).children(
			h.view.style(s.top).children(
				h.input
					.key("search")
					.style(s.search)
					.value(model.query)
					.prop("placeholder", props.searchLabel ?? t(h, "fileLibrary.search"))
					.prop("placeholderTextColor", theme.color.faint)
					.prop("accessibilityLabel", props.searchLabel ?? t(h, "fileLibrary.search"))
					.prop("returnKeyType", "search")
					.prop("clearButtonMode", "while-editing")
					.prop("testID", "file-search")
					.on("input", ({ value }) => FileLibraryMessage.TypedQuery({ query: value })),
				props.place !== TRASH &&
					// a tinted +, as tall as the search: the field leads the row, not a solid button beside it
					Button(h, {
						label: props.creating === true ? t(h, "fileLibrary.creating") : props.newLabel ?? t(h, "fileLibrary.newFile"),
						tone: "primary",
						emphasis: "soft",
						iconOnly: true,
						icon: Icon(h, "plus", { size: 20, color: theme.color.accent }),
						disabled: props.creating === true,
						onPress: FileLibraryMessage.PressedNewFile(),
						testID: "new-file",
					}),
			),
			places,
			files.length === 0
				? EmptyState(h, { headingLevel: 2, title: empty.title, hint: empty.hint })
				: h.view.style(s.list).prop("role", "list").prop("accessibilityLabel", folder?.name ?? (props.place === TRASH ? t(h, "fileLibrary.trash") : props.label)).children(...files.map(row)),
			ConfirmDialog(h, {
				key: "delete",
				open: pending !== null,
				title: pending === null ? "" : pending.folder ? t(h, "fileLibrary.deleteFolderTitle", { name: pending.name }) : t(h, "fileLibrary.deleteFileTitle", { name: pending.name }),
				description: pending?.folder === true ? t(h, "fileLibrary.deleteFolderHint") : t(h, "fileLibrary.deleteFileHint"),
				confirmLabel: pending?.folder === true ? t(h, "fileLibrary.deleteFolder") : t(h, "fileLibrary.deleteForever"),
				onCancel: FileLibraryMessage.CancelledDelete(),
				onConfirm: FileLibraryMessage.ConfirmedDelete(),
			}),
		)
	},
})
