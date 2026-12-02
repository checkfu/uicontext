import { UiSchema } from "@effect/ui"
import { Html } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Redacted, Schema } from "effect"
import { SecretField, type SecretFieldProps, ShownOnce, Vault, type VaultItem } from "../../../src/kit/Secret.ts"
import { sx } from "../../../src/Sx.ts"
import { space } from "../../../src/tokens.stylex.ts"
import { gallery, Section } from "../Section.ts"

// Write-only secrets: an empty key, a saved one, a site sign-in with a countdown, a vault, and a
// token shown once. Saving here only records the date: the typed value is dropped.

const NOW = "2026-11-29T16:00:00Z"
const ana = { id: "ana", name: "Ana", kind: "person" } as const
const you = { id: "me", name: "you", kind: "person" } as const

const Message = UiSchema.TaggedEnum({
	SavedKey: {},
	RemovedKey: {},
	ReplacedToken: {},
	RemovedToken: {},
	SignedIn: {},
	CancelledSignIn: {},
	RemovedItem: { id: Schema.String },
	ReplacedItem: { id: Schema.String },
	DismissedToken: {},
})

const items: ReadonlyArray<VaultItem> = [
	{
		id: "gh",
		name: "GITHUB_TOKEN",
		kind: "Token",
		saved: { at: "2026-11-03T15:00:00Z", actor: ana },
		usedBy: "Used by 3 sessions",
		removeWarning: "Sessions that use it fail until it's added again.",
	},
	{
		id: "mail",
		name: "Work email",
		kind: "Login",
		detail: "mail.example.com · ana@example.com",
		saved: { at: "2026-10-01T09:00:00Z" },
		agentNote: { actor: { id: "scout", name: "Scout", kind: "agent" }, body: "Used to file the Monday report." },
		inputs: [{ name: "password", label: "New password for ana@example.com" }],
	},
	{
		id: "card",
		name: "Team card",
		kind: "Card",
		detail: "Visa ending 4242",
		saved: { at: "2026-09-12T12:00:00Z", actor: { id: "ben", name: "Ben", kind: "person" } },
		lockedReason: "Shared by Ben",
	},
]

/** A site sign-in the agent is waiting on: the password goes to the site from the person's own device. */
const signInProps = (state: "open" | "signed-in" | "cancelled"): SecretFieldProps => {
	const props: SecretFieldProps = {
		agentId: "gallery-secret-sign-in",
		label: "Sign in to shop.example.com",
		description: "Your agent is waiting at the sign-in page. The password goes to the site, not to the agent.",
		saved: state === "signed-in" ? { at: NOW } : null,
		inputs: [
			{ name: "username", label: "Email", secret: false, value: "ana@example.com", readonly: true },
			{ name: "password", label: "Password", autocomplete: "current-password" },
		],
		saveLabel: "Sign in",
		expires: "Expires in 4:12",
		cancel: { label: "Cancel" },
	}
	return state === "cancelled"
		? { ...props, closed: "Sign-in cancelled. Ask the agent to try again when you're ready." }
		: props
}

const styles = stylex.create({
	grid: {
		display: "grid",
		gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
		gap: space.lg,
		alignItems: "start",
	},
})

