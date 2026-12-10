import { Command, Component, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Layer, Schema } from "effect"
import { SidebarButton } from "../../../../AppShell.ts"
import { only } from "../../../../Emit.ts"
import { QueryView } from "../../../../QueryView.ts"
import { SettingList } from "../../../../SettingList.ts"
import { sx } from "../../../../Sx.ts"
import { color, density, font, leading, space, stroke, weight } from "../../../../tokens.stylex.ts"
import { ChangePolicy, WatchPolicy } from "../../queries/Policy.ts"
import { POLICY_READ_ONLY, PolicyChange, policyChangeOf, policyItems } from "../../policy.ts"
import { activityHref, reviewHref } from "../../routes.ts"
import { BotsLive } from "../../services/Bots.ts"

// `/settings/policy`: what members may do with bots: create them, share them with the team, share
// logins. Owners and admins change it and aren't held to it; each change is in the activity log.

const phone = "@container policy (max-width: 639px)"

const styles = stylex.create({
	root: { containerName: "policy", containerType: "inline-size", display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0, minHeight: 0, height: "100%", backgroundColor: color.panel },
	head: { display: "flex", alignItems: "center", gap: space.sm, flexShrink: 0, minHeight: density.header, paddingInline: { default: space.xxl, [phone]: space.sm },
		borderBottomWidth: stroke.hairline, borderBottomStyle: "solid", borderBottomColor: color.line },
	title: { margin: 0, flexGrow: 1, fontSize: font.sm, fontWeight: weight.medium },
	scroll: { flexGrow: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain" },
	body: { display: "flex", flexDirection: "column", gap: space.xl, width: "100%", maxWidth: 720, marginInline: "auto", boxSizing: "border-box", padding: { default: space.xxl, [phone]: space.lg } },
	lead: { margin: 0, fontSize: font.sm, color: color.muted, lineHeight: leading.body },
	link: { color: color.accent },
	error: { margin: 0, fontSize: font.sm, color: color.danger },
})

const PolicyMessage = UiSchema.TaggedEnum({
	Requested: { change: PolicyChange },
	Done: {},
	Refused: { reason: Schema.String },
})

export const PolicyPageNoDeps = Html.component({
	name: "PolicyPage",
	props: Schema.Struct({ sidebarId: Schema.String }),
	model: Schema.Struct({ busy: Schema.Boolean, refusal: Schema.NullOr(Schema.String) }),
	message: PolicyMessage,
	queries: { policy: { query: WatchPolicy, args: () => ({}) } },
}).make({
	init: () => ({ busy: false, refusal: null }),
	update: {
		Requested: ($, { change }) => ($.model.busy ? $.model : $.evolve({ busy: true, refusal: null }).run(ChangePolicy.make({ change }).pipe(
			Command.match({ onSuccess: () => PolicyMessage.Done(), onFailure: (e) => PolicyMessage.Refused({ reason: e.reason }) }),
		))),
		Done: ($) => $.evolve({ busy: false }),
		Refused: ($, { reason }) => $.evolve({ busy: false, refusal: reason }),
	},
	view: (h, model) => {
		const ask = (id: string, value: boolean | string) => {
			const change = policyChangeOf(id, value)
			return change === null ? undefined : PolicyMessage.Requested({ change })
		}
		return h.section.attrs({ "aria-labelledby": "policy-title", ...sx(styles.root) }).children(
			h.header.attrs(sx(styles.head)).children(
				SidebarButton(h, { sidebarId: h.props.sidebarId, label: "Show bots" }),
				h.h1.attrs({ id: "policy-title", ...sx(styles.title) }).children("Policy"),
			),
			h.div.attrs(sx(styles.scroll)).children(h.div.attrs(sx(styles.body)).children(
				QueryView(h, h.queries.policy, {
					label: "Loading the policy",
					copy: { Unreachable: "Couldn’t load the policy." },
					ready: (view) => [
						h.p.key("lead").attrs(sx(styles.lead)).children(view.admin
							? "What members may do with bots. Owners and admins aren't held to it. A change applies at once and goes in the activity log."
							: "What members may do with bots. Owners and admins change it."),
						SettingList(h, {
							key: "policy",
							props: { label: "Policy", agentId: "bots-policy", items: policyItems(view), ...(view.admin ? {} : { readOnly: POLICY_READ_ONLY }) },
							onEmit: only({ RequestedSwitch: ({ id, on }) => ask(id, on), RequestedChoice: ({ id, value }) => ask(id, value) }),
						}),
						model.refusal !== null && h.p.key("refusal").attrs({ role: "alert", ...sx(styles.error) }).children(model.refusal),
						h.p.key("more").attrs(sx(styles.lead)).children(
							"Whether the team requires Auto Review is in ", h.a.attrs({ href: reviewHref(), ...sx(styles.link) }).children("Auto Review"),
							". Every change and refusal is in ", h.a.attrs({ href: activityHref(), ...sx(styles.link) }).children("Activity"), ".",
						),
					],
				}),
			)),
		)
	},
})

export const PolicyPage = PolicyPageNoDeps.pipe(Component.provide(Layer.mergeAll(WatchPolicy.layer, ChangePolicy.layer).pipe(Layer.provide(BotsLive))))
