import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "../../../agent/Agent.ts"
import { buttonStyle } from "../../../Button.ts"
import { Menu } from "../../../Menu.ts"
import { Popover } from "../../../Popover.ts"
import { sx } from "../../../Sx.ts"
import { color, corner, density, font, motion, space, stroke, weight } from "../../../tokens.stylex.ts"
import { me, nameOf, people, REMIND_WITHIN, Verification, verificationLabel, verificationState, type VerificationState } from "../domain/Doc.ts"
import { formatCount } from "../../../domain/Format.ts"
import { iconStroke } from "../../../IconStroke.ts"
import { formatTime } from "../../../domain/Time.ts"
import { anchorName } from "../../../Anchor.ts"
import { only } from "../../../Emit.ts"
import { localeSource } from "../../../Locale.ts"

// A wiki page's trust: who owns it, and whether someone verified it is still right, and until when.
// The badge opens "Verify page": for 90 days, for 30 days, with no end, or until a picked date. A
// verification that has run out, or runs out within a week, turns amber; its owner sees a reminder
// above the page to check it and verify again. The owner changes from the owner menu.

const DAY = 86_400_000

const day = (iso: string, withYear = false) =>
	formatTime(Date.parse(iso), { locale: "en" }, { month: "short", day: "numeric", ...(withYear ? { year: "numeric" } : {}) })
const plus = (now: string, days: number) => new Date(Date.parse(now) + days * DAY).toISOString()

export { REMIND_WITHIN, verificationLabel, verificationState, type VerificationState }

export const VerifiedBadgeMessage = UiSchema.TaggedEnum({
	ToggledVerifyMenu: { open: Schema.Boolean },
	ClickedVerifyFor: { days: Schema.NullOr(Schema.Number) },
	UpdatedPickedDate: { date: Schema.String },
	SubmittedPickedDate: {},
	ClickedRemoveVerification: {},
	PickedOwner: { person: Schema.String },
})

export const VerifiedBadgeEvents = UiSchema.TaggedEnum({
	/** verify until this time; null verifies with no end */
	RequestedVerify: { until: Schema.NullOr(Schema.String) },
	RequestedUnverify: {},
	RequestedOwner: { person: Schema.String },
})

const VerifiedBadgeProps = Schema.Struct({
	page: Schema.String,
	verification: Schema.optional(Verification),
	owner: Schema.String,
	now: Schema.String,
})
type VerifiedBadgeProps = typeof VerifiedBadgeProps.Type

const VerifiedBadgeModel = Schema.Struct({ open: Schema.Boolean, date: Schema.String })
type VerifiedBadgeModel = typeof VerifiedBadgeModel.Type

const VerifiedAgent = Agent.contract({
	component: "VerifiedBadge",
	message: VerifiedBadgeMessage,
	id: (props: VerifiedBadgeProps) => `doc-workspace-verify:${props.page}`,
	label: () => "Verification",
	snapshot: {
		schema: Schema.Struct({ state: Schema.String, until: Schema.NullOr(Schema.String), owner: Schema.String }),
		from: (_model: VerifiedBadgeModel, props) => ({ state: verificationState(props.verification, props.now), until: props.verification?.until ?? null, owner: props.owner }),
	},
	actions: {
		ClickedVerifyFor: { description: "Verify the page for a number of days (30 or 90), or with no end (null)" },
		ClickedRemoveVerification: { description: "Remove the page's verification", enabled: (_m, props) => props.verification !== undefined },
		PickedOwner: { description: "Make a person (by id) the page's owner" },
	},
})

