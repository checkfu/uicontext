import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Breadcrumbs } from "../../../../src/Breadcrumbs.ts"
import { movePage, PageSection, PageTree, reverseMove, trailOf, TreePage } from "../../../../src/PageTree.ts"
import { sx } from "../../../../src/Sx.ts"
import { Toaster } from "../../../../src/Toast.ts"
import { color, font, space, tracking } from "../../../../src/tokens.stylex.ts"
import { only } from "../../../../src/Emit.ts"

// A workspace's pages beside the page that's open. The breadcrumbs come from the same pages with
// `trailOf`, so moving or renaming a page in the tree moves its trail too. Drag a row onto another,
// or press Alt with the arrow keys, F2 to rename and Shift+F10 for a row's menu. A move shows a toast
// with Undo, and Mod+Z on a row takes it back.

const styles = stylex.create({
	frame: { display: "grid", gridTemplateColumns: { default: "15rem minmax(0, 1fr)", "@media (max-width: 639px)": "minmax(0, 1fr)" }, gap: space.xl, inlineSize: "100%" },
	side: { minInlineSize: 0 },
	page: { display: "flex", flexDirection: "column", gap: space.lg, minInlineSize: 0 },
	title: { margin: 0, fontSize: font.xxl, fontWeight: 650, letterSpacing: tracking.display, color: color.fg },
	hint: { margin: 0, color: color.muted, fontSize: font.sm },
})

const seed: ReadonlyArray<TreePage> = [
	{ id: "product", title: "Product", icon: "📘", section: "workspace" },
	{ id: "spec", title: "Shared docs spec", icon: "📝", parent: "product" },
	{ id: "research", title: "Research notes", icon: "🧪", parent: "product" },
	{ id: "fieldwork", title: "Interview: Fieldwork", icon: "🎙️", parent: "research" },
	{ id: "eng", title: "Engineering", icon: "🛠️", section: "workspace" },
	{ id: "release", title: "Release checklist", icon: "✅", parent: "eng" },
	{ id: "weekly", title: "Weekly notes", icon: "🌱", section: "private" },
]

const Message = UiSchema.TaggedEnum({
	OpenedPage: { page: Schema.String },
	CreatedPage: { parent: Schema.NullOr(Schema.String), section: PageSection },
	RenamedPage: { page: Schema.String, title: Schema.String },
	MovedPage: { page: Schema.String, parent: Schema.NullOr(Schema.String), section: PageSection, before: Schema.NullOr(Schema.String) },
	FavoritedPage: { page: Schema.String, favorite: Schema.Boolean },
	TrashedPage: { page: Schema.String },
	ClickedUndoMove: { page: Schema.String },
})

const Placement = Schema.Struct({ page: Schema.String, parent: Schema.NullOr(Schema.String), section: PageSection, before: Schema.NullOr(Schema.String) })

export const WorkspacePages = Html.component({
	name: "WorkspacePages",
	// `placed`: where each moved page was, so the toast's Undo can put it back
	model: Schema.Struct({ pages: Schema.Array(TreePage), favorites: Schema.Array(Schema.String), current: Schema.String, next: Schema.Number, placed: Schema.Array(Placement) }),
	message: Message,
}).make({
	init: () => ({ pages: seed, favorites: ["spec"], current: "fieldwork", next: 1, placed: [] }),
	update: {
		OpenedPage: ($, { page }) => $.evolve({ current: page }),
		CreatedPage: ($, { parent, section }) => {
			const id = `new-${$.model.next}`
			const page: TreePage = parent === null ? { id, title: "", section } : { id, title: "", parent }
			return $.evolve({ pages: (p) => [...p, page], current: id, next: (n) => n + 1 })
		},
		RenamedPage: ($, { page, title }) => $.evolve({ pages: (p) => p.map((x) => (x.id === page ? { ...x, title } : x)) }),
		MovedPage: ($, move) =>
			$.evolve({
				placed: (placed) => [...placed.filter((m) => m.page !== move.page), reverseMove($.model.pages, move.page)].slice(-20),
				pages: (p) => movePage(p, move),
			}),
		ClickedUndoMove: ($, { page }) => {
			const back = $.model.placed.find((m) => m.page === page)
			return back === undefined
				? $.model
				: $.evolve({ pages: (p) => movePage(p, back), placed: (placed) => placed.filter((m) => m.page !== page) })
		},
		FavoritedPage: ($, { page, favorite }) => $.evolve({ favorites: (f) => (favorite ? [...f, page] : f.filter((x) => x !== page)) }),
		TrashedPage: ($, { page }) => $.evolve({ pages: (p) => p.filter((x) => x.id !== page && x.parent !== page) }),
	},
	view: (h, { pages, favorites, current }) => {
		const page = pages.find((p) => p.id === current)
		return Toaster(h, {
			action: (toast) =>
				toast.id.startsWith("moved:") ? { label: "Undo", message: Message.ClickedUndoMove({ page: toast.id.slice("moved:".length) }) } : undefined,
			children: [h.div.attrs(sx(styles.frame)).children(
			h.nav.attrs({ "aria-label": "Pages", ...sx(styles.side) }).children(
				PageTree(h, {
					props: { label: "Pages", pages, favorites, current, undoToast: true },
					onEmit: only({
						RequestedOpen: ({ page }) => Message.OpenedPage({ page }),
						RequestedCreate: ({ parent, section }) => Message.CreatedPage({ parent, section }),
						RequestedRename: ({ page, title }) => Message.RenamedPage({ page, title }),
						RequestedMove: (move) => Message.MovedPage(move),
						RequestedFavorite: ({ page, favorite }) => Message.FavoritedPage({ page, favorite }),
						RequestedDelete: ({ page }) => Message.TrashedPage({ page }),
					}),
				}),
			),
			h.div.attrs(sx(styles.page)).children(
				Breadcrumbs(h, {
					props: { trail: trailOf(pages, current) },
					onEmit: { RequestedOpen: ({ id }) => Message.OpenedPage({ page: id }) },
				}),
				h.h2.attrs(sx(styles.title)).children(`${page?.icon ?? "📄"} ${page?.title || "Untitled"}`),
				h.p.attrs(sx(styles.hint)).children("Move this page in the tree and its trail follows."),
			),
			)],
		})
	},
})

export const example = { title: "With breadcrumbs", uses: "breadcrumbs" }
