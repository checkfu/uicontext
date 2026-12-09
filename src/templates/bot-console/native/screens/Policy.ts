import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { only } from "../../../../Emit.ts"
import { QueryView } from "../../../../native/QueryView.ts"
import { SettingList } from "../../../../native/SettingList.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { ChangePolicy, WatchPolicy } from "../../queries/Policy.ts"
import { POLICY_READ_ONLY, PolicyChange, policyChangeOf, policyItems } from "../../policy.ts"

// The workspace's policy on a phone: what members may do with bots. Members read it; owners and
// admins change it, and each change goes in the activity log.

const Message = UiSchema.TaggedEnum({
	Requested: { change: PolicyChange },
	Done: {},
	Refused: { reason: Schema.String },
})

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { padding: t.space.xl, gap: t.space.lg, paddingBottom: t.space.xxl },
	lead: { ...t.type.body, color: t.color.muted },
	error: { ...t.type.meta, color: t.color.danger },
} as const))

export const PolicyScreen = Native.component({
	name: "PolicyScreen",
	props: Schema.Struct({}),
	model: Schema.Struct({ busy: Schema.Boolean, refusal: Schema.NullOr(Schema.String) }),
	message: Message,
	reads: { theme: themeSource },
	queries: { policy: { query: WatchPolicy, args: () => ({}) } },
}).make({
	init: () => ({ busy: false, refusal: null }),
	update: {
		Requested: ($, { change }) => ($.model.busy ? $.model : $.evolve({ busy: true, refusal: null }).run(ChangePolicy.make({ change }).pipe(
			Command.match({ onSuccess: () => Message.Done(), onFailure: (e) => Message.Refused({ reason: e.reason }) }),
		))),
		Done: ($) => $.evolve({ busy: false }),
		Refused: ($, { reason }) => $.evolve({ busy: false, refusal: reason }),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const ask = (id: string, value: boolean | string) => {
			const change = policyChangeOf(id, value)
			return change === null ? undefined : Message.Requested({ change })
		}
		return h.scroll.style(s.screen).contentContainerStyle(s.content).children(
			QueryView(h, h.queries.policy, {
				label: "Loading the policy",
				ready: (view) => h.view.style({ gap: themeOf(h).space.lg }).children(
					h.text.style(s.lead).children(view.admin
						? "What members may do with bots. Owners and admins aren't held to it."
						: "What members may do with bots. Owners and admins change it."),
					SettingList(h, {
						key: "policy",
						props: { label: "Policy", items: policyItems(view), ...(view.admin ? {} : { readOnly: POLICY_READ_ONLY }) },
						onEmit: only({ RequestedSwitch: ({ id, on }) => ask(id, on), RequestedChoice: ({ id, value }) => ask(id, value) }),
					}),
					model.refusal !== null && h.text.style(s.error).prop("role", "alert").children(model.refusal),
				),
			}),
		)
	},
})
