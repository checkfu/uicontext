import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Menu, type MenuItem } from "effect/ui/kit"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "./agent/Agent.ts"
import { Actor } from "./domain/Actor.ts"
import { Avatar, Glyph, GlyphView } from "./Glyph.ts"
import { sx } from "./Sx.ts"
import { motionStyles } from "./Motion.ts"
import { color, corner, density, elevation, font, space, stroke, weight } from "./tokens.stylex.ts"
import { only } from "./Emit.ts"
import { labels, localeSource } from "./Locale.ts"
import { accountMenuLabels } from "./locale/en/accountMenu.ts"

const { t } = labels(accountMenuLabels)

// App Shell's account menu: the sidebar's first row. A button with the workspace (its mark and name) or
// the signed-in person opens a menu (the kit's `Menu`, in the top layer): who is signed in, the
// workspaces to switch between when there are several, the app's own items (Settings, Members), and
// Sign out last. Items with an `href` are real links. The app owns every change: the menu asks
// (`RequestedItem`, `RequestedWorkspace`, `RequestedSignOut`).

export const AccountMenuItem = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	label: Schema.String,
	/** a real link; without one, choosing it reports RequestedItem */
	href: Schema.optional(Schema.String),
	glyph: Schema.optional(Glyph),
	/** its shortcut, shown on the right: "G S" */
	shortcut: Schema.optional(Schema.String),
})
export type AccountMenuItem = typeof AccountMenuItem.Type

export const AccountWorkspace = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	href: Schema.optional(Schema.String),
	/** a letter or emoji for its mark; the name's first letter when absent */
	mark: Schema.optional(Schema.String),
	/** a quiet line under the name, to tell similar workspaces apart: "Team plan · 14 members" */
	detail: Schema.optional(Schema.String),
})
export type AccountWorkspace = typeof AccountWorkspace.Type

export const AccountMenuProps = /* @__PURE__ */ Schema.Struct({
	/** who is signed in: an Actor, with the email shown under their name */
	person: Schema.Struct({ ...Actor.fields, email: Schema.optional(Schema.String) }),
	/** the workspace shown on the button; without one, the button shows the person */
	workspace: Schema.optional(AccountWorkspace),
	/** others to switch to; listed with the current one when there are any */
	workspaces: Schema.optional(Schema.Array(AccountWorkspace)),
	/** more entries between the workspaces and Sign out, such as Settings or Help */
	items: Schema.optional(Schema.Array(AccountMenuItem)),
	/** false hides Sign out (a demo, a kiosk) */
	signOut: Schema.optional(Schema.Boolean),
	/** this menu's id for agents, unique on the page */
	agentId: Schema.optional(Schema.String),
})
export type AccountMenuProps = typeof AccountMenuProps.Type

const AccountMenuModel = /* @__PURE__ */ Schema.Struct({ open: Schema.Boolean })
type AccountMenuModel = typeof AccountMenuModel.Type

export const AccountMenuMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	RequestedOpenMenu: {},
	RequestedCloseMenu: {},
	PickedMenuEntry: { value: Schema.String },
	ClickedItem: { id: Schema.String },
	ClickedWorkspace: { id: Schema.String },
	ClickedSignOut: {},
})

export const AccountMenuEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** one of `items` was chosen: the app goes there */
	RequestedItem: { id: Schema.String },
	/** another workspace was chosen: the app switches to it */
	RequestedWorkspace: { id: Schema.String },
	/** Sign out was chosen: the app signs the person out */
	RequestedSignOut: {},
})

const SIGN_OUT = ":sign-out"
const WORKSPACE = "ws:"

/** The current workspace first, then the others. */
const workspacesOf = (props: AccountMenuProps) => {
	const others = (props.workspaces ?? []).filter((w) => w.id !== props.workspace?.id)
	return props.workspace === undefined ? others : [props.workspace, ...others]
}

/** The menu's entries in drawing order, for the arrow keys and typeahead: workspaces, items, then sign out. */
const entriesOf = (from: object, props: AccountMenuProps): ReadonlyArray<MenuItem> => [
	...((props.workspaces ?? []).length > 0
		? workspacesOf(props).map((w) => ({
				value: WORKSPACE + w.id,
				label: w.name,
				checked: w.id === props.workspace?.id,
			}))
		: []),
	...(props.items ?? []).map((i) => ({ value: i.id, label: i.label })),
	...(props.signOut === false ? [] : [{ value: SIGN_OUT, label: t(from, "accountMenu.signOut") }]),
]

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


