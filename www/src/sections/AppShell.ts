import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema } from "effect"
import { Button } from "../../../src/Button.ts"
import { Nav, type NavItem, type NavSection } from "../../../src/Nav.ts"
import { AccountMenu } from "../../../src/AccountMenu.ts"
import { AppShell } from "../../../src/AppShell.ts"
import { sx, liveRegion } from "../../../src/Sx.ts"
import { color, corner, font, leading, motion, space } from "../../../src/tokens.stylex.ts"
import { gallery, Section } from "../Section.ts"
import { only } from "../../../src/Emit.ts"

// App Shell and Sidebar together: a workspace frame with sections, a team tree, lazily loaded pages,
// item actions, drag to move, and an end panel. "Narrow" squeezes the frame to show the drawer.

const Message = UiSchema.TaggedEnum({
	OpenedItem: { id: Schema.String },
	ExpandedItem: { id: Schema.String },
	CompletedLoadPages: {},
	RequestedNavAction: { id: Schema.String, action: Schema.String },
	RequestedNavMove: {
		id: Schema.String,
		into: Schema.NullOr(Schema.String),
		before: Schema.optional(Schema.NullOr(Schema.String)),
	},
	RequestedNavAdd: { section: Schema.String },
	ClickedPanel: {},
	ClosedPanel: {},
	ToggledNarrow: {},
})

const styles = stylex.create({
	box: {
		height: 520,
		overflow: "hidden",
		borderRadius: corner.card,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		// eslint-disable-next-line no-restricted-syntax -- the demo's point is watching the shell reflow to a phone's width, so the width itself moves
		transitionProperty: "width",
		transitionDuration: motion.move,
		transitionTimingFunction: motion.easeInOut,
		width: "100%",
	},
	narrow: { width: 400 },
	workspace: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		height: 44,
		paddingInline: space.sm,
		paddingInlineEnd: 44,
	},
	navBox: { paddingInline: space.md, paddingBottom: space.lg },
	header: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		height: 44,
		flexShrink: 0,
		paddingInline: space.xl,
		borderBottomWidth: 1,
		borderBottomStyle: "solid",
		borderBottomColor: color.line,
	},
	title: { flexGrow: 1, margin: 0, fontSize: font.base, fontWeight: 500 },
	body: { padding: space.xl, color: color.muted, lineHeight: leading.prose },
	panel: { paddingInline: space.xl, color: color.muted, lineHeight: leading.prose },
})

const pageChildren: ReadonlyArray<NavItem> = [
	{ id: "p-roadmap", label: "Roadmap", href: "#p-roadmap", parent: "p-handbook", movable: true, accepts: true },
	{
		id: "p-onboarding",
		label: "Onboarding",
		href: "#p-onboarding",
		parent: "p-handbook",
		movable: true,
		accepts: true,
	},
]

const LoadPages = Command.make("LoadPages", {}, () =>
	Effect.sleep("700 millis").pipe(Effect.as(Message.CompletedLoadPages())),
)

type Model = {
	readonly current: string
	readonly pagesLoaded: boolean
	readonly pagesLoading: boolean
	readonly moved: Readonly<Record<string, string | null>>
	/** the order of Pages and of Favorites, as the person put them */
	readonly order: ReadonlyArray<string>
	readonly panel: boolean
	readonly narrow: boolean
	readonly note: string | null
}

