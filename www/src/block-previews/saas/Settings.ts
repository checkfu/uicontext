import { Command, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { Redacted, Schema } from "effect"
import { ApiAccess, type ApiKey, ApiKeys } from "../../../../src/blocks/saas/ApiKeys.ts"
import { DangerZone } from "../../../../src/blocks/saas/DangerZone.ts"
import { NotificationSettings } from "../../../../src/blocks/saas/NotificationSettings.ts"
import { ProfileSettings } from "../../../../src/blocks/saas/ProfileSettings.ts"
import { type Session, SecuritySettings } from "../../../../src/blocks/saas/SecuritySettings.ts"
import { TeamSettings } from "../../../../src/blocks/saas/TeamSettings.ts"
import { accepted, Outcome, pending, refused } from "../../../../src/domain/Outcome.ts"
import type { Member } from "../../../../src/Members.ts"
import { previewState, Settle, worstCase } from "./sample.ts"
import { only } from "../../../../src/Emit.ts"

const Settled = { CompletedSettle: (request: string) => ({ _tag: "CompletedSettle" as const, request }) }
const settle = (request: string, ms = 800) => Settle.make({ request, ms }).pipe(Command.map((request) => Settled.CompletedSettle(request)))

// ---------------------------------------------------------------------------
// Profile: a name of "taken" is refused, so the save bar's error is one edit away

const ProfileModel = Schema.Struct({
	name: Schema.String,
	title: Schema.String,
	zone: Schema.String,
	photo: Schema.NullOr(Schema.String),
	outcome: Schema.NullOr(Outcome),
	pendingEmail: Schema.NullOr(Schema.String),
	draft: Schema.Struct({ name: Schema.String, title: Schema.String, zone: Schema.String }),
})

const ProfileMessage = UiSchema.TaggedEnum({
	RequestedSave: { name: Schema.String, title: Schema.String, zone: Schema.String },
	RequestedPhoto: { url: Schema.String },
	RequestedRemovePhoto: {},
	RequestedEmailChange: { email: Schema.String },
	CompletedSettle: { request: Schema.String },
})

export const ProfileSettingsPreview = Html.component({ name: "ProfileSettingsPreview", model: ProfileModel, message: ProfileMessage }).make({
	init: () => ({
		name: worstCase ? "Maximiliana Oyelaran-Featherstonehaugh" : "Ada Okafor",
		title: worstCase ? "Senior Director of North American Freight Operations and Partner Logistics" : "Product designer",
		zone: "Europe/Lisbon",
		photo: null,
		outcome: null,
		pendingEmail: null,
		draft: { name: "", title: "", zone: "" },
	}),
	update: {
		RequestedSave: ($, draft) => $.evolve({ outcome: pending("save"), draft }).run(settle("save")),
		RequestedPhoto: ($, { url }) => $.evolve({ outcome: pending("photo"), photo: url }).run(settle("photo", 1200)),
		RequestedRemovePhoto: ($) => $.evolve({ outcome: pending("remove-photo") }).run(settle("remove-photo", 500)),
		RequestedEmailChange: ($, { email }) => $.evolve({ outcome: pending("email"), pendingEmail: email }).run(settle("email")),
		CompletedSettle: ($, { request }) =>
			request === "save"
				? $.model.draft.name.toLowerCase() === "taken"
					? $.evolve({ outcome: refused(request, "Someone in this workspace already uses that name. Add a last initial.") })
					: $.evolve({ outcome: accepted(request), name: $.model.draft.name, title: $.model.draft.title, zone: $.model.draft.zone })
				: request === "remove-photo"
					? $.evolve({ outcome: accepted(request), photo: null })
					: $.evolve({ outcome: accepted(request) }),
	},
	view: (h, model) =>
		ProfileSettings(h, {
			props: {
				profile: {
					id: "ada",
					name: model.name,
					title: model.title,
					email: worstCase ? "maximiliana.oyelaran-featherstonehaugh@consolidated-logistics-holdings.example" : "ada@larkspur.studio",
					zone: model.zone,
					...(model.photo === null ? {} : { photo: model.photo }),
				},
				now: "2026-12-01T12:00:00Z",
				outcome: model.outcome,
				pendingEmail: model.pendingEmail,
			},
			onEmit: {
				RequestedSave: (draft) => ProfileMessage.RequestedSave(draft),
				// a real app uploads the file and passes back its URL; the preview shows it from memory
				RequestedPhoto: ({ file }) => ProfileMessage.RequestedPhoto({ url: URL.createObjectURL(file) }),
				RequestedRemovePhoto: () => ProfileMessage.RequestedRemovePhoto(),
				RequestedEmailChange: ({ email }) => ProfileMessage.RequestedEmailChange({ email }),
			},
		}),
})

// ---------------------------------------------------------------------------
// Security

const sessionsFor = (many: boolean): ReadonlyArray<Session> => {
	const base: ReadonlyArray<Session> = [
		{ id: "s1", device: "laptop", name: "Safari on macOS", where: "Lisbon, Portugal · 85.240.12.4", lastActive: "Active now", current: true },
		{ id: "s2", device: "phone", name: "Tidewater on a phone", where: "Lisbon, Portugal · 85.240.12.9", lastActive: "2 hours ago" },
		{ id: "s3", device: "laptop", name: "Chrome on Windows", where: "Porto, Portugal · 94.61.3.120", lastActive: "Yesterday" },
	]
	if (!many) return base
	const cities = ["São Paulo, Brazil", "Kraków, Poland", "Ōsaka, Japan", "Reykjavík, Iceland", "Nairobi, Kenya", "Montréal, Canada", "Ho Chi Minh City, Vietnam", "Santiago de Compostela, Spain"]
	return [...base, ...cities.map((city, i) => ({ id: `x${i}`, device: i % 2 === 0 ? "globe" as const : "phone" as const, name: i % 2 === 0 ? "Firefox on Linux" : "Tidewater for Android", where: `${city} · 203.0.113.${10 + i}`, lastActive: `${i + 2} days ago` }))]
}

const SecurityMessage = UiSchema.TaggedEnum({
	RequestedRemovePasskey: { id: Schema.String },
	RequestedSignOut: { id: Schema.String },
	RequestedSignOutOthers: {},
	RequestedTurnOffTwoFactor: {},
	RequestedSetUpTwoFactor: {},
	RequestedAddPasskey: {},
	CompletedSettle: { request: Schema.String },
})

export const SecuritySettingsPreview = Html.component({
	name: "SecuritySettingsPreview",
	model: Schema.Struct({ outcome: Schema.NullOr(Outcome), gone: Schema.Array(Schema.String), passkeys: Schema.Array(Schema.String), twoFactor: Schema.Boolean }),
	message: SecurityMessage,
}).make({
	init: () => ({ outcome: null, gone: [], passkeys: ["pk1", "pk2"], twoFactor: true }),
	update: {
		RequestedRemovePasskey: ($, { id }) => $.evolve({ outcome: pending(`remove-passkey:${id}`) }).run(settle(`remove-passkey:${id}`)),
		RequestedSignOut: ($, { id }) => $.evolve({ outcome: pending(`sign-out:${id}`) }).run(settle(`sign-out:${id}`)),
		RequestedSignOutOthers: ($) => $.evolve({ outcome: pending("sign-out-others") }).run(settle("sign-out-others", 1000)),
		RequestedTurnOffTwoFactor: ($) => $.evolve({ outcome: pending("two-factor-off") }).run(settle("two-factor-off")),
		RequestedSetUpTwoFactor: ($) => $.evolve({ twoFactor: true }),
		RequestedAddPasskey: ($) => $.evolve({ outcome: pending("add-passkey") }).run(settle("add-passkey", 1200)),
		CompletedSettle: ($, { request }) => {
			const done = $.evolve({ outcome: accepted(request) })
			if (request.startsWith("remove-passkey:")) return $.evolve({ outcome: accepted(request), passkeys: (list) => list.filter((p) => p !== request.slice(15)) })
			if (request.startsWith("sign-out:")) return $.evolve({ outcome: accepted(request), gone: (list) => [...list, request.slice(9)] })
			if (request === "sign-out-others") return $.evolve({ outcome: accepted(request), gone: sessionsFor(true).filter((s) => s.current !== true).map((s) => s.id) })
			if (request === "two-factor-off") return $.evolve({ outcome: accepted(request), twoFactor: false })
			if (request === "add-passkey") return $.evolve({ outcome: refused(request, "This preview can’t make a passkey. In your app, your device asks for your fingerprint, face or screen lock.") })
			return done
		},
	},
	view: (h, model) => {
		const allPasskeys = [
			{ id: "pk1", name: "Work laptop", detail: "Added Mar 3, 2026 · used today" },
			{ id: "pk2", name: "Phone", detail: "Added Aug 19, 2026 · used last week" },
		]
		return SecuritySettings(h, {
			props: {
				passwordChanged: "Changed 4 months ago",
				twoFactor: model.twoFactor ? { on: true, method: "Authenticator app", codesLeft: 8 } : { on: false },
				passkeys: previewState("") === "empty" ? [] : allPasskeys.filter((p) => model.passkeys.includes(p.id)),
				sessions: sessionsFor(worstCase).filter((s) => !model.gone.includes(s.id)),
				outcome: model.outcome,
			},
			onEmit: only({
				RequestedSetUpTwoFactor: () => SecurityMessage.RequestedSetUpTwoFactor(),
				RequestedTurnOffTwoFactor: () => SecurityMessage.RequestedTurnOffTwoFactor(),
				RequestedAddPasskey: () => SecurityMessage.RequestedAddPasskey(),
				RequestedRemovePasskey: ({ id }) => SecurityMessage.RequestedRemovePasskey({ id }),
				RequestedSignOut: ({ id }) => SecurityMessage.RequestedSignOut({ id }),
				RequestedSignOutOthers: () => SecurityMessage.RequestedSignOutOthers(),
			}),
		})
	},
})

// ---------------------------------------------------------------------------
// Notifications: changes apply at once

const channels = [{ id: "app", label: "In app" }, { id: "email", label: "Email" }, { id: "push", label: "Phone" }]
const groups = [
	{ title: "Your work", events: [
		{ id: "assigned", label: "Assigned to you", description: "A task or review is now yours." },
		{ id: "mentions", label: "Mentions", description: "Someone @mentions you or your team." },
		{ id: "comments", label: "Comments", description: "Replies on things you created or follow." },
		{ id: "due", label: "Due dates", description: "A day before something of yours is due." },
	] },
	{ title: "Workspace", events: [
		{ id: "joined", label: "New members", description: "Someone accepts an invitation." },
		{ id: "billing", label: "Billing", description: "Receipts, failed payments and plan changes.", locked: { channels: ["email"], reason: "Owners always get billing email." } },
	] },
]

const NotifyMessage = UiSchema.TaggedEnum({ RequestedChange: { keys: Schema.Array(Schema.String), on: Schema.Boolean }, RequestedDigest: { digest: Schema.String } })

export const NotificationSettingsPreview = Html.component({
	name: "NotificationSettingsPreview",
	model: Schema.Struct({ on: Schema.Array(Schema.String), digest: Schema.String }),
	message: NotifyMessage,
}).make({
	init: () => ({ on: ["assigned:app", "assigned:email", "assigned:push", "mentions:app", "mentions:push", "comments:app", "due:app", "due:email", "joined:app", "billing:email", "billing:app"], digest: "daily" }),
	update: {
		RequestedChange: ($, { keys, on }) => $.evolve({ on: (list) => (on ? [...new Set([...list, ...keys])] : list.filter((k) => !keys.includes(k))) }),
		RequestedDigest: ($, { digest }) => $.evolve({ digest }),
	},
	view: (h, model) =>
		NotificationSettings(h, {
			props: {
				channels,
				groups,
				on: model.on,
				digest: model.digest,
				digestOptions: [{ value: "never", label: "Never" }, { value: "daily", label: "Every morning" }, { value: "weekly", label: "Monday mornings" }],
			},
			onEmit: {
				RequestedChange: ({ keys, on }) => NotifyMessage.RequestedChange({ keys, on }),
				RequestedDigest: ({ digest }) => NotifyMessage.RequestedDigest({ digest }),
			},
		}),
})

// ---------------------------------------------------------------------------
// Team

const people = (many: boolean): ReadonlyArray<Member> => {
	const base: ReadonlyArray<Member> = [
		{ id: "ada", name: "Ada Okafor", kind: "person", email: "ada@larkspur.studio", role: "owner" },
		{ id: "marcus", name: "Marcus Chen", kind: "person", email: "marcus@larkspur.studio", role: "admin" },
		{ id: "priya", name: "Priya Raman", kind: "person", email: "priya@larkspur.studio", role: "member" },
		{ id: "lena", name: "Lena Fischer", kind: "person", email: "lena@larkspur.studio", role: "member" },
		// eleven people on twelve seats, as the billing page and checkout count them; the guest takes none
		{ id: "sven", name: "Sven Halvorsen", kind: "person", email: "sven@larkspur.studio", role: "admin" },
		{ id: "amara", name: "Amara Nwosu", kind: "person", email: "amara@larkspur.studio", role: "member" },
		{ id: "diego", name: "Diego Ferreira", kind: "person", email: "diego@larkspur.studio", role: "member" },
		{ id: "hana", name: "Hana Kobayashi", kind: "person", email: "hana@larkspur.studio", role: "member" },
		{ id: "noor", name: "Noor Aziz", kind: "person", email: "noor@larkspur.studio", role: "member" },
		{ id: "jonah", name: "Jonah Weiss", kind: "person", email: "jonah@larkspur.studio", role: "member" },
		{ id: "ines", name: "Inês Duarte", kind: "person", email: "ines@larkspur.studio", role: "member" },
		{ id: "tomas", name: "Tomás Ibáñez", kind: "person", email: "tomas@larkspur.studio", role: "guest" },
	]
	if (!many) return base
	return [...base, { id: "max", name: "Maximiliana Oyelaran-Featherstonehaugh", kind: "person", email: "maximiliana.oyelaran-featherstonehaugh@consolidated-logistics-holdings.example", role: "member" }, ...Array.from({ length: 40 }, (_, i) => ({ id: `p${i}`, name: `Teammate ${i + 1}`, kind: "person" as const, email: `teammate${i + 1}@larkspur.studio`, role: "member" }))]
}

const TeamMessage = UiSchema.TaggedEnum({
	RequestedInvite: { email: Schema.String, role: Schema.String },
	RequestedRole: { person: Schema.String, role: Schema.String },
	RequestedRemove: { person: Schema.String },
	RequestedRevoke: { invitation: Schema.String },
	CompletedSettle: { request: Schema.String },
})

export const TeamSettingsPreview = Html.component({
	name: "TeamSettingsPreview",
	model: Schema.Struct({
		outcome: Schema.NullOr(Outcome),
		roles: Schema.Record(Schema.String, Schema.String),
		removed: Schema.Array(Schema.String),
		invites: Schema.Array(Schema.Struct({ id: Schema.String, email: Schema.String, role: Schema.String })),
		pendingRole: Schema.NullOr(Schema.Struct({ person: Schema.String, role: Schema.String })),
		pendingRemove: Schema.NullOr(Schema.String),
		pendingInvite: Schema.NullOr(Schema.Struct({ email: Schema.String, role: Schema.String })),
	}),
	message: TeamMessage,
}).make({
	init: () => ({ outcome: null, roles: {}, removed: [], invites: [{ id: "i1", email: "sam@larkspur.studio", role: "member" }], pendingRole: null, pendingRemove: null, pendingInvite: null }),
	update: {
		RequestedInvite: ($, invite) => $.evolve({ outcome: pending("invite"), pendingInvite: invite }).run(settle("invite")),
		RequestedRole: ($, change) => $.evolve({ outcome: pending(change.person), pendingRole: change }).run(settle(change.person, 600)),
		RequestedRemove: ($, { person }) => $.evolve({ outcome: pending(person), pendingRemove: person }).run(settle(person, 600)),
		RequestedRevoke: ($, { invitation }) => $.evolve({ invites: (list) => list.filter((i) => i.id !== invitation) }),
		CompletedSettle: ($, { request }) => {
			const m = $.model
			if (request === "invite" && m.pendingInvite !== null) {
				const invite = m.pendingInvite
				return invite.email.endsWith("@competitor.example")
					? $.evolve({ outcome: refused(request, "Only addresses at larkspur.studio can join. Ask an owner to allow other domains.") })
					: $.evolve({ outcome: accepted(request), invites: (list) => [...list, { id: `i${list.length + 2}`, ...invite }], pendingInvite: null })
			}
			if (m.pendingRemove === request) return $.evolve({ outcome: accepted(request), removed: (list) => [...list, request], pendingRemove: null })
			if (m.pendingRole !== null && m.pendingRole.person === request) {
				const change = m.pendingRole
				return $.evolve({ outcome: accepted(request), roles: (r) => ({ ...r, [change.person]: change.role }), pendingRole: null })
			}
			return $.evolve({ outcome: accepted(request) })
		},
	},
	view: (h, model) => {
		const list = people(worstCase).filter((p) => !model.removed.includes(p.id)).map((p) => ({ ...p, role: model.roles[p.id] ?? p.role }))
		return TeamSettings(h, {
			props: {
				people: list,
				roles: [
					{ value: "owner", label: "Owner", description: "Everything, including billing and deleting the workspace." },
					{ value: "admin", label: "Admin", description: "Manage members, settings and integrations." },
					{ value: "member", label: "Member", description: "Create and edit projects." },
					{ value: "guest", label: "Guest", description: "Only the projects shared with them." },
				],
				me: "ada",
				editable: list.filter((p) => p.id !== "ada").map((p) => p.id),
				removable: list.filter((p) => p.id !== "ada").map((p) => p.id),
				invitations: model.invites.map((i) => ({ ...i, sent: "Sent today by Ada" })),
				inviteRoles: ["member", "admin", "guest"],
				seats: { used: list.filter((p) => p.role !== "guest").length, limit: worstCase ? 50 : 12 },
				invitation: model.outcome?._tag === "Accepted" && model.outcome.request === "invite" ? Redacted.make("https://tidewater.app/join/7Qm2-k9Xp") : null,
				outcome: model.outcome,
			},
			onEmit: only({
				RequestedInvite: (invite) => TeamMessage.RequestedInvite(invite),
				RequestedRole: (change) => TeamMessage.RequestedRole(change),
				RequestedRemove: ({ person }) => TeamMessage.RequestedRemove({ person }),
				RequestedRevoke: ({ invitation }) => TeamMessage.RequestedRevoke({ invitation }),
			}),
		})
	},
})

// ---------------------------------------------------------------------------
// API keys

const KeysMessage = UiSchema.TaggedEnum({
	RequestedCreate: { name: Schema.String, access: ApiAccess },
	RequestedRevoke: { id: Schema.String },
	RequestedForgetCreated: {},
	CompletedSettle: { request: Schema.String },
})

const startingKeys: ReadonlyArray<ApiKey> = [
	{ id: "k1", name: "Nightly export", prefix: "tw_live_3f9a", access: "read", created: "Created Mar 3 by Ada", lastUsed: "Used 6 hours ago", expires: "Expires in 3 months" },
	{ id: "k2", name: "Billing sync", prefix: "tw_live_c21e", access: "write", created: "Created Jun 12 by Marcus", lastUsed: "Used 2 minutes ago" },
	{ id: "k3", name: "Old reporting script", prefix: "tw_live_77b0", access: "admin", created: "Created Jan 9 by Ada", lastUsed: "Never used", expires: "Expired Nov 2", expired: true },
]

export const ApiKeysPreview = Html.component({
	name: "ApiKeysPreview",
	model: Schema.Struct({
		keys: Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.String, prefix: Schema.String, access: ApiAccess, created: Schema.String, lastUsed: Schema.String, expires: Schema.optional(Schema.String), expired: Schema.optional(Schema.Boolean) })),
		outcome: Schema.NullOr(Outcome),
		draft: Schema.NullOr(Schema.Struct({ name: Schema.String, access: ApiAccess })),
		created: Schema.NullOr(Schema.String),
		count: Schema.Number,
	}),
	message: KeysMessage,
}).make({
	init: () => ({ keys: startingKeys, outcome: null, draft: null, created: null, count: 0 }),
	update: {
		RequestedCreate: ($, draft) => $.evolve({ outcome: pending("create"), draft }).run(settle("create", 700)),
		RequestedRevoke: ($, { id }) => $.evolve({ outcome: pending(`revoke:${id}`) }).run(settle(`revoke:${id}`, 700)),
		RequestedForgetCreated: ($) => $.evolve({ created: null }),
		CompletedSettle: ($, { request }) => {
			if (request.startsWith("revoke:")) return $.evolve({ outcome: accepted(request), keys: (list) => list.filter((k) => k.id !== request.slice(7)) })
			const draft = $.model.draft
			if (draft === null) return $.model
			const count = $.model.count + 1
			const secret = `tw_live_${["9d4c", "1a7f", "e05b"][count % 3]}${"x7Kq2mP8vR3nW6yT1sL5hJ9gF4".slice(0, 24)}`
			return $.evolve({
				outcome: accepted(request),
				created: secret,
				count,
				keys: (list) => [{ id: `new${count}`, name: draft.name, prefix: secret.slice(0, 12), access: draft.access, created: "Created just now by Ada", lastUsed: "Never used" }, ...list],
			})
		},
	},
	view: (h, model) =>
		ApiKeys(h, {
			props: {
				// `?state=empty` hides the sample keys; read here, as a server render can't see the address
				keys: previewState("") === "empty" ? model.keys.filter((k) => k.id.startsWith("new")) : model.keys,
				created: model.created === null || model.draft === null ? null : { name: model.draft.name, value: Redacted.make(model.created) },
				outcome: model.outcome,
			},
			onEmit: {
				RequestedCreate: ({ name, access }) => KeysMessage.RequestedCreate({ name, access }),
				RequestedRevoke: ({ id }) => KeysMessage.RequestedRevoke({ id }),
				RequestedForgetCreated: () => KeysMessage.RequestedForgetCreated(),
			},
		}),
})