const styles = stylex.create({
	// the mark is drawn, so the button is named by the workspace alone
	markGlyph: { "::before": { content: "attr(data-mark)" } },
	root: { minInlineSize: 0 },
	trigger: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		minWidth: 0,
		maxWidth: "100%",
		height: density.control,
		paddingInline: space.md,
		borderWidth: 0,
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.base,
		fontWeight: weight.semibold,
		letterSpacing: "-0.01em",
		textAlign: "start",
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` },
		outlineOffset: -2,
	},
	triggerOpen: { backgroundColor: color.hover },
	name: { flexShrink: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	chevron: { flexShrink: 0, color: color.faint, fontSize: font.sm, fontWeight: weight.regular, lineHeight: 1 },
	mark: {
		display: "inline-flex",
		flexShrink: 0,
		alignItems: "center",
		justifyContent: "center",
		width: 20,
		height: 20,
		borderRadius: corner.tag,
		backgroundColor: color.accent,
		color: color.accentFg,
		fontSize: font.xs,
		fontWeight: weight.semibold,
	},
	// the browser's popover box, reset: the popup inside carries the look
	positioner: {
		margin: 0,
		padding: 0,
		borderWidth: 0,
		backgroundColor: "transparent",
		overflow: "visible",
		outline: { default: "none", ":focus": "2px solid transparent" },
	},
	menu: {
		boxSizing: "border-box",
		margin: 0,
		minWidth: 240,
		maxWidth: 320,
		// a long list of workspaces scrolls inside the menu rather than running off the screen
		maxHeight: "var(--available-height, 480px)",
		overflowY: "auto",
		overscrollBehavior: "contain",
		padding: space.xs,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.popover,
		backgroundColor: color.overlay,
		color: color.fg,
		boxShadow: elevation.menu,
		outline: { default: "none", ":focus": "2px solid transparent" },
	},
	who: { display: "flex", flexDirection: "column", gap: 2, paddingInline: space.md, paddingBlock: space.sm },
	whoName: { fontSize: font.base, fontWeight: weight.medium, color: color.fg },
	whoEmail: { fontSize: font.sm, color: color.muted, overflow: "hidden", textOverflow: "ellipsis" },
	separator: {
		height: 1,
		marginBlock: space.xs,
		marginInline: `calc(-1 * ${space.xs})`,
		borderWidth: 0,
		backgroundColor: color.line,
	},
	groupLabel: { paddingInline: space.md, paddingBlock: space.xs, fontSize: font.xs, fontWeight: weight.medium, color: color.muted },
	entry: {
		boxSizing: "border-box",
		display: "flex",
		alignItems: "center",
		gap: space.md,
		width: "100%",
		minHeight: density.control,
		paddingBlock: space.xs,
		paddingInline: space.md,
		borderWidth: 0,
		borderRadius: `calc(${corner.control} - 2px)`,
		backgroundColor: { default: "transparent", ":is([data-highlighted])": color.hover },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.base,
		textAlign: "start",
		textDecoration: "none",
		cursor: "pointer",
		outline: { default: "none", ":focus": "2px solid transparent" },
	},
	entryLabel: { flexGrow: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	entryText: { display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0 },
	entryDetail: { fontSize: font.xs, color: color.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	check: { color: color.fg },
	shortcut: { color: color.faint, fontSize: font.xs, letterSpacing: "0.02em" },
})

export const AccountMenu = /* @__PURE__ */ Html.component({
	name: "AccountMenu",
	props: AccountMenuProps,
	model: AccountMenuModel,
	message: AccountMenuMessage,
	events: AccountMenuEvents,
	reads: { locale: localeSource },
}).make({
	init: () => ({ open: false }),
	subscriptions: ($) => [AccountMenuAgent($)],
	update: {
		RequestedOpenMenu: ($) => ($.model.open ? $.model : $.evolve({ open: true })),
		RequestedCloseMenu: ($) => ($.model.open ? $.evolve({ open: false }) : $.model),
		PickedMenuEntry: ($, { value }) => {
			if (value === SIGN_OUT) return $.props.signOut === false ? $.model : $.evolve({ open: false }).emit(AccountMenuEvents.RequestedSignOut())
			if (value.startsWith(WORKSPACE)) {
				const id = value.slice(WORKSPACE.length)
				return ($.props.workspaces ?? []).some((w) => w.id === id)
					? $.evolve({ open: false }).emit(AccountMenuEvents.RequestedWorkspace({ id }))
					: $.model
			}
			// a link navigates on its own; the app still hears which item it was
			return ($.props.items ?? []).some((i) => i.id === value)
				? $.evolve({ open: false }).emit(AccountMenuEvents.RequestedItem({ id: value }))
				: $.model
		},
		ClickedItem: ($, { id }) =>
			($.props.items ?? []).some((i) => i.id === id)
				? $.evolve({ open: false }).emit(AccountMenuEvents.RequestedItem({ id }))
				: $.model,
		ClickedWorkspace: ($, { id }) =>
			($.props.workspaces ?? []).some((w) => w.id === id)
				? $.evolve({ open: false }).emit(AccountMenuEvents.RequestedWorkspace({ id }))
				: $.model,
		ClickedSignOut: ($) =>
			$.props.signOut === false ? $.model : $.evolve({ open: false }).emit(AccountMenuEvents.RequestedSignOut()),
	},
	view: (h, model) => {
		const props = h.props
		const markOf = (w: AccountWorkspace) => w.mark ?? w.name.slice(0, 1).toUpperCase()
		const workspaces = (props.workspaces ?? []).length > 0 ? workspacesOf(props) : []
		const items = props.items ?? []
		return Menu(h, {
			props: {
				open: model.open,
				items: entriesOf(h, props),
				// not modal: the rest of the page stays usable, and a press outside closes it
				modal: false,
				side: "bottom",
				align: "start",
				sideOffset: 4,
			},
			onEmit: only({
				RequestedOpen: () => AccountMenuMessage.RequestedOpenMenu(),
				RequestedClose: () => AccountMenuMessage.RequestedCloseMenu(),
				Picked: ({ value }) => AccountMenuMessage.PickedMenuEntry({ value }),
			}),
			view: (menu) =>
				h.div.attrs(sx(styles.root)).children(
					menu
						.trigger({ element: h.button })
						.attrs({
							"aria-label": t(h, "accountMenu.valueAccountMenu", { value: (props.workspace?.name ?? props.person.name) }),
							...sx(styles.trigger, model.open && styles.triggerOpen),
						})
						.children(
							props.workspace === undefined
								? Avatar(h, { id: props.person.id, name: props.person.name }, 20)
								: h.span.attrs({ "aria-hidden": "true", "data-mark": markOf(props.workspace), ...sx(styles.mark, styles.markGlyph) }),
							h.span.attrs(sx(styles.name)).children(props.workspace?.name ?? props.person.name),
							h.span.attrs({ "aria-hidden": "true", ...sx(styles.chevron) }).children("⌄"),
						),
					menu
						.positioner(h.div)
						.attrs(sx(styles.positioner))
						.children(
							menu
								.popup(h.div)
								.attrs(sx(motionStyles.popup, styles.menu))
								.children(
									...(menu.mounted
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
													menu
														.radioGroup(h.div.key("workspaces"))
														.attrs({ "aria-label": t(h, "accountMenu.workspaces") })
														.children(
															menu.separator(h.div).attrs(sx(styles.separator)),
															h.div.attrs({ "aria-hidden": "true", ...sx(styles.groupLabel) }).children(t(h, "accountMenu.workspaces")),
															...workspaces.map((w) => {
																const value = WORKSPACE + w.id
																return menu
																	.radioItem({ element: h.div, value, closeOnClick: true })
																	.attrs(sx(styles.entry))
																	.children(
																		h.span.attrs({ "aria-hidden": "true", ...sx(styles.mark) }).children(markOf(w)),
																		w.detail === undefined
																			? h.span.attrs(sx(styles.entryLabel)).children(w.name)
																			: h.span.attrs(sx(styles.entryText)).children(
																					h.span.attrs(sx(styles.entryLabel)).children(w.name),
																					h.span.attrs(sx(styles.entryDetail)).children(w.detail),
																				),
																		menu
																			.radioItemIndicator({ element: h.span, value })
																			?.attrs(sx(styles.check))
																			.children("✓"),
																	)
															}),
														),
												items.length > 0 &&
													h.div
														.key("items")
														.attrs({ role: "group" })
														.children(
															menu.separator(h.div).attrs(sx(styles.separator)),
															...items.map((item) => {
																const content = [
																	item.glyph !== undefined && GlyphView(h, item.glyph),
																	h.span.attrs(sx(styles.entryLabel)).children(item.label),
																	item.shortcut !== undefined &&
																		h.kbd.attrs({ dir: "ltr", ...sx(styles.shortcut) }).children(item.shortcut),
																]
																return item.href !== undefined
																	? // Enter follows the link, as a link does
																		menu
																			.linkItem({ element: h.a, value: item.id, closeOnClick: true })
																			.attrs({ href: item.href, ...sx(styles.entry) })
																			.children(...content)
																	: menu
																			.item({ element: h.div, value: item.id })
																			.attrs(sx(styles.entry))
																			.children(...content)
															}),
														),
												props.signOut !== false &&
													h.div
														.key("out")
														.attrs({ role: "group" })
														.children(
															menu.separator(h.div).attrs(sx(styles.separator)),
															menu
																.item({ element: h.div, value: SIGN_OUT })
																.attrs(sx(styles.entry))
																.children(h.span.attrs(sx(styles.entryLabel)).children(t(h, "accountMenu.signOut"))),
														),
											]
										: []),
								),
						),
				),
		})
	},
})
