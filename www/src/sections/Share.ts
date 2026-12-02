import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Redacted, Schema } from "effect"
import { Button } from "../../../src/Button.ts"
import { RoleBadge, Share, ShareEntry, type ShareProps } from "../../../src/kit/Share.ts"
import { sx } from "../../../src/Sx.ts"
import { space } from "../../../src/tokens.stylex.ts"
import { gallery, Section } from "../Section.ts"

// Sharing: a page shared in a dialog (roles capped at the person's own, an inherited group, an
// agent), and an agent's sharing inline for someone who can only look.

const roles = [
	{ value: "view", label: "Can view" },
	{ value: "comment", label: "Can comment" },
	{ value: "edit", label: "Can edit" },
	{ value: "full", label: "Full access" },
]

const start: ReadonlyArray<ShareEntry> = [
	{ id: "ana", name: "Ana Lopez", detail: "ana@example.com", kind: "person", role: "full", lockedReason: "Owner" },
	{ id: "you", name: "Ben Okafor", detail: "ben@example.com", kind: "person", role: "edit", you: true },
	{
		id: "design",
		name: "Design",
		detail: "8 members",
		kind: "group",
		role: "comment",
		source: "Inherited from Projects",
		lockedReason: "Change it on Projects",
	},
	{ id: "scout", name: "Scout", detail: "Agent · acts with this access", kind: "agent", role: "view" },
]

const candidates: NonNullable<ShareProps["candidates"]> = [
	{ id: "cy", name: "Cy Park", detail: "cy@example.com", kind: "person" },
	{ id: "dee", name: "Dee Ruiz", detail: "dee@example.com", kind: "person" },
	{ id: "eng", name: "Engineering", detail: "14 members", kind: "group" },
	{ id: "relay", name: "Relay", detail: "Agent", kind: "agent" },
]

const general = [
	{ value: "invited", label: "Only people invited", description: "Only the people above can open it." },
	{ value: "workspace", label: "Everyone at Acme", description: "Anyone in the workspace can find and open it" },
	{ value: "link", label: "Anyone with the link", lockedReason: "Turned off by your admin" },
]

const Message = UiSchema.TaggedEnum({
	Opened: {},
	Closed: {},
	Added: { id: Schema.String, role: Schema.String },
	Role: { id: Schema.String, role: Schema.String },
	Removed: { id: Schema.String },
	General: { value: Schema.String },
	MadeInvite: {},
})

const styles = stylex.create({
	row: { display: "flex", alignItems: "center", gap: space.md, flexWrap: "wrap" },
	badges: { display: "inline-flex", alignItems: "center", gap: space.sm },
	panel: { inlineSize: "100%" },
})

export const ShareSection = Html.component({
	name: "ShareSection",
	model: Schema.Struct({
		open: Schema.Boolean,
		entries: Schema.Array(ShareEntry),
		general: Schema.String,
		invite: Schema.Boolean,
	}),
	message: Message,
}).make({
	init: () => ({ open: false, entries: start, general: "invited", invite: false }),
	update: {
		Opened: ($) => $.evolve({ open: true }),
		Closed: ($) => $.evolve({ open: false }),
		Added: ($, { id, role }) => {
			const who = candidates.find((c) => c.id === id)
			return who === undefined ? $.model : $.evolve({ entries: [...$.model.entries, { ...who, role }] })
		},
		Role: ($, { id, role }) => $.evolve({ entries: $.model.entries.map((e) => (e.id === id ? { ...e, role } : e)) }),
		Removed: ($, { id }) => $.evolve({ entries: $.model.entries.filter((e) => e.id !== id) }),
		General: ($, { value }) => $.evolve({ general: value }),
		MadeInvite: ($) => $.evolve({ invite: true }),
	},
	view: (h, model) => {
		const onEmit = {
			RequestedAdd: ({ id, role }: { readonly id: string; readonly role: string }) => Message.Added({ id, role }),
			RequestedRole: ({ id, role }: { readonly id: string; readonly role: string }) => Message.Role({ id, role }),
			RequestedRemove: ({ id }: { readonly id: string }) => Message.Removed({ id }),
			RequestedGeneral: ({ value }: { readonly value: string }) => Message.General({ value }),
			RequestedInviteLink: () => Message.MadeInvite(),
			RequestedInvite: () => undefined,
			RequestedClose: () => Message.Closed(),
		}
		const page = {
			objectName: "Q3 launch plan",
			roles,
			maxRole: "edit",
			entries: model.entries,
			candidates: candidates.filter((c) => !model.entries.some((e) => e.id === c.id)),
			defaultRole: "edit",
			general: { value: model.general, options: general, role: "comment" },
			can: ["manage"],
			keepOne: { role: "full", message: "A page needs at least one person with full access." },
			link: "https://example.com/p/q3-launch",
			invite: model.invite
				? { url: Redacted.make("https://example.com/join/7Hq2mV9x"), note: "Joins as Can edit. Expires in 7 days." }
				: { note: "Anyone with the link can join as Can edit." },
		} satisfies Omit<ShareProps, "agentId" | "layout" | "open">
		return Section(h, {
			title: "Share dialog and role badge",
			children: [
				h.div.attrs(sx(gallery.column, styles.panel)).children(
					Share(h, { key: "page", props: { ...page, agentId: "gallery-share-page", layout: "inline" }, onEmit }),
				),
				h.div
					.attrs(sx(styles.row))
					.children(
						Button(h, { emphasis: "outline" }).on("click", Message.Opened()).children("Open in a dialog"),
						h.span.attrs(sx(styles.badges)).children(
							h.span.attrs(sx(gallery.label)).children("Role badges"),
							RoleBadge(h, { label: "Owner" }),
							RoleBadge(h, { label: "Can edit" }),
						),
					),
				Share(h, {
					key: "dialog",
					props: { ...page, agentId: "gallery-share-dialog", layout: "dialog", open: model.open },
					onEmit,
				}),
				h.div.attrs(sx(gallery.column)).children(
					Share(h, {
						key: "inline",
						props: {
							agentId: "gallery-share-agent",
							objectName: "Support triage agent",
							title: "Who can use this agent",
							roles: [
								{ value: "use", label: "Can use" },
								{ value: "configure", label: "Can configure" },
								{ value: "owner", label: "Owner" },
							],
							entries: [
								{ id: "ana", name: "Ana Lopez", kind: "person", role: "owner", lockedReason: "Owner" },
								{ id: "support", name: "Support", detail: "23 members", kind: "group", role: "use" },
								{
									id: "acme",
									name: "acme.com",
									detail: "Everyone with an acme.com email",
									kind: "domain",
									role: "use",
								},
							],
							can: [],
							readOnlyReason: "Only the agent's owner can change who uses it.",
						},
						onEmit,
					}),
				),
			],
		})
	},
})

/** What agents may do in this section: collected into the docs' allow list (agent.config.ts). */
