import { Component, Mount, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Schema } from "effect"
import { Button } from "./Button.ts"
import { Switch } from "./Switch.ts"
import { sx } from "./Sx.ts"
import { color, corner, elevation, font, leading, motion, space, stroke, weight } from "./tokens.stylex.ts"
import { labels, localeSource } from "./Locale.ts"
import { cookieConsentLabels } from "./locale/en/cookieConsent.ts"

const { t } = labels(cookieConsentLabels)

// CookieConsent: asks once which cookies a visitor allows, before any but the needed ones are set.
// Reject all and Accept all sit side by side with the same weight, on the first screen; Customize
// lists each kind with a switch, the needed ones always on. Saved, it goes away; a "Cookie settings"
// link in the footer brings the choices back with `open`. The caller keeps the choice (a cookie or
// local storage), closes `open` when it's saved, and sets cookies only for the kinds it allows.
//
//   CookieConsent(h, { props: { categories, value: model.consent, open: model.cookieSettings, policyHref: "/legal/cookies" },
//     onEmit: { RequestedChange: ({ value }) => Msg.SavedConsent({ value }), RequestedClose: () => Msg.ClosedCookieSettings() } })
//
// With `inline` the choices sit in a privacy settings page instead, always showing.
//
// It's a labelled region, not a modal: the page stays usable, and a screen reader finds it by landmark.

export const ConsentCategory = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	/** "Analytics" */
	label: Schema.String,
	/** what it's for, in a sentence: "Counts visits so we know which pages help." */
	description: Schema.optional(Schema.String),
	/** needed to run the site (sign-in, security, the cart): always on, its switch can't turn off */
	required: Schema.optional(Schema.Boolean),
})
export type ConsentCategory = typeof ConsentCategory.Type

/** What a visitor allows, by category id. */
export const Consent = /* @__PURE__ */ Schema.Record(Schema.String, Schema.Boolean)
export type Consent = typeof Consent.Type

export const CookieConsentProps = /* @__PURE__ */ Schema.Struct({
	categories: Schema.Array(ConsentCategory),
	/** the stored choice, or null before the visitor makes one, which shows the notice */
	value: Schema.NullOr(Consent),
	/** shows the choices again after one is stored, for a "Cookie settings" link */
	open: Schema.optional(Schema.Boolean),
	/** the heading; "Cookies" by default */
	title: Schema.optional(Schema.String),
	/** what the notice says; a plain default when left out */
	message: Schema.optional(Schema.String),
	/** the cookie policy, linked after the message */
	policyHref: Schema.optional(Schema.String),
	/** the choices in the page's flow, always showing, for a privacy settings page; else a notice fixed to the bottom of the window */
	inline: Schema.optional(Schema.Boolean),
	/** starts the ids inside it, unique on the page; "cookie-consent" by default */
	id: Schema.optional(Schema.String),
})
export type CookieConsentProps = typeof CookieConsentProps.Type

export const CookieConsentEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** store this choice; needed categories are always true */
	RequestedChange: { value: Consent },
	/** left without saving (Escape or Cancel) after `open` brought it back: set `open` false */
	RequestedClose: {},
})

const CookieConsentMessage = /* @__PURE__ */ UiSchema.TaggedEnum({
	ClickedAcceptAll: {},
	ClickedRejectAll: {},
	ClickedCustomize: {},
	ToggledCategory: { id: Schema.String, on: Schema.Boolean },
	ClickedSave: {},
	ClickedCancel: {},
})

/** Every category on (`true`) or every optional one off (`false`); needed ones stay on. */
export const consentFor = (categories: ReadonlyArray<ConsentCategory>, on: boolean): Consent =>
	Object.fromEntries(categories.map((c) => [c.id, c.required === true || on]))

/** Whether a stored choice allows a category; nothing stored allows only the needed ones. */
export const allows = (categories: ReadonlyArray<ConsentCategory>, value: Consent | null, id: string): boolean =>
	categories.find((c) => c.id === id)?.required === true || value?.[id] === true

