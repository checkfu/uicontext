import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Button, buttonStyle } from "../../Button.ts"
import { sx } from "../../Sx.ts"
import { color, corner, elevation, font, leading, space, stroke, tracking, weight, family } from "../../tokens.stylex.ts"
import { PathIcon, plusIcon, folderIcon, searchIcon, xIcon, refreshIcon, arrowRightIcon, inboxIcon, checkIcon, fileIcon, usersIcon, receiptIcon } from "./Icons.ts"
import { localeSource } from "../../Locale.ts"

// An empty state with a next step: what isn't here, why, and the one or two things to do about it.
// Four shapes cover most screens: a first run (nothing made yet), no search results (with a
// suggested spelling), filters that hide everything (clear them), and done (nothing left to do).
// A dashed frame marks space waiting to be filled; done needs no frame.

export const EmptyAction = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	label: Schema.String,
	/** follow a link instead of asking the app */
	href: Schema.optional(Schema.String),
	primary: Schema.optional(Schema.Boolean),
	icon: Schema.optional(Schema.Literals(["plus", "folder", "search", "x", "refresh", "arrowRight"])),
})
export type EmptyAction = typeof EmptyAction.Type

export const EmptyStateProps = /* @__PURE__ */ Schema.Struct({
	kind: Schema.Literals(["first-run", "no-results", "filtered", "done"]),
	title: Schema.String,
	hint: Schema.String,
	actions: Schema.optional(Schema.Array(EmptyAction)),
	/** no results: a spelling to try, offered as a link */
	suggestion: Schema.optional(Schema.String),
	icon: Schema.optional(Schema.Literals(["folder", "search", "inbox", "check", "file", "users", "receipt"])),
})
export type EmptyStateProps = typeof EmptyStateProps.Type

export const EmptyStateMessage = /* @__PURE__ */ UiSchema.TaggedEnum({ ClickedAction: { id: Schema.String }, ClickedSuggestion: {} })
export const EmptyStateEvents = /* @__PURE__ */ UiSchema.TaggedEnum({ RequestedAction: { id: Schema.String }, RequestedSuggestion: { query: Schema.String } })

// the icons the props can name, so the block ships these and not the whole set
const icons = { plus: plusIcon, folder: folderIcon, search: searchIcon, x: xIcon, refresh: refreshIcon, arrowRight: arrowRightIcon, inbox: inboxIcon, check: checkIcon, file: fileIcon, users: usersIcon, receipt: receiptIcon } as const

const styles = stylex.create({
	root: {
		boxSizing: "border-box",
		display: "grid",
		justifyItems: "center",
		alignContent: "center",
		gap: space.lg,
		minHeight: 280,
		inlineSize: "100%",
		paddingBlock: 40,
		paddingInline: space.xl,
		textAlign: "center",
		color: color.fg,
		fontFamily: family.sans,
		borderRadius: `calc(${corner.card} + 4px)`,
	},
	framed: { borderWidth: 1.5, borderStyle: "dashed", borderColor: color.lineStrong },
	art: { position: "relative", display: "grid", placeItems: "center", width: 64, height: 64, marginBottom: space.xs },
	// three stacked cards behind the icon: a small picture of "things go here"
	sheet: { position: "absolute", inset: 0, borderRadius: corner.modal, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, backgroundColor: color.panel },
	sheetBack: { transform: "rotate(-8deg) translate(-6px, 2px)", backgroundColor: color.raised },
	sheetMid: { transform: "rotate(6deg) translate(6px, 0)" },
	iconTile: { position: "relative", display: "grid", placeItems: "center", width: 64, height: 64, borderRadius: corner.card, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, backgroundColor: color.panel, color: color.fg, boxShadow: elevation.control },
	doneTile: { borderRadius: corner.pill, backgroundColor: `color-mix(in srgb, ${color.success} 12%, ${color.panel})`, color: color.success, borderColor: "transparent" },
	text: { display: "grid", gap: space.xs, maxWidth: "44ch" },
	title: { margin: 0, fontSize: font.lg, fontWeight: weight.semibold, letterSpacing: tracking.title, overflowWrap: "anywhere" },
	hint: { margin: 0, fontSize: font.sm, lineHeight: leading.body, color: color.muted, overflowWrap: "anywhere" },
	suggestion: { margin: 0, fontSize: font.sm, color: color.muted },
	suggestionLink: { padding: 0, borderWidth: 0, backgroundColor: "transparent", color: color.fg, fontFamily: "inherit", fontSize: "inherit", fontWeight: weight.medium, textDecoration: "underline", textUnderlineOffset: 3, cursor: "pointer" },
	actions: { display: "flex", gap: space.sm, flexWrap: "wrap", justifyContent: "center", marginTop: space.xs },
})

export const EmptyState = /* @__PURE__ */ Html.component({
	name: "EmptyState",
	props: EmptyStateProps,
	model: Schema.Null,
	message: EmptyStateMessage,
	events: EmptyStateEvents,
	reads: { locale: localeSource },
}).make({
	init: () => null,
	update: {
		ClickedAction: ($, { id }) => $.emit(EmptyStateEvents.RequestedAction({ id })),
		ClickedSuggestion: ($) => ($.props.suggestion === undefined ? $.model : $.emit(EmptyStateEvents.RequestedSuggestion({ query: $.props.suggestion }))),
	},
	view: (h) => {
		const props = h.props
		const done = props.kind === "done"
		const icon = props.icon ?? (done ? "check" : props.kind === "first-run" ? "folder" : "search")
		return h.div.attrs({ role: props.kind === "first-run" ? undefined : "status", ...sx(styles.root, !done && styles.framed) }).children(
			h.div.attrs({ "aria-hidden": "true", ...sx(styles.art) }).children(
				props.kind === "first-run" && [h.span.attrs(sx(styles.sheet, styles.sheetBack)), h.span.attrs(sx(styles.sheet, styles.sheetMid))],
				h.span.attrs(sx(styles.iconTile, done && styles.doneTile)).children(PathIcon(h, icons[icon], 26)),
			),
			h.div.attrs(sx(styles.text)).children(
				h.h2.attrs(sx(styles.title)).children(props.title),
				h.p.attrs(sx(styles.hint)).children(props.hint),
			),
			props.suggestion !== undefined && h.p.attrs(sx(styles.suggestion)).children(
				"Did you mean ",
				h.button.attrs({ type: "button", ...sx(styles.suggestionLink) }).on("click", EmptyStateMessage.ClickedSuggestion()).children(props.suggestion),
				"?",
			),
			props.actions !== undefined && props.actions.length > 0 && h.div.attrs(sx(styles.actions)).children(
				props.actions.map((action) => {
					const style = buttonStyle({ tone: action.primary === true ? "primary" : "neutral" })
					const content = [action.icon !== undefined && PathIcon(h, icons[action.icon], 14), action.label]
					return action.href !== undefined
						? h.a.key(action.id).attrs({ href: action.href, ...sx(...style) }).children(content)
						: Button(h, { tone: action.primary === true ? "primary" : "neutral" }).key(action.id).on("click", EmptyStateMessage.ClickedAction({ id: action.id })).children(content)
				}),
			),
		)
	},
})