// ---------------------------------------------------------------------------
// Danger zone

const DangerMessage = UiSchema.TaggedEnum({ RequestedExport: {}, RequestedTransfer: {}, RequestedDelete: {}, CompletedSettle: { request: Schema.String } })

export const DangerZonePreview = Html.component({ name: "DangerZonePreview", model: Schema.Struct({ outcome: Schema.NullOr(Outcome) }), message: DangerMessage }).make({
	init: () => ({ outcome: null }),
	update: {
		RequestedExport: ($) => $.evolve({ outcome: pending("export") }).run(settle("export")),
		RequestedTransfer: ($) => $.evolve({ outcome: pending("transfer") }).run(settle("transfer")),
		RequestedDelete: ($) => $.evolve({ outcome: pending("delete") }).run(settle("delete", 1200)),
		CompletedSettle: ($, { request }) =>
			$.evolve({ outcome: request === "delete" ? refused(request, "This preview keeps its workspace. In your app, people land on a goodbye page.") : accepted(request) }),
	},
	view: (h, { outcome }) =>
		DangerZone(h, {
			props: {
				workspace: worstCase ? "Consolidated Logistics Holdings — North American Freight Operations" : "Larkspur Studio",
				admins: [{ id: "marcus", name: "Marcus Chen", email: "marcus@larkspur.studio" }, { id: "lena", name: "Lena Fischer", email: "lena@larkspur.studio" }],
				contents: "214 projects, 6,301 tasks and 38 GB of files",
				email: "ada@larkspur.studio",
				outcome,
			},
			onEmit: {
				RequestedExport: () => DangerMessage.RequestedExport(),
				RequestedTransfer: () => DangerMessage.RequestedTransfer(),
				RequestedDelete: () => DangerMessage.RequestedDelete(),
			},
		}),
})