// the choices take focus when they open, so the switches are next under Tab
const FocusHeading = /* @__PURE__ */ Mount.make("CookieConsent.FocusHeading", { args: { focus: Schema.Boolean } }, (node: HTMLElement, args) =>
	Effect.sync(() => {
		if (args.focus) node.focus({ preventScroll: true })
	}).pipe(Effect.as(Component.noop)),
)

const rise = stylex.keyframes({ from: { opacity: 0, transform: `translateY(${motion.shift})` }, to: { opacity: 1, transform: "none" } })

const styles = stylex.create({
	root: {
		boxSizing: "border-box",
		display: "grid",
		gap: space.md,
		padding: space.lg,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		borderRadius: corner.card,
		backgroundColor: color.panel,
		color: color.fg,
		fontSize: font.sm,
		lineHeight: leading.body,
	},
	// over the page, at the bottom corner on a wide window and across the bottom on a phone
	fixed: {
		position: "fixed",
		zIndex: 40,
		insetBlockEnd: { default: space.lg, "@media (max-width: 639px)": space.sm },
		insetInlineStart: { default: space.lg, "@media (max-width: 639px)": space.sm },
		insetInlineEnd: { default: null, "@media (max-width: 639px)": space.sm },
		inlineSize: { default: "min(28rem, calc(100vw - 2 * 16px))", "@media (max-width: 639px)": "auto" },
		maxBlockSize: "calc(100dvh - 2 * 16px)",
		overflowY: "auto",
		overscrollBehavior: "contain",
		boxShadow: elevation.menu,
		animationName: rise,
		animationDuration: motion.enter,
		animationTimingFunction: motion.easeOut,
	},
	inline: { maxInlineSize: "36rem" },
	title: { margin: 0, fontSize: font.base, fontWeight: weight.semibold, outline: "none" },
	message: { margin: 0, color: color.muted, overflowWrap: "anywhere" },
	link: { color: color.fg, textUnderlineOffset: 2 },
	list: { display: "grid", margin: 0, padding: 0, listStyle: "none" },
	item: {
		display: "grid",
		gridTemplateColumns: "minmax(0, 1fr) auto",
		alignItems: "start",
		columnGap: space.md,
		rowGap: space.xxs,
		paddingBlock: space.md,
		borderBlockStartWidth: stroke.hairline,
		borderBlockStartStyle: "solid",
		borderBlockStartColor: color.line,
	},
	label: { fontWeight: weight.medium, overflowWrap: "anywhere" },
	description: { gridColumn: "1", margin: 0, color: color.muted, fontSize: font.xs, overflowWrap: "anywhere" },
	always: { color: color.muted, fontSize: font.xs, whiteSpace: "nowrap", paddingBlockStart: space.xxs },
	// Reject all and Accept all share a row and a weight; on a narrow card they stack, still equal
	actions: { display: "flex", flexWrap: "wrap", gap: space.sm },
	equal: { flexGrow: 1, flexBasis: "8rem" },
	wide: { flexGrow: 1, flexBasis: "100%" },
})

