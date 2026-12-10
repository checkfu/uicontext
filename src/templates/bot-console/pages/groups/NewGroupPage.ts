import { Command, Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Layer, Schema } from "effect"
import { Outcome, pending, pendingOf, refusalOf, refused } from "../../../../domain/Outcome.ts"
import { FormField, Input } from "../../../../FormControls.ts"
import { SidebarButton } from "../../../../AppShell.ts"
import { PersonaAvatar } from "../../../../Persona.ts"
import { sx } from "../../../../Sx.ts"
import { color, corner, density, font, motion, space, stroke, tracking, weight, state } from "../../../../tokens.stylex.ts"
import { FrameIcon } from "../../../../AppFrame.ts"
import { Bot, groupNameOf } from "../../domain/Bot.ts"
import { BotsRoute } from "../../routes.ts"
import { Bots, BotsLive } from "../../services/Bots.ts"
import { formatNumber } from "../../../../domain/Format.ts"
import { localeOf, localeSource } from "../../../../Locale.ts"

// `/new/group`: a conversation with several bots. Pick who's in it and name it. The primary bot is in
// by default, so a question nobody owns still gets an answer.

export const NewGroupPageMessage = UiSchema.TaggedEnum({
	ChangedName: { name: Schema.String },
	ToggledMember: { bot: Schema.String },
	SubmittedGroup: {},
	SucceededCreateGroup: { group: Schema.String },
	FailedCreateGroup: { reason: Schema.String },
})

export class CreateGroup extends Command.Service<CreateGroup>()("bot-console/CreateGroup", {
	args: { name: Schema.String, members: Schema.Array(Schema.String) },
	success: NewGroupPageMessage,
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => ({ name, members }) =>
		bots.createGroup(name, members).pipe(Effect.match({
			onSuccess: ({ id }) => NewGroupPageMessage.SucceededCreateGroup({ group: id }),
			onFailure: ({ reason }) => NewGroupPageMessage.FailedCreateGroup({ reason }),
		}))))
}

const fine = "@media (hover: hover) and (pointer: fine)"
const phone = "@container new-group (max-width: 639px)"

