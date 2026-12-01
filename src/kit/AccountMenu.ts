import { Component, Mount, UiSchema } from "@effect/ui"
import { Html, HtmlCommand } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "../agent/Agent.ts"
import { Avatar, Glyph, GlyphView } from "../Glyph.ts"
import { Anchor } from "../Popover.ts"
import { sx } from "../Sx.ts"
import { color, font, radius, shadow, space } from "../tokens.stylex.ts"

// K-SHELL's account menu: the sidebar's first row. A button with the workspace (its mark and name) or
// the signed-in person opens a menu (the APG menu button, on a native popover): who is signed in, the
// workspaces to switch between when there are several, the app's own items (Settings, Members), and
// Sign out last. Items with an `href` are real links. The app owns every change: the menu asks
// (`RequestedItem`, `RequestedWorkspace`, `RequestedSignOut`).

export const AccountMenuItem = Schema.Struct({
	id: Schema.String,
	label: Schema.String,
	/** a real link; without one, choosing it reports RequestedItem */
	href: Schema.optional(Schema.String),
	glyph: Schema.optional(Glyph),
	/** its shortcut, shown on the right: "G S" */
	shortcut: Schema.optional(Schema.String),
})
export type AccountMenuItem = typeof AccountMenuItem.Type

export const AccountWorkspace = Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	href: Schema.optional(Schema.String),
	/** a letter or emoji for its mark; the name's first letter when absent */
	mark: Schema.optional(Schema.String),
})
export type AccountWorkspace = typeof AccountWorkspace.Type

export const AccountMenuProps = Schema.Struct({
	person: Schema.Struct({ id: Schema.String, name: Schema.String, email: Schema.optional(Schema.String) }),
	/** the workspace shown on the button; without one, the button shows the person */
	workspace: Schema.optional(AccountWorkspace),
	/** others to switch to; listed with the current one when there are any */
	workspaces: Schema.optional(Schema.Array(AccountWorkspace)),
	items: Schema.optional(Schema.Array(AccountMenuItem)),
	/** false hides Sign out (a demo, a kiosk) */
	signOut: Schema.optional(Schema.Boolean),
	agentId: Schema.optional(Schema.String),
})
export type AccountMenuProps = typeof AccountMenuProps.Type

const AccountMenuModel = Schema.Struct({ open: Schema.Boolean, active: Schema.NullOr(Schema.String) })
type AccountMenuModel = typeof AccountMenuModel.Type

export const AccountMenuMessage = UiSchema.TaggedEnum({
	ToggledMenu: { open: Schema.Boolean },
	PressedButtonKey: { key: Schema.String },
	PressedMenuKey: { key: Schema.String },
	HoveredEntry: { id: Schema.String },
	ClickedItem: { id: Schema.String },
	ClickedWorkspace: { id: Schema.String },
	ClickedSignOut: {},
})

export const AccountMenuEvents = UiSchema.TaggedEnum({
	RequestedItem: { id: Schema.String },
	RequestedWorkspace: { id: Schema.String },
	RequestedSignOut: {},
})

const SIGN_OUT = ":sign-out"
const WORKSPACE = "ws:"

/** The menu's entries in order, as ids: workspaces (prefixed), items, then sign out. */
const entriesOf = (props: AccountMenuProps): ReadonlyArray<string> => [
	...((props.workspaces ?? []).length > 0 ? workspacesOf(props).map((w) => WORKSPACE + w.id) : []),
	...(props.items ?? []).map((i) => i.id),
	...(props.signOut === false ? [] : [SIGN_OUT]),
]

/** The current workspace first, then the others. */
const workspacesOf = (props: AccountMenuProps) => {
	const others = (props.workspaces ?? []).filter((w) => w.id !== props.workspace?.id)
	return props.workspace === undefined ? others : [props.workspace, ...others]
}

const Entry = Html.ref("AccountMenu.entry", "button")
const LinkEntry = Html.ref("AccountMenu.link", "a")
const Trigger = Html.ref("AccountMenu.trigger", "button")
const silent = () => Component.noop

const focusEntry = (props: AccountMenuProps, id: string) => {
	const item = (props.items ?? []).find((i) => i.id === id)
	return item?.href !== undefined ? HtmlCommand.focus(LinkEntry.at(id), silent) : HtmlCommand.focus(Entry.at(id), silent)
}