/** A cookie notice: Reject all, Accept all and Customize, with a switch for each kind. */
export const CookieConsent = /* @__PURE__ */ Html.component({
	name: "CookieConsent",
	props: CookieConsentProps,
	model: Schema.Struct({ customizing: Schema.Boolean, draft: Consent }),
	message: CookieConsentMessage,
	events: CookieConsentEvents,
	reads: { locale: localeSource },
}).make({
	init: () => ({ customizing: false, draft: {} }),
	update: {
		ClickedAcceptAll: ($) => $.evolve({ customizing: false, draft: {} }).emit(CookieConsentEvents.RequestedChange({ value: consentFor($.props.categories, true) })),
		ClickedRejectAll: ($) => $.evolve({ customizing: false, draft: {} }).emit(CookieConsentEvents.RequestedChange({ value: consentFor($.props.categories, false) })),
		ClickedCustomize: ($) => $.evolve({ customizing: true, draft: {} }),
		ToggledCategory: ($, { id, on }) => $.evolve({ draft: { ...$.model.draft, [id]: on } }),
		ClickedSave: ($) => {
			const value = Object.fromEntries($.props.categories.map((c) => [c.id, c.required === true || ($.model.draft[c.id] ?? $.props.value?.[c.id] ?? false)]))
			return $.evolve({ customizing: false, draft: {} }).emit(CookieConsentEvents.RequestedChange({ value }))
		},
		ClickedCancel: ($) => {
			const next = $.evolve({ customizing: false, draft: {} })
			// reopened from a link: the app closes it; on first ask, back to the notice
			return $.props.value === null ? next : next.emit(CookieConsentEvents.RequestedClose())
		},
	},
	view: (h, model) => {
		const props = h.props
		const base = props.id ?? "cookie-consent"
		const inline = props.inline === true
		const reopened = props.value !== null && props.open === true
		if (!inline && props.value !== null && !reopened) return h.div.attrs({ hidden: "" })
		const choosing = inline || model.customizing || reopened
		// Reject all and Accept all: the same look, side by side, so neither is the easy way out
		const rejectAll = Button(h, { style: styles.equal }).on("click", CookieConsentMessage.ClickedRejectAll()).children(t(h, "cookieConsent.rejectAll"))
		const acceptAll = Button(h, { style: styles.equal }).on("click", CookieConsentMessage.ClickedAcceptAll()).children(t(h, "cookieConsent.acceptAll"))
		return h.section
			.attrs({ "aria-labelledby": `${base}-title`, ...sx(styles.root, inline ? styles.inline : styles.fixed) })
			.on("keydown", ({ key }) => (key === "Escape" && choosing && !inline ? CookieConsentMessage.ClickedCancel() : undefined))
			.children(
				!choosing
					? [
						h.h2.key("notice").attrs({ id: `${base}-title`, ...sx(styles.title) }).children(props.title ?? t(h, "cookieConsent.cookies")),
						h.p.attrs({ dir: "auto", ...sx(styles.message) }).children(
							props.message ?? t(h, "cookieConsent.message"),
							props.policyHref === undefined ? null : [" ", h.a.attrs({ href: props.policyHref, ...sx(styles.link) }).children(t(h, "cookieConsent.policy"))],
						),
						h.div.attrs(sx(styles.actions)).children(
							rejectAll,
							acceptAll,
							Button(h, { emphasis: "ghost", style: styles.wide }).on("click", CookieConsentMessage.ClickedCustomize()).children(t(h, "cookieConsent.customize")),
						),
					]
					: [
						h.h2
							.key("choices")
							.attrs({ id: `${base}-title`, tabindex: "-1", ...sx(styles.title) })
							.onMount(FocusHeading({ focus: !inline }))
							.children(props.title ?? t(h, "cookieConsent.yourChoices")),
						h.ul.attrs(sx(styles.list)).children(
							props.categories.map((c) => {
								const labelId = `${base}-${c.id}-label`
								const descriptionId = c.description === undefined ? undefined : `${base}-${c.id}-description`
								return h.li.key(c.id).attrs(sx(styles.item)).children(
									h.span.attrs({ id: labelId, dir: "auto", ...sx(styles.label) }).children(c.label),
									c.required === true
										? h.span.attrs(sx(styles.always)).children(t(h, "cookieConsent.alwaysOn"))
										: Switch(h, {
											key: c.id,
											checked: model.draft[c.id] ?? props.value?.[c.id] ?? false,
											onToggle: (checked) => CookieConsentMessage.ToggledCategory({ id: c.id, on: checked }),
											field: { id: `${base}-${c.id}`, "aria-labelledby": labelId, "aria-describedby": descriptionId, "aria-invalid": undefined },
										}),
									c.description === undefined ? null : h.p.attrs({ id: descriptionId, dir: "auto", ...sx(styles.description) }).children(c.description),
								)
							}),
						),
						h.div.attrs(sx(styles.actions)).children(
							rejectAll,
							acceptAll,
							Button(h, { tone: "primary", style: styles.wide }).on("click", CookieConsentMessage.ClickedSave()).children(t(h, "cookieConsent.saveChoices")),
							inline ? null : Button(h, { emphasis: "ghost", style: styles.wide }).on("click", CookieConsentMessage.ClickedCancel()).children(t(h, "cookieConsent.cancel")),
						),
					],
			)
	},
})