const styles = stylex.create({
	root: { containerName: "new-group", containerType: "inline-size", display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0, minHeight: 0, height: "100%", backgroundColor: color.panel },
	head: { display: "flex", alignItems: "center", gap: space.sm, flexShrink: 0, minHeight: density.header, paddingInline: { default: space.xxl, [phone]: space.sm },
		borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	title: { margin: 0, flexGrow: 1, fontSize: font.sm, fontWeight: weight.medium },
	scroll: { flexGrow: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain" },
	form: { display: "flex", flexDirection: "column", gap: space.xl, width: "100%", maxWidth: 560, marginInline: "auto", boxSizing: "border-box",
		paddingInline: { default: space.xxl, [phone]: space.lg }, paddingBlock: { default: 40, [phone]: space.lg } },
	h2: { margin: 0, fontSize: { default: font.xxl, [phone]: font.xl }, fontWeight: `calc(${weight.semibold} + 50)`, letterSpacing: tracking.display },
	fieldset: { display: "flex", flexDirection: "column", gap: space.xs, margin: 0, padding: 0, borderWidth: 0, minWidth: 0 },
	legend: { padding: 0, marginBottom: space.sm, fontSize: font.sm, fontWeight: weight.semibold },
	member: {
		display: "flex", alignItems: "center", gap: space.md, width: "100%", minWidth: 0, padding: space.md, borderRadius: corner.card, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line,
		backgroundColor: { default: color.panel, [fine]: { default: color.panel, ":hover": color.hover } }, color: color.fg, fontFamily: "inherit", textAlign: "start", cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: stroke.focusGap,
		transitionProperty: "background-color, border-color, transform", transitionDuration: motion.fast, transitionTimingFunction: motion.easeOut,
		transform: { default: "none", ":active": `scale(${motion.press})` },
	},
	picked: { borderColor: color.fg, backgroundColor: { default: color.selected, [fine]: { default: color.selected, ":hover": color.selected } } },
	memberText: { display: "flex", flexDirection: "column", minWidth: 0, flexGrow: 1 },
	memberName: { fontSize: font.sm, fontWeight: weight.semibold },
	memberRole: { fontSize: font.xs, color: color.muted, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	tick: { display: "grid", placeItems: "center", flexShrink: 0, width: 20, height: 20, borderRadius: corner.pill, borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.lineStrong, color: color.panel },
	ticked: { borderColor: color.fg, backgroundColor: color.fg },
	actions: { display: "flex", justifyContent: "flex-end" },
	button: {
		display: "inline-flex", alignItems: "center", gap: space.xs, minHeight: { default: `calc(${density.control} + 4px)`, "@media (pointer: coarse)": 44 }, paddingInline: space.lg, borderRadius: corner.pill, borderWidth: 0,
		backgroundColor: color.fg, color: color.panel, fontFamily: "inherit", fontSize: font.sm, fontWeight: weight.medium, cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` }, outlineOffset: stroke.focusGap, opacity: { default: 1, ":disabled": state.disabled },
		transitionProperty: "transform", transitionDuration: motion.fast, transform: { default: "none", ":active": `scale(${motion.press})` },
	},
	error: { margin: 0, color: color.danger, fontSize: font.sm },
})

const Props = Schema.Struct({ bots: Schema.Array(Bot), sidebarId: Schema.String })
const Model = Schema.Struct({ name: Schema.String, members: Schema.NullOr(Schema.Array(Schema.String)), outcome: Schema.NullOr(Outcome) })

export const NewGroupPageNoDeps = Html.component({
	name: "NewGroupPage",
	props: Props,
	model: Model,
	message: NewGroupPageMessage,
	reads: { locale: localeSource },
	restore: (model) => ({ ...model, outcome: null }),
}).make({
	// members stay null until you pick: the primary bot is in by default
	init: () => ({ name: "", members: null, outcome: null }),
	update: {
		ChangedName: ($, { name }) => $.evolve({ name }),
		ToggledMember: ($, { bot }) => {
			const members = $.model.members ?? $.props.bots.filter((b) => b.primary).map((b) => b.id)
			return $.evolve({ members: members.includes(bot) ? members.filter((m) => m !== bot) : [...members, bot] })
		},
		SubmittedGroup: ($) => {
			if (pendingOf($.model.outcome) !== null) return $.model
			const members = $.model.members ?? $.props.bots.filter((b) => b.primary).map((b) => b.id)
			if (members.length < 2) return $.evolve({ outcome: refused("create", "Pick at least two bots.") })
			const name = groupNameOf($.model.name, members, $.props.bots)
			return $.evolve({ outcome: pending("create") }).run(CreateGroup.make({ name, members: [...members] }))
		},
		SucceededCreateGroup: ($, { group }) => $.evolve({ outcome: null }).run(Router.push(BotsRoute, BotsRoute.Group({ params: { group } })).pipe(Command.asNoop)),
		FailedCreateGroup: ($, { reason }) => $.evolve({ outcome: refused("create", reason) }),
	},
	view: (h, model) => {
		const bots = h.props.bots.filter((b) => !b.paused)
		const members = model.members ?? h.props.bots.filter((b) => b.primary).map((b) => b.id)
		const refusal = refusalOf(model.outcome)
		const count = members.length
		return h.section.attrs({ "aria-labelledby": "new-group-title", ...sx(styles.root) }).children(
			h.header.attrs(sx(styles.head)).children(
				SidebarButton(h, { sidebarId: h.props.sidebarId, label: "Show bots" }),
				h.h1.attrs({ id: "new-group-title", ...sx(styles.title) }).children("New group"),
			),
			h.div.attrs(sx(styles.scroll)).children(
				h.form.attrs({ novalidate: "", ...sx(styles.form) }).on("submit", NewGroupPageMessage.SubmittedGroup(), { preventDefault: true }).children(
					h.h2.attrs(sx(styles.h2)).children("Talk to several bots"),
					FormField(h, { id: "group-name", label: "Name", optional: true }, (attrs) =>
						Input(h).attrs({ ...attrs, autocomplete: "off", placeholder: "Spring launch" }).value(model.name).on("input", ({ value }) => NewGroupPageMessage.ChangedName({ name: value }))),
					h.fieldset.attrs(sx(styles.fieldset)).children(
						h.legend.attrs(sx(styles.legend)).children("Bots"),
						bots.map((b) => {
							const on = members.includes(b.id)
							return h.button.key(b.id).attrs({ type: "button", "aria-pressed": on ? "true" : "false", ...sx(styles.member, on && styles.picked) })
								.on("click", NewGroupPageMessage.ToggledMember({ bot: b.id })).children(
									PersonaAvatar(h, { persona: b.persona, size: "md" }),
									h.span.attrs(sx(styles.memberText)).children(
										h.span.attrs(sx(styles.memberName)).children(b.name),
										h.span.attrs(sx(styles.memberRole)).children(b.primary ? `${b.role} · Primary` : b.role),
									),
									h.span.attrs({ "aria-hidden": "true", ...sx(styles.tick, on && styles.ticked) }).children(on && FrameIcon(h, "check", 12)),
								)
						}),
					),
					refusal !== null && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(refusal),
					h.div.attrs(sx(styles.actions)).children(
						h.button.attrs({ type: "submit", disabled: pendingOf(model.outcome) !== null ? "" : undefined, ...sx(styles.button) })
							.children(`Start group${count >= 2 ? ` with ${formatNumber(count, localeOf(h, undefined) ?? "en-US")} bots` : ""}`),
					),
				),
			),
		)
	},
})

export const NewGroupPage = NewGroupPageNoDeps.pipe(Component.provide(CreateGroup.layer.pipe(Layer.provide(BotsLive))))