const styles = stylex.create({
	row: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm, marginBlock: space.md },
	badge: {
		display: "inline-flex", alignItems: "center", gap: space.sm, minHeight: { default: 28, "@media (pointer: coarse)": density.control }, paddingInline: space.md,
		borderWidth: 0, borderRadius: corner.pill, fontFamily: "inherit", fontSize: font.sm, fontWeight: weight.medium, cursor: "pointer",
		transform: { default: null, ":active": `scale(${motion.press})` }, transitionProperty: "transform, background-color", transitionDuration: motion.fast, transitionTimingFunction: motion.easeOut,
		outline: { default: "none", ":focus-visible": `2px solid ${color.focusRing}` }, outlineOffset: 2,
	},
	verified: { color: color.info, backgroundColor: `color-mix(in srgb, ${color.info} 12%, transparent)` },
	warn: { color: color.warning, backgroundColor: `color-mix(in srgb, ${color.warning} 13%, transparent)` },
	none: { color: color.muted, backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } }, boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.lineStrong}` },
	seal: { flexShrink: 0 },
	menu: { display: "grid", gap: space.xxs, minWidth: 240, padding: space.xs },
	menuTitle: { margin: 0, paddingInline: space.md, paddingTop: space.sm, paddingBottom: space.xs, color: color.faint, fontSize: font.xs, fontWeight: weight.medium },
	option: {
		display: "grid", gridTemplateColumns: "20px minmax(0, 1fr)", columnGap: space.md, alignItems: "center", width: "100%",
		minHeight: { default: `calc(${density.control} + 4px)`, "@media (pointer: coarse)": 44 }, paddingBlock: space.sm, paddingInline: space.md, borderWidth: 0, borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover }, ":focus-visible": color.hover }, color: color.fg,
		fontFamily: "inherit", fontSize: font.sm, textAlign: "start", cursor: "pointer", outline: { default: "none", ":focus-visible": "2px solid transparent" }, outlineOffset: -2,
	},
	optionDetail: { gridColumn: "2", color: color.faint, fontSize: font.xs, fontVariantNumeric: "tabular-nums" },
	pick: { display: "flex", gap: space.sm, paddingInline: space.md, paddingBlock: space.xs },
	date: { flexGrow: 1, minWidth: 0, height: 30, paddingInline: space.sm, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.lineStrong,
		borderRadius: corner.control, backgroundColor: color.panel, color: color.fg, fontFamily: "inherit", fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" }, colorScheme: "light dark" },
	sep: { height: 1, marginBlock: space.xs, backgroundColor: color.line, borderWidth: 0 },
	danger: { color: color.danger },
	reminder: {
		display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: space.md, marginBlock: space.md,
		paddingBlock: space.md, paddingInline: space.lg, borderRadius: corner.control, color: color.fg, fontSize: font.sm, lineHeight: 1.5,
		backgroundColor: `color-mix(in srgb, ${color.warning} 9%, transparent)`, boxShadow: `inset 0 0 0 1px color-mix(in srgb, ${color.warning} 25%, transparent)`,
	},
	reminderText: { margin: 0, minWidth: 0, flexBasis: 280, flexGrow: 1 },
})

/** A seal with a check, the verified mark. */
const Seal = <M>(h: Html.H<M>) => h.svg.attrs({ width: "15", height: "15", viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", "stroke-width": "2", "stroke-linecap": "round", "stroke-linejoin": "round", "aria-hidden": "true", ...sx(iconStroke.w200, styles.seal) })
	.children(h.path.attr("d", "M12 2.5 14.3 4.3 17.2 4 18.3 6.8 21 8 20.7 10.9 22.5 13.2 20.7 15.5 21 18.4 18.3 19.6 17.2 22.4 14.3 22.1 12 23.9 9.7 22.1 6.8 22.4 5.7 19.6 3 18.4 3.3 15.5 1.5 13.2 3.3 10.9 3 8 5.7 6.8 6.8 4 9.7 4.3Z"), h.path.attr("d", "m8.5 13 2.5 2.5 4.5-5"))

export const VerifiedBadge = Html.component({
	name: "VerifiedBadge",
	props: VerifiedBadgeProps,
	model: VerifiedBadgeModel,
	message: VerifiedBadgeMessage,
	events: VerifiedBadgeEvents,
	reads: { locale: localeSource },
	restore: (model) => ({ ...model, open: false }),
}).make({
	init: () => ({ open: false, date: "" }),
	subscriptions: ($) => [VerifiedAgent($)],
	update: {
		ToggledVerifyMenu: ($, { open }) => $.evolve({ open }),
		ClickedVerifyFor: ($, { days }) => $.evolve({ open: false }).emit(VerifiedBadgeEvents.RequestedVerify({ until: days === null ? null : plus($.props.now, days) })),
		UpdatedPickedDate: ($, { date }) => $.evolve({ date }),
		SubmittedPickedDate: ($) => {
			const at = Date.parse(`${$.model.date}T23:59:00`)
			if (Number.isNaN(at) || at <= Date.parse($.props.now)) return $.model
			return $.evolve({ open: false, date: "" }).emit(VerifiedBadgeEvents.RequestedVerify({ until: new Date(at).toISOString() }))
		},
		ClickedRemoveVerification: ($) => $.evolve({ open: false }).emit(VerifiedBadgeEvents.RequestedUnverify()),
		PickedOwner: ($, { person }) => $.emit(VerifiedBadgeEvents.RequestedOwner({ person })),
	},
	view: (h, model) => {
		const { page, verification, owner, now } = h.props
		const state = verificationState(verification, now)
		const id = `verify-${page}`
		const minDate = plus(now, 1).slice(0, 10)
		const option = (days: number | null, label: string, detail: string | null, glyph: string) =>
			h.button.key(label).attrs({ type: "button", ...sx(styles.option) }).on("click", VerifiedBadgeMessage.ClickedVerifyFor({ days })).children(
				h.span.attrs({ "aria-hidden": "true" }).children(glyph),
				h.span.children(label),
				detail !== null && h.span.attrs(sx(styles.optionDetail)).children(detail),
			)
		const mine = owner === me.id
		const left = verification?.until == null ? 0 : Math.ceil((Date.parse(verification.until) - Date.parse(now)) / DAY)
		return h.div.children(
			mine && (state === "expired" || state === "expiring") && h.div.attrs({ role: "note", ...sx(styles.reminder) }).children(
				h.p.attrs(sx(styles.reminderText)).children(state === "expired"
					? "Your verification of this page has run out. Check it’s still right, then verify it again."
					: `Your verification of this page runs out in ${formatCount(left, "day")}. Check it’s still right, then verify it again.`),
				h.button.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm" })) }).on("click", VerifiedBadgeMessage.ClickedVerifyFor({ days: 90 })).children("Verify for 90 days"),
			),
			h.div.attrs(sx(styles.row)).children(
				h.button.attrs({
					type: "button", popovertarget: id, "aria-haspopup": "dialog", "aria-expanded": `${model.open}`,
					...sx(styles.badge, state === "verified" ? styles.verified : state === "none" ? styles.none : styles.warn, anchorName(id)),
				}).children(state === "none" ? "" : Seal(h), state === "none" ? "Verify page" : verificationLabel(verification, now)),
				Popover(h, {
					id, open: model.open, label: "Verify page", placement: "bottom-start",
					onOpenChange: (open) => VerifiedBadgeMessage.ToggledVerifyMenu({ open }),
					children: [h.div.attrs(sx(styles.menu)).children(
						h.p.attrs(sx(styles.menuTitle)).children(verification === undefined ? "Verify page" : `Verified by ${nameOf(verification.by)} on ${day(verification.at)}`),
						option(90, "For 90 days", `Until ${day(plus(now, 90), true)}`, "⏰"),
						option(30, "For 30 days", `Until ${day(plus(now, 30), true)}`, "⏰"),
						option(null, "Indefinitely", null, "∞"),
						h.form.attrs({ "aria-label": "Pick a date", ...sx(styles.pick) }).on("submit", VerifiedBadgeMessage.SubmittedPickedDate(), { preventDefault: true }).children(
							h.input.attrs({ type: "date", "aria-label": "Verify until", min: minDate, ...sx(styles.date) }).value(model.date)
								.on("input", ({ value }) => VerifiedBadgeMessage.UpdatedPickedDate({ date: value })),
							h.button.attrs({ type: "submit", disabled: model.date === "" || model.date < minDate ? "" : undefined, ...sx(...buttonStyle({ size: "sm" })) }).children("Verify"),
						),
						verification !== undefined && h.hr.attrs(sx(styles.sep)),
						verification !== undefined && h.button.attrs({ type: "button", ...sx(styles.option, styles.danger) })
							.on("click", VerifiedBadgeMessage.ClickedRemoveVerification()).children(h.span.attrs({ "aria-hidden": "true" }).children("✕"), h.span.children("Remove verification")),
					)],
				}),
				Menu(h, {
					key: "owner",
					props: {
						label: `Owner: ${nameOf(owner)}`, emphasis: "ghost", size: "sm",
						entries: [{ _tag: "Radio", group: "owner", label: "Owner", value: owner, options: people.filter((p) => p.kind === "person").map((p) => ({ value: p.id, label: p.name })) }],
					},
					onEmit: only({ RequestedPickRadio: ({ value }) => VerifiedBadgeMessage.PickedOwner({ person: value }) }),
				}),
			),
		)
	},
})