const AccountMenuAgent = Agent.contract({
	component: "AccountMenu",
	message: AccountMenuMessage,
	id: (props: AccountMenuProps) => props.agentId ?? "account-menu",
	label: () => "Account menu",
	snapshot: {
		schema: Schema.Struct({
			person: Schema.String,
			workspace: Schema.NullOr(Schema.String),
			items: Schema.Array(Schema.String),
			workspaces: Schema.Array(Schema.String),
		}),
		from: (_model: AccountMenuModel, props) => ({
			person: props.person.name,
			workspace: props.workspace?.name ?? null,
			items: (props.items ?? []).map((i) => i.id),
			workspaces: (props.workspaces ?? []).map((w) => w.id),
		}),
	},
	choices: (_model, props) => [
		...(props.items ?? []).map((i) => ({ value: i.id, label: i.label })),
		...(props.workspaces ?? []).map((w) => ({ value: w.id, label: `Switch to ${w.name}` })),
	],
	actions: {
		ClickedItem: {
			description: "Choose one of the account menu's items by id (Settings, Members…)",
			enabled: (_model, props) => (props.items ?? []).length > 0,
			check: (_model, props, m: { readonly id: string }) =>
				(props.items ?? []).some((i) => i.id === m.id) ? undefined : `No item ${m.id}.`,
		},
		ClickedWorkspace: {
			description: "Switch to another workspace by id",
			enabled: (_model, props) => (props.workspaces ?? []).length > 0,
			check: (_model, props, m: { readonly id: string }) =>
				(props.workspaces ?? []).some((w) => w.id === m.id) ? undefined : `No workspace ${m.id}.`,
		},
		// signing out is a person's: agents aren't offered it
	},
})

const menuEnter = stylex.keyframes({ from: { opacity: 0, transform: "translateY(-4px) scale(0.98)" } })

const styles = stylex.create({
	trigger: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		minWidth: 0,
		maxWidth: "100%",
		height: 32,
		paddingInline: space.md,
		borderWidth: 0,
		borderRadius: radius.md,
		backgroundColor: { default: "transparent", ":hover": color.hover },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.base,
		fontWeight: 600,
		letterSpacing: "-0.01em",
		textAlign: "start",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: -2,
	},
	triggerOpen: { backgroundColor: color.hover },
	name: { flexShrink: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	chevron: { flexShrink: 0, color: color.faint, fontSize: font.sm, fontWeight: 400, lineHeight: 1 },
	mark: {
		display: "inline-flex",
		flexShrink: 0,
		alignItems: "center",
		justifyContent: "center",
		width: 20,
		height: 20,
		borderRadius: radius.sm,
		backgroundColor: color.accent,
		color: color.accentFg,
		fontSize: font.xs,
		fontWeight: 600,
	},
	menu: {
		// opens with a short fade and lift from the trigger
		animationName: { default: menuEnter, "@media (prefers-reduced-motion: reduce)": "none" },
		animationDuration: "160ms",
		animationTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)",
		boxSizing: "border-box",
		margin: 0,
		minWidth: 240,
		maxWidth: 320,
		padding: space.xs,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: radius.lg,
		backgroundColor: color.overlay,
		color: color.fg,
		boxShadow: shadow.lg,
		inset: "auto",
		top: "anchor(bottom)",
		left: "anchor(left)",
		marginTop: space.xs,
		positionTryFallbacks: "flip-block, flip-inline",
	},
	who: { display: "flex", flexDirection: "column", gap: 2, paddingInline: space.md, paddingBlock: space.sm },
	whoName: { fontSize: font.base, fontWeight: 500, color: color.fg },
	whoEmail: { fontSize: font.sm, color: color.muted, overflow: "hidden", textOverflow: "ellipsis" },
	separator: {
		height: 1,
		marginBlock: space.xs,
		marginInline: `calc(-1 * ${space.xs})`,
		borderWidth: 0,
		backgroundColor: color.line,
	},
	groupLabel: { paddingInline: space.md, paddingBlock: space.xs, fontSize: font.xs, fontWeight: 500, color: color.muted },
	entry: {
		boxSizing: "border-box",
		display: "flex",
		alignItems: "center",
		gap: space.md,
		width: "100%",
		height: 32,
		paddingInline: space.md,
		borderWidth: 0,
		borderRadius: radius.sm,
		backgroundColor: "transparent",
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.base,
		textAlign: "start",
		textDecoration: "none",
		cursor: "pointer",
		outline: { default: "none", ":focus": "2px solid transparent" },
	},
	entryActive: { backgroundColor: color.hover },
	entryLabel: { flexGrow: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	check: { color: color.fg },
	shortcut: { color: color.faint, fontSize: font.xs, letterSpacing: "0.02em" },
})

