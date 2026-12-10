import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { a11yState } from "../../../../native/AccessibilityState.ts"
import { Button } from "../../../../native/Button.ts"
import { Icon, PathIcon } from "../../../../native/Icon.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { themed, themeOf, themeSource, pressFeedback } from "../../../../native/Theme.ts"
import { GetFile } from "../../queries/GetFile.ts"
import { DesignRoute } from "../../routes.ts"
import { SavePageList } from "../commands.ts"

// The file's pages on a phone: a button in the top bar opens them in a sheet. Tap a page to open
// it, long-press it to rename it, and move it up or down the list, a finger's way to reorder.

const up = "M12 19V5m-6 6 6-6 6 6"
const down = "M12 5v14m6-6-6 6-6-6"

const Entry = Schema.Struct({ id: Schema.String, name: Schema.String })

const PagesMessage = UiSchema.TaggedEnum({
	ChangedOpen: { open: Schema.Boolean },
	Picked: { id: Schema.String },
	StartedRename: { id: Schema.String },
	TypedName: { name: Schema.String },
	FinishedRename: {},
	Moved: { id: Schema.String, by: Schema.Number },
	Saved: {},
})

const PagesModel = Schema.Struct({
	open: Schema.Boolean,
	renaming: Schema.NullOr(Entry),
	/** the list as edited here, until the file comes back with it */
	edited: Schema.NullOr(Schema.Array(Entry)),
})

const styles = themed((t) => ({
	list: { gap: t.space.xxs },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.xs, minHeight: t.density.control, paddingStart: t.space.sm, paddingEnd: t.space.xs, borderRadius: t.corner.control },
	current: { backgroundColor: t.color.selected },
	pressed: { backgroundColor: t.color.hover },
	name: { ...t.type.body, flex: 1, color: t.color.fg },
	input: { ...t.type.body, flex: 1, color: t.color.fg, paddingVertical: t.space.xxs, paddingHorizontal: t.space.xs, borderRadius: t.corner.control, borderWidth: t.stroke.hairline, borderColor: t.color.info, backgroundColor: t.color.panel },
	button: { width: t.density.chip + t.space.lg, height: t.density.chip + t.space.lg, alignItems: "center", justifyContent: "center", borderRadius: t.corner.control },
	hint: { ...t.type.meta, color: t.color.faint, paddingTop: t.space.sm },
} as const))

