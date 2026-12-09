import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { Button, ButtonLink } from "../../../../Button.ts"
import { FormField, Input } from "../../../../FormControls.ts"
import { QueryView } from "../../../../QueryView.ts"
import { sx } from "../../../../Sx.ts"
import { color, corner, font, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { GetInvitation, JoinWorkspace } from "../../queries/Members.ts"
import { todayHref } from "../../routes.ts"
import { BotsLive } from "../../services/Bots.ts"

// `/join/:code`: an invitation link. It says who invited the person, to what and with which role;
// they add their name and join. A link that expired or was used says whom to ask for a new one.

export const JoinPageMessage = UiSchema.TaggedEnum({
	TypedName: { name: Schema.String },
	Submitted: {},
	Joined: {},
	Refused: { reason: Schema.String },
})

const styles = stylex.create({
	page: { display: "grid", placeItems: "center", minHeight: "100%", padding: space.lg, backgroundColor: color.app, boxSizing: "border-box" },
	card: { display: "flex", flexDirection: "column", gap: space.lg, inlineSize: "100%", maxInlineSize: 400, padding: space.xl, boxSizing: "border-box",
		borderWidth: stroke.hairline, borderStyle: "solid", borderColor: color.line, borderRadius: corner.card, backgroundColor: color.panel },
	title: { margin: 0, fontSize: font.xl, fontWeight: weight.semibold, textWrap: "balance" },
	copy: { margin: 0, fontSize: font.sm, color: color.muted, textWrap: "pretty" },
	form: { display: "flex", flexDirection: "column", gap: space.md },
	error: { margin: 0, fontSize: font.sm, color: color.danger },
	open: { alignSelf: "flex-start" },
})

export const JoinPageNoDeps = Html.component({
	name: "JoinPage",
	props: Schema.Struct({ code: Schema.String }),
	model: Schema.Struct({ name: Schema.String, busy: Schema.Boolean, joined: Schema.Boolean, error: Schema.NullOr(Schema.String) }),
	message: JoinPageMessage,
	queries: { invitation: { query: GetInvitation, args: ({ props }) => ({ code: props.code }) } },
	restore: (model) => ({ ...model, busy: false }),
}).make({
	init: () => ({ name: "", busy: false, joined: false, error: null }),
	update: {
		TypedName: ($, { name }) => $.evolve({ name, error: null }),
		Submitted: ($) => {
			if ($.model.busy) return $.model
			if ($.model.name.trim() === "") return $.evolve({ error: "Add your name." })
			return $.evolve({ busy: true, error: null }).run(JoinWorkspace.make({ code: $.props.code, name: $.model.name }).pipe(Command.match({
				onSuccess: () => JoinPageMessage.Joined(),
				onFailure: ({ reason }) => JoinPageMessage.Refused({ reason }),
			})))
		},
		Joined: ($) => $.evolve({ busy: false, joined: true }),
		Refused: ($, { reason }) => $.evolve({ busy: false, error: reason }),
	},
	view: (h, model) => h.main.attrs(sx(styles.page)).children(h.div.attrs(sx(styles.card)).children(QueryView(h, h.queries.invitation, {
		label: "Loading the invitation",
		copy: { Unreachable: "Couldn’t load this invitation." },
		ready: (invite) => {
			if (model.joined) {
				return [
					h.h1.key("title").attrs(sx(styles.title)).children(`You’re in ${invite.workspace}`),
					h.p.key("copy").attrs(sx(styles.copy)).children("Make a bot, or open the ones shared with you."),
					ButtonLink(h, todayHref(), { tone: "primary", style: styles.open }).key("open").children("Open Bots"),
				]
			}
			if (invite.closed !== undefined) {
				return [
					h.h1.key("title").attrs(sx(styles.title)).children("This link no longer works"),
					h.p.key("copy").attrs(sx(styles.copy)).children(`${invite.closed} Ask ${invite.from} for a new one.`),
				]
			}
			return [
				h.h1.key("title").attrs(sx(styles.title)).children(`Join ${invite.workspace}`),
				h.p.key("copy").attrs(sx(styles.copy)).children(
					`${invite.from} invited you as ${invite.role === "Admin" ? "an admin" : `a ${invite.role.toLowerCase()}`}.`,
					invite.email === undefined ? " The link works once." : ` It’s for ${invite.email}.`,
				),
				h.form.key("form").attrs({ "aria-label": `Join ${invite.workspace}`, ...sx(styles.form) }).on("submit", JoinPageMessage.Submitted(), { preventDefault: true }).children(
					FormField(h, { id: "join-name", label: "Your name", ...(model.error === null ? {} : { error: model.error }) }, (attrs) =>
						Input(h).attrs({ ...attrs, autocomplete: "name", autofocus: true }).value(model.name).on("input", ({ value }) => JoinPageMessage.TypedName({ name: value }))),
					Button(h, { tone: "primary", type: "submit" }).attrs({ "aria-disabled": model.busy ? "true" : undefined }).children(model.busy ? "Joining…" : "Join"),
				),
			]
		},
	}))),
})

export const JoinPage = JoinPageNoDeps.pipe(Component.provide(Layer.mergeAll(GetInvitation.layer, JoinWorkspace.layer).pipe(Layer.provide(BotsLive))))