const sectionsOf = (model: Model): ReadonlyArray<NavSection> => {
	const pages: ReadonlyArray<NavItem> = [
		{
			id: "p-handbook",
			label: "Handbook",
			href: "#p-handbook",
			hasChildren: true,
			loading: model.pagesLoading,
			movable: true,
			accepts: true,
			actions: [
				{ id: "rename", label: "Rename" },
				{ id: "duplicate", label: "Duplicate" },
				{ id: "trash", label: "Move to trash", consequential: true },
			],
		},
		{ id: "p-notes", label: "Meeting notes", href: "#p-notes", movable: true, accepts: true },
		...(model.pagesLoaded ? pageChildren : []),
	]
		.map((item) => {
			const parent = model.moved[item.id]
			if (parent === undefined) return item
			const { parent: _old, ...rest } = item
			return parent === null ? rest : { ...rest, parent }
		})
		.toSorted((a, b) => model.order.indexOf(a.id) - model.order.indexOf(b.id))
	// Handbook placed again in Favorites: its own placement ids, its link names the page, and its
	// children load for that link
	const favorites: ReadonlyArray<NavItem> = [
		{
			id: "f-handbook",
			link: "p-handbook",
			label: "Handbook",
			href: "#p-handbook",
			hasChildren: true,
			loading: model.pagesLoading,
			movable: true,
		},
		{ id: "f-cycle", label: "Current cycle", href: "#f-cycle", movable: true },
		...(model.pagesLoaded
			? pageChildren.map((child) => ({
					id: `f-handbook/${child.id}`,
					link: child.id,
					label: child.label,
					href: child.href,
					parent: "f-handbook",
				}))
			: []),
	].toSorted((a, b) => model.order.indexOf(a.id) - model.order.indexOf(b.id))
	return [
		{
			id: "top",
			items: [
				{ id: "inbox", label: "Inbox", href: "#inbox", count: 3, countLabel: "unread", attention: true },
				{ id: "mine", label: "My issues", href: "#mine" },
			],
		},
		{ id: "favorites", title: "Favorites", reorderable: true, items: favorites },
		{
			id: "teams",
			title: "Your teams",
			add: "New team",
			items: [
				{
					id: "eng",
					label: "Engineering",
					href: "#eng",
					glyph: { _tag: "Swatch", color: "#5e6ad2" },
					actions: [
						{ id: "settings", label: "Team settings" },
						{ id: "leave", label: "Leave team", consequential: true },
						{ id: "archive", label: "Archive team", disabled: "Only admins can archive a team." },
					],
				},
				{ id: "eng-issues", label: "Issues", href: "#eng-issues", parent: "eng", count: 12 },
				{ id: "eng-cycles", label: "Cycles", href: "#eng-cycles", parent: "eng" },
				{ id: "eng-web", label: "Web", href: "#eng-web", parent: "eng", glyph: { _tag: "Swatch", color: "#26b5ce" } },
				{ id: "eng-web-issues", label: "Issues", href: "#eng-web-issues", parent: "eng-web" },
				{
					id: "design",
					label: "Design",
					href: "#design",
					glyph: { _tag: "Swatch", color: "#f2994a" },
					badge: "Private",
				},
				{
					id: "ops",
					label: "Operations",
					href: "#ops",
					glyph: { _tag: "Swatch", color: "#95a2b3" },
					muted: true,
					badge: "Archived",
				},
			],
		},
		{
			id: "pages",
			title: "Pages",
			add: "New page",
			accepts: true,
			reorderable: true,
			empty: "No pages yet",
			items: pages,
		},
	]
}

/** The label of an item's action, as its menu shows it: "Move to trash". */
const actionLabelOf = (model: Model, id: string, action: string) =>
	sectionsOf(model)
		.flatMap((s) => s.items)
		.find((i) => i.id === id)?.actions?.find((a) => a.id === action)?.label ?? action

const labelOf = (model: Model, id: string) =>
	sectionsOf(model)
		.flatMap((s) => s.items)
		.find((i) => i.id === id)?.label ?? id

