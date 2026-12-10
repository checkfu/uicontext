import { Component, Mount } from "effect/ui"
import { Html } from "effect/ui/html"
import { Effect } from "effect"
import * as stylex from "@stylexjs/stylex"
import { Button } from "../Button.ts"
import { ConfirmDialog } from "../Dialog.ts"
import { relativeTime } from "../domain/Time.ts"
import { Input } from "../FormControls.ts"
import { labels, localeOf } from "../Locale.ts"
import { fileLibraryLabels } from "../locale/en/fileLibrary.ts"
import { Menu } from "../Menu.ts"
import { EmptyState } from "../EmptyState.ts"
import { sx } from "../Sx.ts"
import { Toggle } from "../Toggle.ts"
import { color, corner, font, motion, space, stroke, weight } from "../tokens.stylex.ts"
import { coverIds, sceneToSvg, svgDataUrl } from "./Export.ts"
import {
	cardMeta, confirmingOf, emptyNote, fileEntries, FileLibraryLogic, FileLibraryMessage, folderEntries, type LibraryFile, NEW_FOLDER, renamingFolder, shownFiles, TRASH,
} from "./FileLibrary.core.ts"

export { can, cardMeta, emptyNote, fileEntries, FileLibraryEvents, FileLibraryLogic, FileLibraryMessage, FileLibraryProps, folderOf, LibraryFile, LibraryFolder, LibraryRole, shownFiles, TRASH } from "./FileLibrary.core.ts"

const { t } = labels(fileLibraryLabels)

// FileLibrary: a team's canvas files as cards, each drawn from its first page. Search looks through
// every folder; the bar under it opens a folder or the trash, makes a folder, and renames or deletes
// the open one. Each card opens its file and has a menu (rename, duplicate, move, trash; restore or
// delete forever in the trash), trimmed to the file's role. The app owns the files and the open place:
//
//   FileLibrary(h, { props: { label: "Files", files, folders, place: model.folder, now },
//     onEmit: { RequestedOpen: ({ id }) => Msg.Opened({ id }), RequestedPlace: ({ place }) => Msg.Browsed({ place }), … } })

const styles = stylex.create({
	root: { display: "flex", flexDirection: "column", gap: space.md, inlineSize: "100%", minInlineSize: 0 },
	top: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm },
	search: { flexGrow: 1, flexBasis: 220, maxInlineSize: 360, minInlineSize: 0 },
	// the row scrolls sideways, so its places never widen the library: it takes the width it is given
	places: { contain: "inline-size", display: "flex", alignItems: "center", gap: space.xs, overflowX: "auto", scrollbarWidth: "none", marginInline: `calc(-1 * ${space.xs})`, paddingInline: space.xs, paddingBlock: space.xxs },
	// a folder named past a phone's width ends in "…" rather than pushing the others away
	place: { flexShrink: 0, maxInlineSize: "min(16rem, 70vw)" },
	nameField: { inlineSize: 180, flexShrink: 0 },
	// two to a row on a phone, where one fills the screen with a single cover
	grid: {
		display: "grid",
		gap: { default: space.lg, "@media (max-width: 639px)": space.md },
		gridTemplateColumns: { default: "repeat(auto-fill, minmax(min(100%, 220px), 1fr))", "@media (max-width: 639px)": "repeat(auto-fill, minmax(min(100%, 140px), 1fr))" },
		margin: 0,
		padding: 0,
		listStyle: "none",
	},
	cell: { position: "relative", minInlineSize: 0 },
	card: {
		display: "grid",
		gap: space.sm,
		inlineSize: "100%",
		boxSizing: "border-box",
		margin: 0,
		padding: space.xs,
		paddingBlockEnd: space.sm,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.card,
		backgroundColor: color.panel,
		color: color.fg,
		font: "inherit",
		textAlign: "start",
		textDecoration: "none",
	},
	pressable: {
		cursor: "pointer",
		borderColor: { default: color.line, ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.lineStrong } },
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		outlineOffset: stroke.focusGap,
		transform: { default: "none", ":active": `scale(${motion.press})` },
		transitionProperty: "border-color, transform",
		transitionDuration: motion.fast,
	},
	cover: {
		position: "relative",
		display: "grid",
		placeItems: "center",
		aspectRatio: "16 / 10",
		overflow: "hidden",
		borderRadius: `calc(${corner.card} - 4px)`,
		backgroundColor: color.app,
	},
	// an empty file's cover says so, rather than showing a blank page
	blank: { fontSize: font.xs, color: color.muted },
	picture: { position: "absolute", inset: space.md, inlineSize: `calc(100% - 2 * ${space.md})`, blockSize: `calc(100% - 2 * ${space.md})`, objectFit: "contain" },
	text: { display: "grid", gap: space.xxs, minInlineSize: 0, paddingInline: space.xs, paddingInlineEnd: 32 },
	name: { fontSize: font.sm, fontWeight: weight.medium, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	meta: { fontSize: font.xs, color: color.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" },
	more: { position: "absolute", insetBlockEnd: space.xs, insetInlineEnd: space.xs },
	rename: { inlineSize: "100%" },
	trashed: { opacity: 0.72 },
})

