import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { ChannelMessage } from "../../../Channel.core.ts"
import { Chip, ChipList } from "../../../Chip.ts"
import { formatTime } from "../../../domain/Time.ts"
import { Lightbox } from "../../../Lightbox.ts"
import { localeOf, localeSource } from "../../../Locale.ts"
import { AttachmentCards } from "../../../MessageCards.ts"
import { liveRegion, sx } from "../../../Sx.ts"
import { color, font, space, weight } from "../../../tokens.stylex.ts"
import { anyFile, fileKind, FileFilter, FileKind, filterFiles, imageItems, kindChoices, noFilesText, sharedFiles, sharerChoices } from "../domain/Files.ts"

// A conversation's Files tab: everything shared in it, newest first. Chips narrow it by kind and by
// who shared it; images sit in a grid that opens full size, the rest list with who sent them and when.

const ChannelFilesMessage = UiSchema.TaggedEnum({
	PickedKind: { kind: Schema.NullOr(FileKind) },
	PickedSharer: { from: Schema.NullOr(Schema.String) },
})

const styles = stylex.create({
	root: { display: "grid", gap: space.lg, alignContent: "start" },
	filters: { display: "grid", gap: space.sm },
	heading: { margin: 0, fontSize: font.sm, fontWeight: weight.semibold, color: color.muted },
	section: { display: "grid", gap: space.sm },
	rows: { display: "grid", gap: space.md, margin: 0, padding: 0, listStyle: "none" },
	row: { display: "grid", gap: space.xs },
	meta: { margin: 0, fontSize: font.xs, color: color.faint },
	empty: { margin: 0, color: color.muted, fontSize: font.sm },
})

export const ChannelFiles = Html.component({
	name: "ChannelFiles",
	props: Schema.Struct({ messages: Schema.Array(ChannelMessage) }),
	model: FileFilter,
	message: ChannelFilesMessage,
	reads: { locale: localeSource },
}).make({
	init: () => anyFile,
	update: {
		PickedKind: ($, { kind }) => $.evolve({ kind: () => kind }),
		PickedSharer: ($, { from }) => $.evolve({ from: () => from }),
	},
	view: (h, filter) => {
		const all = sharedFiles(h.props.messages)
		if (all.length === 0) return h.p.attrs(sx(styles.empty)).children(noFilesText(anyFile, all))
		const shown = filterFiles(all, filter)
		const images = imageItems(shown)
		const rest = shown.filter((f) => fileKind(f.file) !== "images" || f.file.href === undefined)
		const locale = localeOf(h, undefined) ?? "en-US"
		const sharers = sharerChoices(all)
		return h.div.attrs(sx(styles.root)).children(
			h.div.attrs(sx(styles.filters)).children(
				ChipList(h, { label: "Kind" }, [
					Chip(h, { label: `All · ${filterFiles(all, { ...filter, kind: null }).length}`, selected: filter.kind === null, onPress: ChannelFilesMessage.PickedKind({ kind: null }) }),
					...kindChoices(all, filter).map((c) =>
						Chip(h, { label: `${c.label} · ${c.count}`, selected: filter.kind === c.kind, onPress: ChannelFilesMessage.PickedKind({ kind: filter.kind === c.kind ? null : c.kind }) })),
				]),
				sharers.length > 1 && ChipList(h, { label: "Shared by" }, [
					Chip(h, { label: "Anyone", selected: filter.from === null, onPress: ChannelFilesMessage.PickedSharer({ from: null }) }),
					...sharers.map(({ actor }) =>
						Chip(h, { label: actor.name, selected: filter.from === actor.id, onPress: ChannelFilesMessage.PickedSharer({ from: filter.from === actor.id ? null : actor.id }) })),
				]),
			),
			h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.empty) }).children(shown.length === 0 ? noFilesText(filter, all) : null),
			images.length > 0 && h.section.key("images").attrs({ "aria-label": "Images", ...sx(styles.section) }).children(
				h.h3.attrs(sx(styles.heading)).children("Images"),
				Lightbox(h, { key: `images:${filter.kind ?? ""}:${filter.from ?? ""}`, props: { label: "Images shared here", items: images, columns: 4, id: "channel-files" } }),
			),
			rest.length > 0 && h.section.key("files").attrs({ "aria-label": "Files", ...sx(styles.section) }).children(
				images.length > 0 && h.h3.attrs(sx(styles.heading)).children("Files"),
				h.ul.attrs(sx(styles.rows)).children(...rest.map((f) => h.li.key(`${f.message}:${f.file.id}`).attrs(sx(styles.row)).children(
					AttachmentCards(h, [f.file]),
					h.p.attrs(sx(styles.meta)).children(`${f.actor.name} · ${formatTime(f.at, { locale }, { month: "short", day: "numeric" })}`),
				))),
			),
		)
	},
})
