import { UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Schema } from "effect"
import { afterEach, expect, it } from "vitest"
import { Members, PendingInvitation } from "../../src/Members.ts"
import { find, mount, until } from "./harness.ts"

// Members: revoking an invitation keeps focus in the list, on the invitation that takes its place,
// rather than dropping it on the page.

const Message = UiSchema.TaggedEnum({ RevokedInvitation: { invitation: Schema.String } })

const Host = Html.component({
	name: "MembersFocusHost",
	model: Schema.Struct({ invitations: Schema.Array(PendingInvitation) }),
	message: Message,
}).make({
	init: () => ({
		invitations: [
			{ id: "i1", email: "priya@example.com", role: "member" },
			{ id: "i2", email: "jonas@example.com", role: "member" },
		],
	}),
	update: {
		RevokedInvitation: ($, { invitation }) => $.evolve({ invitations: (all) => all.filter((i) => i.id !== invitation) }),
	},
	view: (h, model) =>
		Members(h, {
			props: {
				people: [{ id: "ada", name: "Ada Lovelace", kind: "person", role: "owner" }],
				roles: [{ value: "owner", label: "Owner" }, { value: "member", label: "Member" }],
				me: "ada",
				invitations: model.invitations,
				invite: { roles: ["member"] },
			},
			onEmit: {
				RequestedRole: () => undefined,
				RequestedRemove: () => undefined,
				RequestedInvite: () => undefined,
				RequestedResend: () => undefined,
				RequestedRevoke: ({ invitation }) => Message.RevokedInvitation({ invitation }),
				RequestedSuspend: () => undefined,
				RequestedRestore: () => undefined,
			},
		}),
})

let dispose = async () => {}
afterEach(() => dispose())

it("keeps focus in the list when an invitation is revoked", async () => {
	const mounted = mount(Host, {})
	dispose = mounted.dispose
	const revoke = await find<HTMLButtonElement>(mounted.root, 'button[aria-label="Revoke the invitation to priya@example.com"]')
	revoke.focus()
	revoke.click()
	await until(() => !mounted.root.textContent?.includes("priya@example.com"), "the invitation is gone")
	await until(
		() => (document.activeElement as HTMLElement | null)?.getAttribute("aria-label")?.includes("jonas@example.com") === true,
		"focus moves to the next invitation",
	)
	expect(document.activeElement).not.toBe(document.body)
})
