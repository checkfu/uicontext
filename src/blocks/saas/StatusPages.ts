import { UiSchema, type View } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import { Button, buttonStyle } from "../../Button.ts"
import { CopyButton } from "../../CopyButton.ts"
import { Outcome } from "../../domain/Outcome.ts"
import { FormField, Input, Textarea } from "../../FormControls.ts"
import { sx, visuallyHidden } from "../../Sx.ts"
import { color, corner, font, leading, space, stroke, tracking, weight, family } from "../../tokens.stylex.ts"
import { Brand, BrandMark, FormAlert } from "./AuthFrame.ts"
import { isPending, outcomeOf } from "./form.ts"
import { PathIcon, refreshIcon, searchIcon, type IconPaths, alertIcon, compassIcon, lockIcon, offlineIcon, wrenchIcon } from "./Icons.ts"
import { localeSource } from "../../Locale.ts"

// The pages people meet when the thing they wanted isn't there: not found, a server error,
// maintenance, offline, and no access. All five share one frame: the product's mark at the top, then
// an icon, what happened in plain words, whose problem it is, and the one or two things to do next.
// A server error carries a reference to quote to support. No access asks the owner for access, with
// an optional note, and says who was asked.

const styles = stylex.create({
	screen: {
		containerType: "inline-size",
		boxSizing: "border-box",
		display: "grid",
		gridTemplateRows: "auto minmax(0, 1fr)",
		minHeight: "100%",
		inlineSize: "100%",
		color: color.fg,
		fontFamily: family.sans,
	},
	top: { display: "flex", paddingInline: { default: space.xl, "@container (min-width: 560px)": space.xxl }, paddingBlockStart: space.xl },
	column: {
		display: "grid",
		justifyItems: "center",
		alignSelf: "center",
		justifySelf: "center",
		gap: space.xl,
		boxSizing: "border-box",
		inlineSize: "100%",
		maxWidth: 480,
		paddingInline: space.xl,
		paddingBlock: { default: 48, "@container (min-width: 560px)": 96 },
		textAlign: "center",
	},
	// the status code, for the people who look for it: small, above the headline
	code: { margin: 0, fontFamily: family.mono, fontSize: font.sm, color: color.muted, fontVariantNumeric: "tabular-nums" },
	badge: { display: "grid", placeItems: "center", width: 56, height: 56, borderRadius: `calc(${corner.card} + 4px)`, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, backgroundColor: color.panel, color: color.fg },
	text: { display: "grid", gap: space.sm },
	title: { margin: 0, fontSize: { default: font.xl, "@container (min-width: 560px)": 28 }, lineHeight: leading.title, fontWeight: `calc(${weight.semibold} + 50)`, letterSpacing: tracking.display, textWrap: "balance", overflowWrap: "anywhere" },
	lede: { margin: 0, fontSize: font.base, lineHeight: leading.prose, color: color.muted, textWrap: "pretty", overflowWrap: "anywhere" },
	strong: { color: color.fg, fontWeight: weight.medium },
	actions: { display: "flex", gap: space.sm, flexWrap: "wrap", justifyContent: "center" },
	search: { display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto", gap: space.sm, inlineSize: "100%" },
	ref: { display: "flex", alignItems: "center", justifyContent: "center", gap: space.sm, flexWrap: "wrap", fontSize: font.sm, color: color.muted },
	refCode: { fontFamily: family.mono, fontSize: font.xs, color: color.fg, paddingBlock: space.xxs, paddingInline: space.sm, borderRadius: corner.tag, backgroundColor: color.raised },
	note: { margin: 0, fontSize: font.sm, color: color.muted },
	form: { display: "grid", gap: space.lg, inlineSize: "100%", textAlign: "start" },
})

const Badge = <M>(h: Html.H<M>, icon: IconPaths) => h.span.attrs({ "aria-hidden": "true", ...sx(styles.badge) }).children(PathIcon(h, icon, 26))

/** The frame every page here shares: the product's mark at the top, the page's words in the middle. */
const Frame = <M>(h: Html.H<M>, brand: Brand | undefined, column: View.Children<M, never>) =>
	h.main.attrs(sx(styles.screen)).children(
		h.div.attrs(sx(styles.top)).children(brand !== undefined && BrandMark(h, brand)),
		h.div.attrs(sx(styles.column)).children(column),
	)

// ---------------------------------------------------------------------------
// StatusPage: not found, server error, maintenance, offline
// ---------------------------------------------------------------------------

export const StatusKind = /* @__PURE__ */ Schema.Literals(["not-found", "server-error", "maintenance", "offline"])
export type StatusKind = typeof StatusKind.Type

export const StatusPageProps = /* @__PURE__ */ Schema.Struct({
	kind: StatusKind,
	/** the product's mark and name at the top, linking home */
	brand: Schema.optional(Brand),
	homeHref: Schema.String,
	/** a server error's reference, to quote to support */
	reference: Schema.optional(Schema.String),
	/** maintenance: when it ends, formatted by the app: "2:00 PM UTC, in about 25 minutes" */
	until: Schema.optional(Schema.String),
	/** maintenance: what's being done: "We’re moving to faster databases." */
	reason: Schema.optional(Schema.String),
	statusHref: Schema.optional(Schema.String),
	supportHref: Schema.optional(Schema.String),
	/** a retry is in flight (server error, offline) */
	retrying: Schema.optional(Schema.Boolean),
})
export type StatusPageProps = typeof StatusPageProps.Type

export const StatusPageMessage = /* @__PURE__ */ UiSchema.TaggedEnum({ ClickedRetry: {}, UpdatedQuery: { query: Schema.String }, SubmittedSearch: {} })
export const StatusPageEvents = /* @__PURE__ */ UiSchema.TaggedEnum({ RequestedRetry: {}, RequestedSearch: { query: Schema.String } })

export const StatusPage = /* @__PURE__ */ Html.component({
	name: "StatusPage",
	props: StatusPageProps,
	model: Schema.Struct({ query: Schema.String }),
	message: StatusPageMessage,
	events: StatusPageEvents,
	reads: { locale: localeSource },
}).make({
	init: () => ({ query: "" }),
	update: {
		ClickedRetry: ($) => ($.props.retrying === true ? $.model : $.emit(StatusPageEvents.RequestedRetry())),
		UpdatedQuery: ($, { query }) => $.evolve({ query }),
		SubmittedSearch: ($) => ($.model.query.trim() === "" ? $.model : $.emit(StatusPageEvents.RequestedSearch({ query: $.model.query.trim() }))),
	},
	view: (h, { query }) => {
		const props = h.props
		const home = h.a.attrs({ href: props.homeHref, ...sx(...buttonStyle({ tone: "primary", size: "lg" })) }).children("Go to home")
		const retry = (label: string) =>
			Button(h, { tone: "primary", size: "lg" })
				.attr("aria-disabled", props.retrying === true ? "true" : undefined)
				.on("click", StatusPageMessage.ClickedRetry())
				.children(PathIcon(h, refreshIcon, 16), props.retrying === true ? "Trying…" : label)
		const link = (href: string | undefined, label: string) => href !== undefined && h.a.attrs({ href, ...sx(...buttonStyle({ size: "lg", emphasis: "outline" })) }).children(label)
		const body = (() => {
			switch (props.kind) {
				case "not-found":
					return [
						Badge(h, compassIcon),
						h.div.attrs(sx(styles.text)).children(
							h.p.attrs(sx(styles.code)).children("404"),
							h.h1.attrs(sx(styles.title)).children("Page not found"),
							h.p.attrs(sx(styles.lede)).children("The link may be broken, or the page was moved or deleted. Search for it, or start from home."),
						),
						h.form.attrs({ role: "search", "aria-label": "Search the workspace", ...sx(styles.search) }).on("submit", StatusPageMessage.SubmittedSearch()).children(
							h.label.attrs({ for: "status-search", ...sx(visuallyHidden) }).children("Search the workspace"),
							Input(h).attrs({ id: "status-search", type: "search", name: "q", placeholder: "Search projects and pages" }).value(query).on("input", ({ value }) => StatusPageMessage.UpdatedQuery({ query: value })),
							Button(h, { type: "submit" }).children(PathIcon(h, searchIcon, 14), "Search"),
						),
						h.div.attrs(sx(styles.actions)).children(home),
					]
				case "server-error":
					return [
						Badge(h, alertIcon),
						h.div.attrs(sx(styles.text)).children(
							h.p.attrs(sx(styles.code)).children("500"),
							h.h1.attrs(sx(styles.title)).children("Something went wrong on our side"),
							h.p.attrs(sx(styles.lede)).children("It’s not you. We’ve been told and are looking into it. Try again in a moment."),
						),
						h.div.attrs(sx(styles.actions)).children(retry("Try again"), link(props.statusHref, "Status page")),
						props.reference !== undefined && h.div.attrs(sx(styles.ref)).children(
							"Reference",
							h.code.attrs(sx(styles.refCode)).children(props.reference),
							CopyButton(h, { props: { value: props.reference, label: "Copy", accessibleName: "Copy error reference" } }),
						),
						props.supportHref !== undefined && h.p.attrs(sx(styles.note)).children("Still broken? ", h.a.attrs({ href: props.supportHref }).children("Contact support"), " and include the reference."),
					]
				case "maintenance":
					return [
						Badge(h, wrenchIcon),
						h.div.attrs(sx(styles.text)).children(
							h.h1.attrs(sx(styles.title)).children("Down for maintenance"),
							h.p.attrs(sx(styles.lede)).children(
								props.reason ?? "We’re making improvements.",
								" ",
								props.until === undefined ? "We’ll be back shortly." : ["We’ll be back by ", h.strong.attrs(sx(styles.strong)).children(props.until), "."],
								" Your work is saved.",
							),
						),
						h.div.attrs(sx(styles.actions)).children(link(props.statusHref, "Follow updates")),
					]
				case "offline":
					return [
						Badge(h, offlineIcon),
						h.div.attrs(sx(styles.text)).children(
							h.h1.attrs(sx(styles.title)).children("You’re offline"),
							h.p.attrs(sx(styles.lede)).children("Check your Wi-Fi or network. Changes you made are saved on this device and sync when you’re back."),
						),
						h.div.attrs({ role: "status", ...sx(styles.actions) }).children(retry("Try again")),
					]
			}
		})()
		return Frame(h, props.brand, body)
	},
})

// ---------------------------------------------------------------------------
// NoAccess
// ---------------------------------------------------------------------------

export const NoAccessProps = /* @__PURE__ */ Schema.Struct({
	/** the product's mark and name at the top, linking home */
	brand: Schema.optional(Brand),
	/** what they tried to open: "Q4 roadmap" */
	resource: Schema.String,
	workspace: Schema.String,
	signedInAs: Schema.String,
	/** who decides: "Marcus Chen" */
	owner: Schema.String,
	/** they asked already, and when: "Requested 2 days ago" */
	requested: Schema.optional(Schema.NullOr(Schema.String)),
	homeHref: Schema.String,
	switchAccountHref: Schema.String,
	/** the app's answer to request `access` */
	outcome: Schema.optional(Schema.NullOr(Outcome)),
})
export type NoAccessProps = typeof NoAccessProps.Type

export const NoAccessMessage = /* @__PURE__ */ UiSchema.TaggedEnum({ UpdatedNote: { note: Schema.String }, SubmittedRequest: {} })
export const NoAccessEvents = /* @__PURE__ */ UiSchema.TaggedEnum({ RequestedAccess: { note: Schema.String } })

export const NoAccess = /* @__PURE__ */ Html.component({
	name: "NoAccess",
	props: NoAccessProps,
	model: Schema.Struct({ note: Schema.String }),
	message: NoAccessMessage,
	events: NoAccessEvents,
	reads: { locale: localeSource },
}).make({
	init: () => ({ note: "" }),
	update: {
		UpdatedNote: ($, { note }) => $.evolve({ note }),
		SubmittedRequest: ($) => (isPending($.props.outcome) ? $.model : $.emit(NoAccessEvents.RequestedAccess({ note: $.model.note.trim() }))),
	},
	view: (h, { note }) => {
		const props = h.props
		const answer = outcomeOf(props.outcome, "access")
		const sent = answer?._tag === "Accepted" || (props.requested != null && answer === null)
		const strong = (text: string) => h.strong.attrs(sx(styles.strong)).children(text)
		return Frame(h, props.brand, [
			Badge(h, lockIcon),
			h.div.attrs(sx(styles.text)).children(
				h.h1.attrs(sx(styles.title)).children(sent ? "Request sent" : `You don’t have access to ${props.resource}`),
				h.p.attrs(sx(styles.lede)).children(
					sent
						? [strong(props.owner), " will get an email. You’ll hear back when they decide.", props.requested != null && answer === null ? ` ${props.requested}.` : ""]
						: ["It belongs to ", strong(props.workspace), ". You’re signed in as ", strong(props.signedInAs), "."],
				),
			),
			!sent && h.form.attrs({ novalidate: "", "aria-label": "Request access", ...sx(styles.form) }).on("submit", NoAccessMessage.SubmittedRequest()).children(
				answer?._tag === "Refused" && FormAlert(h, { tone: "danger", text: answer.reason }),
				FormField(h, { id: "no-access-note", label: `Message to ${props.owner} (optional)` }, (attrs) =>
					Textarea(h).attrs({ ...attrs, rows: "3", maxlength: "500", placeholder: "Why you need it" }).value(note).on("input", ({ value }) => NoAccessMessage.UpdatedNote({ note: value })),
				),
				Button(h, { tone: "primary", size: "lg", type: "submit" }).attr("aria-disabled", isPending(answer) ? "true" : undefined).children(isPending(answer) ? "Sending…" : "Request access"),
			),
			h.div.attrs(sx(styles.actions)).children(
				h.a.attrs({ href: props.homeHref, ...sx(...buttonStyle({ emphasis: "ghost" })) }).children("Go to home"),
				h.a.attrs({ href: props.switchAccountHref, ...sx(...buttonStyle({ emphasis: "ghost" })) }).children("Switch account"),
			),
		])
	},
})
