import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Button } from "../../../../native/Button.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { TextField } from "../../../../native/TextField.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { GetInvitation, JoinWorkspace } from "../../queries/Members.ts"
import { BotsRoute } from "../../routes.ts"

// An invitation link opened on a phone: who invited you, to what, with which role. Add your name and
// join; a link that expired or was used says whom to ask for a new one.

const JoinMessage = UiSchema.TaggedEnum({
	TypedName: { name: Schema.String },
	PressedJoin: {},
	Joined: {},
	Refused: { reason: Schema.String },
	PressedOpen: {},
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { flexGrow: 1, justifyContent: "center", padding: t.space.xl, gap: t.space.lg },
	title: { ...t.type.pageTitle, color: t.color.fg },
	copy: { ...t.type.body, color: t.color.muted },
} as const))

export const JoinScreen = Native.component({
	name: "JoinScreen",
	props: Schema.Struct({ code: Schema.String }),
	model: Schema.Struct({ name: Schema.String, busy: Schema.Boolean, joined: Schema.Boolean, error: Schema.NullOr(Schema.String) }),
	message: JoinMessage,
	reads: { theme: themeSource },
	queries: { invitation: { query: GetInvitation, args: ({ props }) => ({ code: props.code }) } },
}).make({
	init: () => ({ name: "", busy: false, joined: false, error: null }),
	update: {
		TypedName: ($, { name }) => $.evolve({ name, error: null }),
		PressedJoin: ($) => {
			if ($.model.busy) return $.model
			if ($.model.name.trim() === "") return $.evolve({ error: "Add your name." })
			return $.evolve({ busy: true, error: null }).run(JoinWorkspace.make({ code: $.props.code, name: $.model.name }).pipe(Command.match({
				onSuccess: () => JoinMessage.Joined(),
				onFailure: ({ reason }) => JoinMessage.Refused({ reason }),
			})))
		},
		Joined: ($) => $.evolve({ busy: false, joined: true }),
		Refused: ($, { reason }) => $.evolve({ busy: false, error: reason }),
		PressedOpen: ($) => $.run(Router.replace(BotsRoute, BotsRoute.Today()).pipe(Command.asNoop)),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const result = h.queries.invitation
		if (!AsyncResult.isSuccess(result)) return h.view.style(s.screen).children(QueryView(h, result, { label: "Loading the invitation", fill: true, ready: () => null }))
		const invite = result.value
		const body = model.joined
			? [
				h.text.key("title").style(s.title).prop("role", "heading").children(`You’re in ${invite.workspace}`),
				h.text.key("copy").style(s.copy).children("Make a bot, or open the ones shared with you."),
				Button(h, { label: "Open Bots", tone: "accent", onPress: JoinMessage.PressedOpen(), testID: "join-open" }),
			]
			: invite.closed !== undefined
				? [
					h.text.key("title").style(s.title).prop("role", "heading").children("This link no longer works"),
					h.text.key("copy").style(s.copy).children(`${invite.closed} Ask ${invite.from} for a new one.`),
				]
				: [
					h.text.key("title").style(s.title).prop("role", "heading").children(`Join ${invite.workspace}`),
					h.text.key("copy").style(s.copy).children(`${invite.from} invited you as ${invite.role === "Admin" ? "an admin" : `a ${invite.role.toLowerCase()}`}.${invite.email === undefined ? " The link works once." : ` It’s for ${invite.email}.`}`),
					TextField(h, {
						key: "name", label: "Your name", value: model.name, autoCapitalize: "words", autoFocus: true, returnKey: "go",
						...(model.error === null ? {} : { error: model.error }),
						onChange: (name) => JoinMessage.TypedName({ name }), onSubmit: JoinMessage.PressedJoin(), testID: "join-name",
					}),
					Button(h, { label: model.busy ? "Joining…" : "Join", tone: "accent", busy: model.busy, onPress: JoinMessage.PressedJoin(), testID: "join" }),
				]
		return h.scroll.style(s.screen).contentContainerStyle(s.content).keyboardShouldPersistTaps("handled").children(...body)
	},
})