export const AccountMenu = Html.component({
	name: "AccountMenu",
	props: AccountMenuProps,
	model: AccountMenuModel,
	message: AccountMenuMessage,
	events: AccountMenuEvents,
}).make({
	init: () => ({ open: false, active: null }),
	subscriptions: ($) => [AccountMenuAgent($)],
	update: {
		ToggledMenu: ($, { open }) => {
			if (!open) return $.model.open ? $.evolve({ open: false, active: null }) : $.model
			if ($.model.open) return $.model
			const first = entriesOf($.props)[0] ?? null
			const opened = $.evolve({ open: true, active: $.model.active ?? first })
			const target = $.model.active ?? first
			return target === null ? opened : opened.run(focusEntry($.props, target))
		},
		PressedButtonKey: ($, { key }) => {
			const entries = entriesOf($.props)
			const target = key === "ArrowUp" ? entries.at(-1) : entries[0]
			if (target === undefined) return $.model
			return $.evolve({ open: true, active: target }).run(focusEntry($.props, target))
		},
		PressedMenuKey: ($, { key }) => {
			const entries = entriesOf($.props)
			const index = entries.indexOf($.model.active ?? "")
			const go = (id: string | undefined) =>
				id === undefined ? $.model : $.evolve({ active: id }).run(focusEntry($.props, id))
			switch (key) {
				case "ArrowDown":
					return go(entries[(index + 1) % entries.length])
				case "ArrowUp":
					return go(entries[(index - 1 + entries.length) % entries.length])
				case "Home":
					return go(entries[0])
				case "End":
					return go(entries.at(-1))
				case "Escape":
					return $.evolve({ open: false, active: null }).run(HtmlCommand.focus(Trigger, silent))
				case "Tab":
					return $.evolve({ open: false, active: null })
				default:
					return $.model
			}
		},
		HoveredEntry: ($, { id }) => ($.model.active === id ? $.model : $.evolve({ active: id })),
		ClickedItem: ($, { id }) => {
			const item = ($.props.items ?? []).find((i) => i.id === id)
			if (item === undefined) return $.model
			const closed = $.evolve({ open: false, active: null })
			// a link navigates on its own; the app still hears which item it was
			return closed.emit(AccountMenuEvents.RequestedItem({ id }))
		},
		ClickedWorkspace: ($, { id }) =>
			($.props.workspaces ?? []).some((w) => w.id === id)
				? $.evolve({ open: false, active: null }).emit(AccountMenuEvents.RequestedWorkspace({ id }))
				: $.model,
		ClickedSignOut: ($) =>
			$.props.signOut === false
				? $.model
				: $.evolve({ open: false, active: null }).emit(AccountMenuEvents.RequestedSignOut()),
	},
	view: (h, model) => {
		const props = h.props
		const menuId = h.id("menu")
		const markOf = (w: AccountWorkspace) => w.mark ?? w.name.slice(0, 1).toUpperCase()
		const onMenuKey = ({ key }: { readonly key: string }) =>
			["ArrowDown", "ArrowUp", "Home", "End", "Escape", "Tab"].includes(key)
				? AccountMenuMessage.PressedMenuKey({ key })
				: undefined
		const entryAttrs = (id: string) => ({
			role: "menuitem",
			tabindex: model.active === id ? "0" : "-1",
			...sx(styles.entry, model.active === id && styles.entryActive),
		})
		const workspaces = (props.workspaces ?? []).length > 0 ? workspacesOf(props) : []
		const items = props.items ?? []
		return h.div.children(
			h.button
				.ref(Trigger)
				.attrs({
					type: "button",
					"aria-haspopup": "menu",
					"aria-expanded": String(model.open),
					"aria-controls": menuId,
					"aria-label": `${props.workspace?.name ?? props.person.name}, account menu`,
					popovertarget: menuId,
					...sx(styles.trigger, model.open && styles.triggerOpen),
				})
				.on(
					"keydown",
					({ key }) =>
						key === "ArrowDown" || key === "ArrowUp" ? AccountMenuMessage.PressedButtonKey({ key }) : undefined,
					{ preventDefault: true },
				)
				.children(
					props.workspace === undefined
						? Avatar(h, { id: props.person.id, name: props.person.name }, 20)
						: h.span.attrs({ "aria-hidden": "true", ...sx(styles.mark) }).children(markOf(props.workspace)),
					h.span.attrs(sx(styles.name)).children(props.workspace?.name ?? props.person.name),
					h.span.attrs({ "aria-hidden": "true", ...sx(styles.chevron) }).children("⌄"),
				),
			h.div
				.attrs({ id: menuId, role: "menu", "aria-label": "Account", ...sx(styles.menu) })
				.popover("auto", model.open)
				.on("toggle", ({ open }) => AccountMenuMessage.ToggledMenu({ open }))
				.onMount(Anchor({ id: menuId }).pipe(Mount.map(() => Component.noop)))
				.children(
					...(model.open
						? [
								h.div
									.key("who")
									.attrs({ role: "presentation", ...sx(styles.who) })
									.children(
										h.span.attrs(sx(styles.whoName)).children(props.person.name),
										props.person.email !== undefined &&
											h.span.attrs(sx(styles.whoEmail)).children(props.person.email),
									),
								workspaces.length > 0 &&
									h.div
										.key("workspaces")
										.attrs({ role: "group", "aria-label": "Workspaces" })
										.children(
											h.div.attrs({ role: "separator", ...sx(styles.separator) }),
											h.div.attrs({ "aria-hidden": "true", ...sx(styles.groupLabel) }).children("Workspaces"),
											...workspaces.map((w) => {
												const id = WORKSPACE + w.id
												const current = w.id === props.workspace?.id
												return h.button
													.key(id)
													.ref(Entry.at(id))
													.attrs({
														type: "button",
														...entryAttrs(id),
														role: "menuitemradio",
														"aria-checked": String(current),
													})
													.on("click", AccountMenuMessage.ClickedWorkspace({ id: w.id }))
													.on("pointermove", AccountMenuMessage.HoveredEntry({ id }))
													.on("keydown", onMenuKey, { preventDefault: true })
													.children(
														h.span.attrs({ "aria-hidden": "true", ...sx(styles.mark) }).children(markOf(w)),
														h.span.attrs(sx(styles.entryLabel)).children(w.name),
														current && h.span.attrs({ "aria-hidden": "true", ...sx(styles.check) }).children("✓"),
													)
											}),
										),
								items.length > 0 &&
									h.div
										.key("items")
										.attrs({ role: "group" })
										.children(
											h.div.attrs({ role: "separator", ...sx(styles.separator) }),
											...items.map((item) => {
												const content = [
													item.glyph !== undefined && GlyphView(h, item.glyph),
													h.span.attrs(sx(styles.entryLabel)).children(item.label),
													item.shortcut !== undefined &&
														h.kbd.attrs(sx(styles.shortcut)).children(item.shortcut),
												]
												return item.href !== undefined
													? h.a
															.key(item.id)
															.ref(LinkEntry.at(item.id))
															.attrs({ href: item.href, ...entryAttrs(item.id) })
															.on("click", AccountMenuMessage.ClickedItem({ id: item.id }))
															.on("pointermove", AccountMenuMessage.HoveredEntry({ id: item.id }))
															// Enter follows the link, as a link does
															.on("keydown", onMenuKey, { preventDefault: true })
															.children(...content)
													: h.button
															.key(item.id)
															.ref(Entry.at(item.id))
															.attrs({ type: "button", ...entryAttrs(item.id) })
															.on("click", AccountMenuMessage.ClickedItem({ id: item.id }))
															.on("pointermove", AccountMenuMessage.HoveredEntry({ id: item.id }))
															.on("keydown", onMenuKey, { preventDefault: true })
															.children(...content)
											}),
										),
								props.signOut !== false &&
									h.div
										.key("out")
										.attrs({ role: "group" })
										.children(
											h.div.attrs({ role: "separator", ...sx(styles.separator) }),
											h.button
												.ref(Entry.at(SIGN_OUT))
												.attrs({ type: "button", ...entryAttrs(SIGN_OUT) })
												.on("click", AccountMenuMessage.ClickedSignOut())
												.on("pointermove", AccountMenuMessage.HoveredEntry({ id: SIGN_OUT }))
												.on("keydown", onMenuKey, { preventDefault: true })
												.children(h.span.attrs(sx(styles.entryLabel)).children("Sign out")),
										),
							]
						: []),
				),
		)
	},
})