/**
 * A name field takes focus with its text selected, so typing replaces it. It waits a frame: a menu
 * that opened it gives focus back to its button as it closes.
 */
const SelectOnMount = /* @__PURE__ */ Mount.make("FileLibrary.SelectOnMount", { args: {} }, (node: HTMLInputElement) =>
	Effect.promise(() => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))).pipe(
		Effect.andThen(Effect.sync(() => {
			node.focus({ preventScroll: true })
			node.select()
		})),
		Effect.as(Component.noop),
	))

// a file's cover redraws only when its layers change
const covers = new WeakMap<ReadonlyArray<unknown>, string | null>()
const coverOf = (file: LibraryFile): string | null => {
	const known = covers.get(file.cover)
	if (known !== undefined) return known
	const look = file.look ?? "design"
	const drawn = sceneToSvg(file.cover, { sketch: look === "board", look, background: null, padding: 0 }, coverIds(file.cover))
	const url = drawn === null ? null : svgDataUrl(drawn.svg)
	covers.set(file.cover, url)
	return url
}

/** The team's canvas files as cards in folders, with search and a trash. */
export const FileLibrary = /* @__PURE__ */ Html.component(FileLibraryLogic).make({
	view: (h, model) => {
		const props = h.props
		const locale = localeOf(h, undefined)
		const files = shownFiles(props, model.query)
		const folder = props.folders.find((f) => f.id === props.place)
		const renaming = renamingFolder(model.naming)
		const nameField = (label: string, key: string, wide = false) =>
			Input(h, { size: "sm", style: wide ? styles.rename : styles.nameField })
				.key(key)
				.attrs({ "aria-label": label })
				.onMount(SelectOnMount())
				.value(model.draft)
				.on("input", ({ value }) => FileLibraryMessage.TypedDraft({ name: value }))
				.on("blur", () => FileLibraryMessage.CommittedDraft())
				.on("keydown", ({ key }) => (key === "Enter" ? FileLibraryMessage.CommittedDraft() : key === "Escape" ? FileLibraryMessage.CancelledDraft() : undefined))
		const place = (id: string | null, name: string) =>
			Toggle(h, { pressed: props.place === id, size: "sm", style: styles.place })
				.key(id ?? "all")
				.attrs({ "data-place": id ?? "" })
				.on("click", FileLibraryMessage.PickedPlace({ place: id }))
				.children(name)
		const places = h.div.attrs({ role: "toolbar", "aria-label": t(h, "fileLibrary.folders"), ...sx(styles.places) }).children(
			place(null, props.allLabel ?? t(h, "fileLibrary.allFiles")),
			...props.folders.map((f) => (renaming === f.id ? nameField(t(h, "fileLibrary.folderName"), `rename-${f.id}`) : place(f.id, f.name))),
			place(TRASH, t(h, "fileLibrary.trash")),
			model.naming === NEW_FOLDER
				? nameField(t(h, "fileLibrary.folderName"), "new-folder")
				: Button(h, { size: "sm", emphasis: "ghost", style: styles.place }).key("new-folder").on("click", FileLibraryMessage.PressedNewFolder()).children(`+ ${t(h, "fileLibrary.newFolder")}`),
			folder !== undefined && renaming === null &&
				Menu(h, {
					key: "folder-menu",
					props: { label: t(h, "fileLibrary.folderActions"), entries: folderEntries(h), iconOnly: true, emphasis: "ghost", size: "sm" },
					onEmit: { RequestedPick: ({ value }) => FileLibraryMessage.PickedFolderAction({ value }), RequestedToggle: () => undefined, RequestedPickRadio: () => undefined },
				}),
		)
		const card = (file: LibraryFile) => {
			const cover = coverOf(file)
			const edited = relativeTime(file.edited, props.now, { locale })
			const meta = cardMeta(h, file, edited, props)
			const picture = h.span.attrs({ "aria-hidden": "true", ...sx(styles.cover) }).children(
				cover === null ? h.span.attrs(sx(styles.blank)).children(t(h, "fileLibrary.empty")) : h.img.attrs({ src: cover, alt: "", loading: "lazy", decoding: "async", ...sx(styles.picture) }),
			)
			const text = h.span.attrs(sx(styles.text)).children(
				model.naming === file.id
					? nameField(t(h, "fileLibrary.fileName"), `rename-${file.id}`, true)
					: h.span.attrs({ dir: "auto", title: file.name, ...sx(styles.name) }).children(file.name),
				// a space between the two lines, so their words read apart; the grid draws none
				" ",
				h.span.attrs({ ...sx(styles.meta) }).children(meta),
			)
			const entries = fileEntries(h, file, props.folders)
			const body = file.trashed || model.naming === file.id
				? h.div.attrs({ "data-file": file.id, ...sx(styles.card, file.trashed && styles.trashed) }).children(picture, text)
				: h.button
					.attrs({ type: "button", "data-file": file.id, "aria-label": `${file.name}, ${meta}`, ...sx(styles.card, styles.pressable) })
					.on("click", FileLibraryMessage.PressedFile({ id: file.id }))
					.children(picture, text)
			return h.li.key(file.id).attrs(sx(styles.cell)).children(
				body,
				entries.length > 0 &&
					h.div.attrs(sx(styles.more)).children(
						Menu(h, {
							key: `menu-${file.id}`,
							props: { label: t(h, "fileLibrary.actionsFor", { name: file.name }), entries, iconOnly: true, emphasis: "ghost", size: "xs", align: "end", title: file.name },
							onEmit: {
								RequestedPick: ({ value }) => FileLibraryMessage.PickedFileAction({ id: file.id, value }),
								RequestedToggle: () => undefined,
								RequestedPickRadio: ({ value }) => FileLibraryMessage.PickedMoveTo({ id: file.id, folder: value }),
							},
						}),
					),
			)
		}
		const empty = emptyNote(h, props.place, model.query)
		const pending = confirmingOf(props, model.confirming)
		return h.section.attrs({ "aria-label": props.label, ...sx(styles.root) }).children(
			h.div.attrs(sx(styles.top)).children(
				Input(h, { size: "sm", style: styles.search })
					.attrs({ type: "search", "aria-label": props.searchLabel ?? t(h, "fileLibrary.search"), placeholder: props.searchLabel ?? t(h, "fileLibrary.search") })
					.value(model.query)
					.on("input", ({ value }) => FileLibraryMessage.TypedQuery({ query: value }))
					.on("keydown", ({ key }) => (key === "Escape" && model.query !== "" ? FileLibraryMessage.TypedQuery({ query: "" }) : undefined)),
				props.place !== TRASH &&
					Button(h, { tone: "primary", size: "sm" })
						.attrs({ "aria-busy": props.creating === true ? "true" : "false" })
						.disabled(props.creating === true)
						.on("click", FileLibraryMessage.PressedNewFile())
						.children(props.creating === true ? t(h, "fileLibrary.creating") : props.newLabel ?? t(h, "fileLibrary.newFile")),
			),
			places,
			files.length === 0
				? EmptyState(h, { headingLevel: 2, title: empty.title, hint: empty.hint })
				: h.ul.attrs({ "aria-label": folder?.name ?? (props.place === TRASH ? t(h, "fileLibrary.trash") : props.label), ...sx(styles.grid) }).children(...files.map(card)),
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