export const SecretSection = Html.component({
	name: "SecretSection",
	model: Schema.Struct({
		keySaved: Schema.NullOr(Schema.String),
		tokenSaved: Schema.String,
		tokenRemoved: Schema.Boolean,
		signIn: Schema.Literals(["open", "signed-in", "cancelled"]),
		removed: Schema.Array(Schema.String),
		replaced: Schema.Array(Schema.String),
		shown: Schema.Boolean,
	}),
	message: Message,
}).make({
	init: () => ({
		keySaved: null,
		tokenSaved: "2026-11-03T15:00:00Z",
		tokenRemoved: false,
		signIn: "open",
		removed: [],
		replaced: [],
		shown: true,
	}),
	update: {
		SavedKey: ($) => $.evolve({ keySaved: NOW }),
		RemovedKey: ($) => $.evolve({ keySaved: null }),
		ReplacedToken: ($) => $.evolve({ tokenSaved: NOW }),
		RemovedToken: ($) => $.evolve({ tokenRemoved: true }),
		SignedIn: ($) => $.evolve({ signIn: "signed-in" }),
		CancelledSignIn: ($) => $.evolve({ signIn: "cancelled" }),
		RemovedItem: ($, { id }) => $.evolve({ removed: [...$.model.removed, id] }),
		ReplacedItem: ($, { id }) => $.evolve({ replaced: [...$.model.replaced, id] }),
		DismissedToken: ($) => $.evolve({ shown: false }),
	},
	view: (h, model) =>
		Section(h, {
			title: "Secret field and vault",
			children: [
				h.div.attrs(sx(styles.grid)).children(
					SecretField(h, {
						key: "key",
						props: {
							agentId: "gallery-secret-key",
							label: "Model provider API key",
							description: "Bring your own key. Sessions on this provider stop if it's removed; nothing falls back.",
							saved: model.keySaved === null ? null : { at: model.keySaved, actor: you, hint: "ends in 9f3c" },
							can: ["edit", "remove"],
							inputs: [{ name: "value", label: "API key", placeholder: "sk-…", pattern: String.raw`\S+` }],
							timeZone: "UTC",
						},
						onEmit: {
							RequestedSave: () => Message.SavedKey(),
							RequestedRemove: () => Message.RemovedKey(),
							RequestedCancel: () => undefined,
						},
					}),
					SecretField(h, {
						key: "token",
						props: {
							agentId: "gallery-secret-token",
							label: "DEPLOY_TOKEN",
							description: "Available while the environment is being prepared, then removed from the machine.",
							saved: model.tokenRemoved ? null : { at: model.tokenSaved, actor: ana },
							usedBy: "Used by 2 setup scripts",
							can: ["edit", "remove"],
							removeWarning: "The 2 setup scripts that use it will fail until it's added again.",
							timeZone: "UTC",
						},
						onEmit: {
							RequestedSave: () => Message.ReplacedToken(),
							RequestedRemove: () => Message.RemovedToken(),
							RequestedCancel: () => undefined,
						},
					}),
					SecretField(h, {
						key: "sign-in",
						props: signInProps(model.signIn),
						onEmit: {
							RequestedSave: () => Message.SignedIn(),
							RequestedRemove: () => undefined,
							RequestedCancel: () => Message.CancelledSignIn(),
						},
					}),
					model.shown &&
						ShownOnce(h, {
							key: "once",
							props: {
								agentId: "gallery-secret-once",
								label: "New personal access token",
								description: "Paste it into your tool's settings. It acts with your permissions.",
								value: Redacted.make("pat_example_7Hq2mV9xRk4LwZ0bN3sT"),
								doneLabel: "Done",
							},
							onEmit: { RequestedDone: () => Message.DismissedToken() },
						}),
				),
				h.div.attrs(sx(gallery.column)).children(
					Vault(h, {
						key: "vault",
						props: {
							agentId: "gallery-vault",
							label: "Vault",
							addLabel: "Add item",
							items: items.flatMap((item) => {
								if (model.removed.includes(item.id)) {
									return []
								}
								return [model.replaced.includes(item.id) ? { ...item, saved: { at: NOW, actor: you } } : item]
							}),
							timeZone: "UTC",
						},
						onEmit: {
							RequestedAdd: () => undefined,
							RequestedReplace: ({ id }) => Message.ReplacedItem({ id }),
							RequestedRemove: ({ id }) => Message.RemovedItem({ id }),
							RequestedRotate: () => undefined,
						},
					}),
				),
			],
		}),
})

/** What agents may do in this section: collected into the docs' allow list (agent.config.ts). */