export const PagesSheet = Native.component({
	name: "DesignPages",
	props: Schema.Struct({ file: Schema.String, current: Schema.String, now: Schema.String }),
	model: PagesModel,
	message: PagesMessage,
	reads: { theme: themeSource },
	queries: { file: { query: GetFile, args: ({ props }) => ({ id: props.file }) } },
}).make({
	init: () => ({ open: false, renaming: null, edited: null }),
	update: {
		ChangedOpen: ($, { open }) => $.evolve({ open, renaming: null }),
		Picked: ($, { id }) => $.evolve({ open: false }).run(Router.replace(DesignRoute, DesignRoute.Page({ params: { file: $.props.file, page: id } })).pipe(Command.asNoop)),
		StartedRename: ($, { id }) => {
			const page = listOf($.model.edited, AsyncResult.getOrElse($.queries.file, () => undefined)).find((p) => p.id === id)
			return page === undefined ? $.model : $.evolve({ renaming: page })
		},
		TypedName: ($, { name }) => $.evolve({ renaming: (r) => (r === null ? r : { ...r, name }) }),
		FinishedRename: ($) => {
			const r = $.model.renaming
			const list = listOf($.model.edited, AsyncResult.getOrElse($.queries.file, () => undefined))
			const name = r?.name.trim() ?? ""
			if (r === null || name === "" || list.find((p) => p.id === r.id)?.name === name) return $.evolve({ renaming: null })
			const edited = list.map((p) => (p.id === r.id ? { ...p, name } : p))
			return $.evolve({ edited, renaming: null }).run(saveList($.props.file, edited, $.props.now))
		},
		Moved: ($, { id, by }) => {
			const list = listOf($.model.edited, AsyncResult.getOrElse($.queries.file, () => undefined))
			const from = list.findIndex((p) => p.id === id)
			const to = from + by
			if (from < 0 || to < 0 || to >= list.length) return $.model
			// a page swaps places with its neighbour
			const edited = list.map((p, i) => (i === from ? list[to]! : i === to ? list[from]! : p))
			return $.evolve({ edited }).run(saveList($.props.file, edited, $.props.now))
		},
		Saved: ($) => $.evolve({ edited: null }),
	},
	view: (h, model) => {
		const theme = themeOf(h)
		const s = styles(theme)
		const pages = listOf(model.edited, AsyncResult.getOrElse(h.queries.file, () => undefined))
		const move = (id: string, name: string, by: number, disabled: boolean) =>
			Pressable(h, { onPress: PagesMessage.Moved({ id, by }), props: { disabled, ...pressFeedback(s.pressed) } })
				.key(by < 0 ? "up" : "down")
				.style({ ...s.button, opacity: disabled ? 0.35 : 1 })
				.prop("role", "button")
				.prop("accessibilityLabel", `Move ${name} ${by < 0 ? "up" : "down"}`)
				.prop("accessibilityState", a11yState({ disabled }))
				.children(PathIcon(h, by < 0 ? up : down, { size: 16, color: theme.color.muted }))
		const rows = pages.map((page, i) => {
			const renaming = model.renaming?.id === page.id
			const name = renaming
				? h.input
					.key("name")
					.style(s.input)
					.value(model.renaming!.name)
					.prop("autoFocus", true)
					.prop("selectTextOnFocus", true)
					.prop("returnKeyType", "done")
					.prop("accessibilityLabel", "Page name")
					.prop("testID", `page-name-${page.id}`)
					.on("input", ({ value }) => PagesMessage.TypedName({ name: value }))
					.on("submit", PagesMessage.FinishedRename())
					.on("blur", PagesMessage.FinishedRename())
				: h.text.key("name").style(s.name).prop("numberOfLines", 1).children(page.name)
			const current = page.id === h.props.current
			return Pressable(h, { onPress: PagesMessage.Picked({ id: page.id }), onLongPress: PagesMessage.StartedRename({ id: page.id }), props: { ...pressFeedback(s.pressed) } })
				.key(page.id)
				.style({ ...s.row, ...(current ? s.current : {}) })
				.prop("role", "button")
				.prop("accessibilityLabel", page.name)
				.prop("accessibilityHint", "Long-press to rename")
				.prop("accessibilityState", a11yState({ selected: current }))
				.prop("testID", `page-${page.id}`)
				.children(
					Icon(h, "doc", 16),
					name,
					!renaming && move(page.id, page.name, -1, i === 0),
					!renaming && move(page.id, page.name, 1, i === pages.length - 1),
				)
		})
		return h.view.children(
			Button(h, { label: "Pages", emphasis: "ghost", size: "sm", onPress: PagesMessage.ChangedOpen({ open: true }) }),
			Sheet(h, {
				key: "pages",
				open: model.open,
				title: "Pages",
				onOpenChange: (open) => PagesMessage.ChangedOpen({ open }),
				children: h.scroll.keyboardShouldPersistTaps("handled").children(
					h.view.style(s.list).prop("role", "list").prop("accessibilityLabel", "Pages").children(...rows),
					h.text.style(s.hint).children("Long-press a page to rename it."),
				),
			}),
		)
	},
})

type Entry = typeof Entry.Type

/** The pages in their order: as edited here, else as the file has them. */
const listOf = (edited: ReadonlyArray<Entry> | null, file: { readonly pages: ReadonlyArray<Entry> } | undefined): ReadonlyArray<Entry> =>
	edited ?? file?.pages.map((p) => ({ id: p.id, name: p.name })) ?? []

/** Writes the list; the file, once saved, takes over from the edited copy. */
const saveList = (file: string, pages: ReadonlyArray<Entry>, at: string) =>
	SavePageList.make({ file, pages, at }).pipe(Command.match({ onSuccess: () => PagesMessage.Saved(), onFailure: () => PagesMessage.Saved() }))
