import * as Native from "@effect/ui-native/Native"
import { UiSchema } from "effect/ui"
import { Schema } from "effect"
import { formatBytes } from "../../../../domain/Upload.ts"
import { formatTime } from "../../../../domain/Time.ts"
import { localeSource } from "../../../../locale/key.ts"
import { localeRead } from "../../../../locale/labels.ts"
import { Chip, ChipList } from "../../../../native/Chip.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { Lightbox } from "../../../../native/Lightbox.ts"
import { RowSeparator } from "../../../../native/Separator.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { anyFile, fileKind, FileFilter, FileKind, filterFiles, imageItems, kindChoices, kindLabels, noFilesText, sharedFiles, sharerChoices } from "../../domain/Files.ts"
import { GetConversation } from "../../queries/GetConversation.ts"
import { ReloadChat } from "../../queries/ReloadChat.ts"
import { Loaded } from "../Loaded.ts"

// A conversation's files on a phone: the browser's Files tab, over the same rules. Chips narrow by
// kind and by who shared; images open full screen, the rest list with who sent them and when.

const FilesScreenMessage = UiSchema.TaggedEnum({
	PickedKind: { kind: Schema.NullOr(FileKind) },
	PickedSharer: { from: Schema.NullOr(Schema.String) },
	PressedRetry: {},
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.panel },
	body: { padding: t.space.lg, gap: t.space.lg },
	heading: { ...t.type.meta, fontWeight: t.weight.semibold, color: t.color.muted },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, paddingVertical: t.space.sm },
	tile: { width: 36, height: 36, borderRadius: t.corner.control, backgroundColor: t.color.hover, alignItems: "center", justifyContent: "center" },
	tileText: { ...t.type.meta, fontWeight: t.weight.semibold, color: t.color.muted },
	text: { flex: 1, minWidth: 0, gap: t.space.xxs },
	name: { ...t.type.body, color: t.color.fg },
	meta: { ...t.type.meta, color: t.color.faint },
	empty: { ...t.type.body, color: t.color.muted },
} as const))

const extension = (name: string) => /\.([a-z0-9]+)$/iu.exec(name)?.[1]?.toUpperCase() ?? ""

export const FilesScreen = Native.component({
	name: "FilesScreen",
	props: Schema.Struct({ id: Schema.String }),
	model: FileFilter,
	message: FilesScreenMessage,
	reads: { theme: themeSource, locale: localeSource },
	queries: { detail: { query: GetConversation, args: ($) => ({ id: $.props.id, limit: 60 }) } },
}).make({
	init: () => anyFile,
	update: {
		PickedKind: ($, { kind }) => $.evolve({ kind: () => kind }),
		PickedSharer: ($, { from }) => $.evolve({ from: () => from }),
		PressedRetry: ($) => $.run(ReloadChat.make()),
	},
	view: (h, filter) => {
		const s = styles(themeOf(h))
		return h.scroll.style(s.screen).contentContainerStyle(s.body).prop("testID", "files").children(Loaded(h, h.queries.detail, {
			label: "Loading files",
			failed: "Couldn't load the files.",
			retry: FilesScreenMessage.PressedRetry(),
			ready: (detail) => {
				const all = sharedFiles(detail.messages)
				if (all.length === 0) return EmptyState(h, { title: "No files yet", hint: "Files people share here show up in this list.", density: "compact" })
				const shown = filterFiles(all, filter)
				const images = imageItems(shown)
				const rest = shown.filter((f) => fileKind(f.file) !== "images" || f.file.href === undefined)
				const sharers = sharerChoices(all)
				return h.view.style({ gap: themeOf(h).space.lg }).children(
					ChipList(h, { label: "Kind", testID: "file-kinds" }, [
						Chip(h, { label: `All · ${filterFiles(all, { ...filter, kind: null }).length}`, selected: filter.kind === null, onPress: FilesScreenMessage.PickedKind({ kind: null }) }).key("all"),
						...kindChoices(all, filter).map((c) =>
							Chip(h, { label: `${c.label} · ${c.count}`, selected: filter.kind === c.kind, onPress: FilesScreenMessage.PickedKind({ kind: filter.kind === c.kind ? null : c.kind }) }).key(c.kind)),
					]),
					sharers.length > 1 && ChipList(h, { label: "Shared by", testID: "file-sharers" }, [
						Chip(h, { label: "Anyone", selected: filter.from === null, onPress: FilesScreenMessage.PickedSharer({ from: null }) }).key("anyone"),
						...sharers.map(({ actor }) =>
							Chip(h, { label: actor.name, selected: filter.from === actor.id, onPress: FilesScreenMessage.PickedSharer({ from: filter.from === actor.id ? null : actor.id }) }).key(actor.id)),
					]),
					shown.length === 0 && h.text.style(s.empty).prop("role", "alert").children(noFilesText(filter, all)),
					images.length > 0 && h.view.key("images").style({ gap: themeOf(h).space.sm }).children(
						h.text.style(s.heading).prop("role", "heading").children(kindLabels.images),
						Lightbox(h, { key: `images:${filter.kind ?? ""}:${filter.from ?? ""}`, props: { label: "Images shared here", items: images, columns: 2, id: "channel-files" } }),
					),
					rest.length > 0 && h.view.key("files").children(
						images.length > 0 && h.text.style(s.heading).prop("role", "heading").children("Files"),
						...rest.map((f, i) => h.view.key(`${f.message}:${f.file.id}`).style(s.row).prop("accessible", true)
							.prop("accessibilityLabel", `${f.file.name}, shared by ${f.actor.name}`)
							.children(
								h.view.style(s.tile).children(h.text.style(s.tileText).children(extension(f.file.name).slice(0, 4) || "FILE")),
								h.view.style(s.text).children(
									h.text.style(s.name).prop("numberOfLines", 1).prop("ellipsizeMode", "middle").children(f.file.name),
									h.text.style(s.meta).prop("numberOfLines", 1).children([
										f.file.size === undefined ? null : formatBytes(f.file.size, localeRead(h)?.locale),
										f.actor.name,
										formatTime(f.at, { locale: localeRead(h)?.locale ?? "en-US" }, { month: "short", day: "numeric" }),
									].filter((p) => p !== null).join(" · ")),
								),
								i < rest.length - 1 && RowSeparator(h, { inset: 36 + themeOf(h).space.md }),
							)),
					),
				)
			},
		}))
	},
})