export const AppShellSection = Html.component({
	name: "AppShellSection",
	props: Schema.Struct({ example: Schema.String }),
	model: Schema.Struct({
		current: Schema.String,
		pagesLoaded: Schema.Boolean,
		pagesLoading: Schema.Boolean,
		moved: Schema.Record(Schema.String, Schema.NullOr(Schema.String)),
		order: Schema.Array(Schema.String),
		panel: Schema.Boolean,
		narrow: Schema.Boolean,
		note: Schema.NullOr(Schema.String),
	}),
	message: Message,
}).make({
	init: () => ({
		current: "eng-issues",
		pagesLoaded: false,
		pagesLoading: false,
		moved: {},
		order: ["f-handbook", "f-cycle", "p-handbook", "p-notes", "p-roadmap", "p-onboarding"],
		panel: false,
		narrow: false,
		note: null,
	}),
	update: {
		OpenedItem: ($, { id }) => $.evolve({ current: id }),
		ExpandedItem: ($, { id }) =>
			id === "p-handbook" && !$.model.pagesLoaded && !$.model.pagesLoading
				? $.evolve({ pagesLoading: true }).run(LoadPages.make({}))
				: $.model,
		CompletedLoadPages: ($) => $.evolve({ pagesLoaded: true, pagesLoading: false }),
		RequestedNavAction: ($, { id, action }) => $.evolve({ note: `${actionLabelOf($.model, id, action)}: ${labelOf($.model, id)}. The app would do it now.` }),
		RequestedNavMove: ($, { id, into, before }) =>
			into === "p-notes" && id === "p-handbook"
				? $.evolve({ note: "Handbook can't go inside Meeting notes." })
				: $.evolve({
						moved: (moved) => (id.startsWith("f-") ? moved : { ...moved, [id]: into }),
						// `before` is the sibling it goes before (null: last); without it, the order stays
						order: (order) => {
							if (before === undefined) return order
							const rest = order.filter((x) => x !== id)
							const at = before === null ? -1 : rest.indexOf(before)
							return at === -1 ? [...rest, id] : [...rest.slice(0, at), id, ...rest.slice(at)]
						},
						note:
							before === undefined
								? `Moved ${labelOf($.model, id)} ${into === null ? "to the top of Pages" : `into ${labelOf($.model, into)}`}.`
								: `Moved ${labelOf($.model, id)} ${before === null ? "to the end" : `before ${labelOf($.model, before)}`}${into === null ? "" : ` in ${labelOf($.model, into)}`}.`,
					}),
		RequestedNavAdd: ($, { section }) => $.evolve({ note: `Asked to add to ${section}.` }),
		ClickedPanel: ($) => $.evolve({ panel: (p) => !p }),
		ClosedPanel: ($) => $.evolve({ panel: false }),
		ToggledNarrow: ($) => $.evolve({ narrow: (n) => !n }),
	},
	view: (h, model) => {
		const account = () =>
			AccountMenu(h, {
				props: {
					person: { id: "u1", name: "Ana Lima", kind: "person", email: "ana@example.com" },
					workspace: { id: "acme", name: "Acme" },
					workspaces: [
						{ id: "acme", name: "Acme" },
						{ id: "labs", name: "Acme Labs" },
					],
					items: [
						{ id: "settings", label: "Settings", href: "#settings", shortcut: "G S" },
						{ id: "members", label: "Members", href: "#members" },
					],
					agentId: "gallery-account",
				},
				onEmit: {
					RequestedItem: ({ id }) => Message.RequestedNavAction({ id: "account", action: id }),
					RequestedWorkspace: ({ id }) => Message.RequestedNavAction({ id: "workspace", action: id }),
					RequestedSignOut: () => Message.RequestedNavAction({ id: "account", action: "sign out" }),
				},
			})
		const navigation = () =>
			Nav(h, {
				props: {
					label: "Workspace",
					sections: sectionsOf(model),
					current: model.current,
					agentId: "gallery-nav",
				},
				onEmit: only({
					RequestedOpen: ({ id }) => Message.OpenedItem({ id }),
					RequestedAction: ({ id, action }) => Message.RequestedNavAction({ id, action }),
					RequestedMove: ({ id, into, before }) => Message.RequestedNavMove({ id, into, before }),
					RequestedAdd: ({ section }) => Message.RequestedNavAdd({ section }),
					// a placement's link names the page whose children to load
					RequestedExpand: ({ link }) => Message.ExpandedItem({ id: link }),
				}),
			})
		if (h.props.example === "account-menu" || h.props.example === "sidebar") {
			const isMenu = h.props.example === "account-menu"
			return Section(h, {
				title: isMenu ? "Switch workspace" : "Workspace navigation",
				children: [
					h.div.attr("class", "preview-navigation").children(isMenu ? account() : navigation()),
					h.p.attrs({ role: "status", ...sx(liveRegion.quiet, gallery.note) }).children(model.note !== null ? model.note : null),
				],
			})
		}
		return Section(h, {
			title: "Workspace layout",
			children: [
				h.div.attrs(sx(gallery.row)).children(
					Button(h, { emphasis: "outline" })
						.attrs({ "aria-pressed": `${model.narrow}` })
						.on("click", Message.ToggledNarrow())
						.children("Narrow frame"),
					h.span.attrs({ role: "status", ...sx(liveRegion.quiet, gallery.note) }).children(model.note !== null ? model.note : null),
				),
				h.div.attrs(sx(styles.box, model.narrow && styles.narrow)).children(
					AppShell(h, {
						props: { label: "Workspace", panelOpen: model.panel, panelLabel: "Agent", agentId: "gallery-shell" },
						onEmit: only({
							RequestedClosePanel: () => Message.ClosedPanel(),
						}),
						slots: {
							sidebar: [
								h.div.attrs(sx(styles.workspace)).children(account()),
								h.div.attrs(sx(styles.navBox)).children(navigation()),
							],
							main: [
								h.header.attrs(sx(styles.header)).children(
									h.h3.attrs(sx(styles.title)).children(labelOf(model, model.current)),
									Button(h, { size: "sm", emphasis: model.panel ? "soft" : "outline" })
										.attrs({ "aria-pressed": `${model.panel}` })
										.on("click", Message.ClickedPanel())
										.children("Agent"),
								),
								h.div.attrs(sx(styles.body)).children("Select a page from the workspace navigation."),
							],
							panel: h.div.attrs(sx(styles.panel)).children("No recent agent activity."),
						},
					}),
				),
			],
		})
	},
})

/** What agents may do in this section: collected into the docs' allow list (agent.config.ts). */
