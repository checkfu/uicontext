import { Component, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { Outcome, refusalOf } from "./domain/Outcome.ts"
import { allows, Can } from "./domain/Permission.ts"
import { RoleOption, ShareEntry } from "./domain/Share.ts"
import { localeSource } from "./locale/key.ts"
import { themeSource } from "./theme/key.ts"

// Sharing's core, on any host: who has which role on an object, the rules for adding people,
// changing a role, removing someone and widening general access, and the email chips of the add
// row. The browser's view is Share.ts, the phone's native/Share.ts; each adds what only it can do,
// such as copying a link or moving focus.

export { RoleOption, ShareEntry }

export const ShareCandidate = /* @__PURE__ */ Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	detail: Schema.optional(Schema.String),
	kind: Schema.Literals(["person", "group", "agent", "domain"]),
})
export type ShareCandidate = typeof ShareCandidate.Type

export const GeneralOption = /* @__PURE__ */ Schema.Struct({
	value: Schema.String,
	label: Schema.String,
	description: Schema.optional(Schema.String),
	/** why it can't be chosen: "Turned off by your admin" */
	lockedReason: Schema.optional(Schema.String),
})
export type GeneralOption = typeof GeneralOption.Type

export const ShareProps = /* @__PURE__ */ Schema.Struct({
	/** this share control's id for agents, unique on the page: "share-page-q3" */
	agentId: Schema.optional(Schema.String),
	/** what is shared: "Q3 plan" */
	objectName: Schema.String,
	/** "Share", "Share this agent"; `Share "<objectName>"` by default */
	title: Schema.optional(Schema.String),
	/** the roles that can be given, from least to most access: "Can view", "Can edit" */
	roles: Schema.Array(RoleOption),
	/** the most the person may grant, by value; roles above it are disabled */
	maxRole: Schema.optional(Schema.String),
	/** the people, groups and domains that have access now, each with a role */
	entries: Schema.Array(ShareEntry),
	/** who can be added; empty or left out hides the add row unless `inviteEmails` is on */
	candidates: Schema.optional(Schema.Array(ShareCandidate)),
	/** people outside `candidates` can be invited by typing or pasting their email addresses */
	inviteEmails: Schema.optional(Schema.Boolean),
	/** the role a new entry gets unless the person picks another */
	defaultRole: Schema.optional(Schema.String),
	/** who else can open it, from narrowest to widest */
	general: Schema.optional(
		Schema.Struct({
			value: Schema.String,
			options: Schema.Array(GeneralOption),
			/** the role general access grants, when it has one */
			role: Schema.optional(Schema.String),
		}),
	),
	/** what the person may do: "manage" changes sharing; without it everything is read-only with `readOnlyReason` */
	can: Can(["manage"]),
	/** why sharing can't be changed here, shown when `can` leaves out "manage" */
	readOnlyReason: Schema.optional(Schema.String),
	/** at least one entry must keep this role: { role: "owner", message: "A workspace needs at least one owner." } */
	keepOne: Schema.optional(Schema.Struct({ role: Schema.String, message: Schema.String })),
	/** a line about what sharing means here: "People who run the agent get its access, not their own." */
	note: Schema.optional(Schema.String),
	/** a change is still being applied: "Applying to 12 subfolders…" */
	applying: Schema.optional(Schema.String),
	/**
	 * the app's answers to requests, one per request. The request id is the entry's (or candidate's)
	 * id for `RequestedAdd`, `RequestedRole` and `RequestedRemove`, "general" for `RequestedGeneral`
	 * and "invite-link" for `RequestedInviteLink`. A pending entry is busy, a pending "invite-link"
	 * says the link is being made, and the newest refusal shows its reason.
	 */
	outcomes: Schema.optional(Schema.Array(Outcome)),
	/** a link to the object, to copy */
	link: Schema.optional(Schema.String),
	/**
	 * An invitation link: anyone who opens it can join. "Create invite link" asks the app
	 * (`RequestedInviteLink`); once the app has made one it passes `url` and the person copies it.
	 */
	invite: Schema.optional(
		Schema.Struct({
			/** "Create invite link" by default */
			label: Schema.optional(Schema.String),
			/** the link, once made */
			url: Schema.optional(Schema.Redacted(Schema.String)),
			/** what it grants and for how long: "Joins as Editor. Expires in 7 days." */
			note: Schema.optional(Schema.String),
		}),
	),
	/** a native modal dialog (with `open`) or inline on the page */
	layout: Schema.optional(Schema.Literals(["dialog", "inline"])),
	/** whether the dialog is showing, with the `dialog` layout; closing it comes back as `RequestedClose` */
	open: Schema.optional(Schema.Boolean),
})
export type ShareProps = typeof ShareProps.Type

/** The request id of `RequestedInviteLink`. */
export const INVITE_LINK = "invite-link"

/** A chip in the add row: someone from `candidates`, or a typed email address. */
export const SharePick = /* @__PURE__ */ Schema.Struct({ kind: Schema.Literals(["candidate", "email"]), value: Schema.String })
export type SharePick = typeof SharePick.Type

/** Email invitations sent and not yet accepted. */
const SentInvite = /* @__PURE__ */ Schema.Struct({ request: Schema.String, emails: Schema.Array(Schema.String), role: Schema.String })

export const ShareModel = /* @__PURE__ */ Schema.Struct({
	removing: Schema.NullOr(Schema.String),
	widening: Schema.NullOr(Schema.String),
	copied: Schema.NullOr(Schema.Boolean),
	inviteCopied: Schema.NullOr(Schema.Boolean),
	attempt: Schema.Number,
	/** what's typed in the add row, the chips before it, the highlighted suggestion and the chosen role */
	query: Schema.String,
	picked: Schema.Array(SharePick),
	active: Schema.Number,
	role: Schema.NullOr(Schema.String),
	/** counts copies, so an old "copied" timer doesn't clear a newer one */
	copies: Schema.Number,
	sent: Schema.Array(SentInvite),
	seq: Schema.Number,
})
export type ShareModel = typeof ShareModel.Type

/** What the share core handles; each host adds its own (the browser copies and moves focus). */
export const ShareMessageFields = {
	AddedEntry: { id: Schema.String, role: Schema.String },
	PickedRole: { id: Schema.String, role: Schema.String },
	ClickedRemove: { id: Schema.String },
	ClickedKeep: { id: Schema.String },
	ConfirmedRemove: { id: Schema.String },
	PickedGeneral: { value: Schema.String },
	ConfirmedGeneral: { value: Schema.String },
	CancelledGeneral: {},
	ClickedInviteLink: {},
	UpdatedQuery: { value: Schema.String },
	PressedQueryKey: { key: Schema.String },
	PickedSuggestion: { index: Schema.Number },
	ClickedRemovePick: { index: Schema.Number },
	PickedInviteRole: { role: Schema.String },
	SubmittedInvite: {},
	InvitedByEmail: { emails: Schema.Array(Schema.String), role: Schema.String },
	ClickedRetryInvite: { request: Schema.String },
	PickedGeneralRole: { role: Schema.String },
	ClickedClose: {},
}

export const ShareCoreMessage = /* @__PURE__ */ UiSchema.TaggedEnum(ShareMessageFields)
export type ShareCoreMessage = typeof ShareCoreMessage.Type

export const ShareEvents = /* @__PURE__ */ UiSchema.TaggedEnum({
	/** give this person or group access with this role */
	RequestedAdd: { id: Schema.String, role: Schema.String },
	/** change the role of someone who already has access */
	RequestedRole: { id: Schema.String, role: Schema.String },
	/** take away this person's or group's access */
	RequestedRemove: { id: Schema.String },
	/** change who else can open it, to this general access option; `role` when its role changes */
	RequestedGeneral: { value: Schema.String, role: Schema.optional(Schema.String) },
	/** invite people by email at this role; answer through `outcomes` with the same request */
	RequestedInvite: { request: Schema.String, emails: Schema.Array(Schema.String), role: Schema.String },
	/** make an invitation link; send it back as `invite.url` */
	RequestedInviteLink: {},
	/** the person closed the dialog */
	RequestedClose: {},
})

/** A plausible email address: something, an @, a domain with a dot. */
export const isEmail = (text: string) => /^[^\s@,;<>()]+@[^\s@,;<>()]+\.[^\s@,;<>().]{2,}$/u.test(text)

/** The addresses in pasted or typed text: "Ana <ana@x.com>, ben@y.com; cy@" → each token, trimmed. */
export const emailTokens = (text: string) =>
	text.split(/[,;\n\t]+/u).flatMap((part) => {
		const angled = /<([^>]+)>/u.exec(part)
		if (angled !== null) return [angled[1]!.trim()]
		const words = part.trim().split(/\s+/u).filter((w) => w !== "")
		// "Ana Ruiz ana@example.com": the name goes, the address stays
		const kept = words.length > 1 ? words.filter((w) => w.includes("@")) : words
		return kept.map((w) => w.replace(/^mailto:/iu, ""))
	})

export const canManage = (props: ShareProps) => allows(props.can, "manage")
export const isPending = (props: ShareProps, request: string) =>
	props.outcomes?.some((o) => o._tag === "Pending" && o.request === request) === true
/** The start of each `RequestedInvite` request id: "emails-0", "emails-1". */
export const EMAILS = "emails-"

/** The reason of the newest refusal (email invitations say their own), or null. */
export const refusalIn = (props: ShareProps) =>
	refusalOf(props.outcomes?.findLast((o) => o._tag === "Refused" && !o.request.startsWith(EMAILS)))
export const invitePending = (props: ShareProps) => isPending(props, INVITE_LINK)

export const addRowShown = (props: ShareProps) =>
	canManage(props) && ((props.candidates ?? []).length > 0 || props.inviteEmails === true)

/** The candidates a query finds, without anyone already picked or shared with. */
export const suggestionsFor = (props: ShareProps, query: string, picked: ReadonlyArray<SharePick>) => {
	const q = query.trim().toLowerCase()
	if (q === "") return []
	return (props.candidates ?? [])
		.filter((c) => !picked.some((p) => p.kind === "candidate" && p.value === c.id))
		.filter((c) => c.name.toLowerCase().includes(q) || (c.detail ?? "").toLowerCase().includes(q))
		.slice(0, 6)
}

/** A candidate whose email is this address, so a typed address becomes that person. */
export const candidateByEmail = (props: ShareProps, email: string) =>
	props.candidates?.find((c) => (c.detail ?? "").toLowerCase() === email.toLowerCase())

/** Whether an address already has access. */
export const sharedEmail = (props: ShareProps, email: string) =>
	props.entries.some((e) => (e.detail ?? "").toLowerCase() === email.toLowerCase())

/** Why a chip can't be invited, or undefined. */
export const pickProblem = (props: ShareProps, pick: SharePick) => {
	if (pick.kind === "candidate") return undefined
	if (!isEmail(pick.value)) return `“${pick.value}” isn't an email address.`
	if (sharedEmail(props, pick.value)) return `${pick.value} already has access.`
	if (props.inviteEmails !== true) return `${pick.value} isn't in this workspace.`
	return undefined
}

export const mayInvite = (props: ShareProps) =>
	canManage(props) && props.invite !== undefined && props.invite.url === undefined && !invitePending(props)

export const rank = (props: ShareProps, role: string) => props.roles.findIndex((r) => r.value === role)
export const roleLabel = (props: ShareProps, role: string) => props.roles.find((r) => r.value === role)?.label ?? role
export const entryOf = (props: ShareProps, id: string) => props.entries.find((e) => e.id === id)
export const candidateOf = (props: ShareProps, id: string) => props.candidates?.find((c) => c.id === id)

/** Why this role can't be granted, or undefined. */
export const roleProblem = (props: ShareProps, role: string) => {
	if (rank(props, role) < 0) {
		return `There's no role ${role}.`
	}
	if (props.maxRole !== undefined && rank(props, role) > rank(props, props.maxRole)) {
		return `${roleLabel(props, role)} is more than your own access.`
	}
	return undefined
}

/** Why this entry can't lose its role (by a change or removal), or undefined. */
export const keepProblem = (props: ShareProps, entry: ShareEntry, newRole: string | null) => {
	if (props.keepOne === undefined || entry.role !== props.keepOne.role || newRole === props.keepOne.role) {
		return undefined
	}
	const holders = props.entries.filter((e) => e.role === props.keepOne?.role).length
	return holders <= 1 ? props.keepOne.message : undefined
}

export const changeable = (props: ShareProps, entry: ShareEntry | undefined) =>
	canManage(props) &&
	entry !== undefined &&
	entry.lockedReason === undefined &&
	!isPending(props, entry.id) &&
	(props.maxRole === undefined || rank(props, entry.role) <= rank(props, props.maxRole))

export const generalIndex = (props: ShareProps, value: string) =>
	props.general?.options.findIndex((o) => o.value === value) ?? -1
export const widens = (props: ShareProps, value: string) =>
	props.general !== undefined && generalIndex(props, value) > generalIndex(props, props.general.value)

export const addProblem = (props: ShareProps, id: string, role: string) => {
	if (!canManage(props)) {
		return props.readOnlyReason ?? "You can't change sharing here."
	}
	if (candidateOf(props, id) === undefined) {
		return entryOf(props, id) === undefined ? `${id} can't be added here.` : `${entryOf(props, id)?.name} already has access.`
	}
	return roleProblem(props, role)
}

export const changeProblem = (props: ShareProps, id: string, role: string) => {
	const entry = entryOf(props, id)
	if (entry === undefined) {
		return `${id} isn't shared with.`
	}
	if (!changeable(props, entry)) {
		return entry.lockedReason ?? `${entry.name}'s access can't be changed here.`
	}
	return roleProblem(props, role) ?? keepProblem(props, entry, role)
}

export const removeProblem = (props: ShareProps, id: string) => {
	const entry = entryOf(props, id)
	if (entry === undefined) {
		return `${id} isn't shared with.`
	}
	if (!changeable(props, entry)) {
		return entry.lockedReason ?? `${entry.name} can't be removed here.`
	}
	return keepProblem(props, entry, null)
}

export const generalProblem = (props: ShareProps, value: string) => {
	const option = props.general?.options.find((o) => o.value === value)
	if (!canManage(props) || option === undefined) {
		return `General access can't be set to ${value} here.`
	}
	return option.lockedReason
}

export const visible = (props: ShareProps) => props.layout !== "dialog" || props.open === true

/** The chips for typed or pasted addresses, after the ones already picked; duplicates dropped. */
export const withTokens = (props: ShareProps, picked: ReadonlyArray<SharePick>, tokens: ReadonlyArray<string>) => {
	const next = [...picked]
	for (const token of tokens) {
		const candidate = candidateByEmail(props, token)
		const pick: SharePick = candidate === undefined ? { kind: "email", value: token } : { kind: "candidate", value: candidate.id }
		if (!next.some((p) => p.kind === pick.kind && p.value.toLowerCase() === pick.value.toLowerCase())) next.push(pick)
	}
	return next
}

const ShareDefinition = /* @__PURE__ */ Component.define({
	name: "Share",
	props: ShareProps,
	model: ShareModel,
	message: ShareCoreMessage,
	events: ShareEvents,
	// the browser's styles come from the cascade; native reads the theme its provider shares
	reads: { locale: localeSource, theme: themeSource },
})

/** Sharing with no view: `Html.component(ShareLogic)` and `Native.component(ShareLogic)` draw it. */
export const ShareLogic = /* @__PURE__ */ ShareDefinition.logic({
	init: () => ({
		removing: null,
		widening: null,
		copied: null,
		inviteCopied: null,
		attempt: 0,
		query: "",
		picked: [],
		active: 0,
		role: null,
		copies: 0,
		sent: [],
		seq: 0,
	}),
	update: {
		AddedEntry: ($, { id, role }) =>
			addProblem($.props, id, role) === undefined
				? $.evolve({ attempt: $.model.attempt + 1 })
						.emit(ShareEvents.RequestedAdd({ id, role }))
				: $.model,
		PickedRole: ($, { id, role }) =>
			changeProblem($.props, id, role) === undefined ? $.emit(ShareEvents.RequestedRole({ id, role })) : $.model,
		ClickedRemove: ($, { id }) =>
			removeProblem($.props, id) === undefined ? $.evolve({ removing: id }) : $.model,
		ClickedKeep: ($) => $.evolve({ removing: null }),
		ConfirmedRemove: ($, { id }) =>
			removeProblem($.props, id) === undefined
				? $.evolve({ removing: null }).emit(ShareEvents.RequestedRemove({ id }))
				: $.evolve({ removing: null }),
		PickedGeneral: ($, { value }) => {
			if (generalProblem($.props, value) !== undefined || value === $.props.general?.value) {
				return $.model
			}
			return widens($.props, value)
				? $.evolve({ widening: value })
				: $.evolve({ widening: null }).emit(ShareEvents.RequestedGeneral({ value }))
		},
		ConfirmedGeneral: ($, { value }) =>
			generalProblem($.props, value) === undefined
				? $.evolve({ widening: null }).emit(ShareEvents.RequestedGeneral({ value }))
				: $.evolve({ widening: null }),
		CancelledGeneral: ($) => $.evolve({ widening: null, attempt: $.model.attempt + 1 }),
		ClickedInviteLink: ($) =>
			mayInvite($.props) ? $.evolve({ inviteCopied: null }).emit(ShareEvents.RequestedInviteLink()) : $.model,
		UpdatedQuery: ($, { value }) => {
			if (!addRowShown($.props)) return $.model
			// a pasted list, or an address finished with a comma or a space, becomes chips
			const ends = /[,;\n\t]\s*$/u.test(value) || (/\s$/u.test(value) && isEmail(value.trim()))
			const separated = /[,;\n\t]/u.test(value) || emailTokens(value).length > 1
			if (!ends && !separated) return $.evolve({ query: value, active: 0 })
			const tokens = emailTokens(value)
			const done = ends ? tokens : tokens.slice(0, -1)
			const rest = ends ? "" : (tokens.at(-1) ?? "")
			return $.evolve({ picked: withTokens($.props, $.model.picked, done), query: rest, active: 0 })
		},
		PressedQueryKey: ($, { key }) => {
			const props = $.props
			const model = $.model
			const suggestions = suggestionsFor(props, model.query, model.picked)
			const typed = model.query.trim()
			const count = suggestions.length + (props.inviteEmails === true && isEmail(typed) && candidateByEmail(props, typed) === undefined ? 1 : 0)
			switch (key) {
				case "ArrowDown":
					return count === 0 ? $.model : $.evolve({ active: (model.active + 1) % count })
				case "ArrowUp":
					return count === 0 ? $.model : $.evolve({ active: (model.active - 1 + count) % count })
				case "Enter":
				case "Tab":
				case ",":
					if (count > 0 && model.active < suggestions.length) {
						return $.evolve({
							picked: [...model.picked, { kind: "candidate", value: suggestions[model.active]!.id }],
							query: "",
							active: 0,
						})
					}
					if (typed !== "") return $.evolve({ picked: withTokens(props, model.picked, emailTokens(typed)), query: "", active: 0 })
					return $.model
				case "Backspace":
					return model.query === "" && model.picked.length > 0 ? $.evolve({ picked: model.picked.slice(0, -1) }) : $.model
				case "Escape":
					return $.evolve({ query: "", active: 0 })
				default:
					return $.model
			}
		},
		PickedSuggestion: ($, { index }) => {
			const suggestions = suggestionsFor($.props, $.model.query, $.model.picked)
			const chosen = suggestions[index]
			const typed = $.model.query.trim()
			const picked =
				chosen !== undefined
					? [...$.model.picked, { kind: "candidate" as const, value: chosen.id }]
					: typed === ""
						? $.model.picked
						: withTokens($.props, $.model.picked, [typed])
			return $.evolve({ picked, query: "", active: 0 })
		},
		ClickedRemovePick: ($, { index }) =>
			$.evolve({ picked: $.model.picked.filter((_, i) => i !== index) }),
		PickedInviteRole: ($, { role }) => (roleProblem($.props, role) === undefined ? $.evolve({ role }) : $.model),
		SubmittedInvite: ($) => {
			const props = $.props
			const model = $.model
			const typed = model.query.trim()
			const picked = typed === "" ? model.picked : withTokens(props, model.picked, emailTokens(typed))
			const role = model.role ?? props.defaultRole ?? props.roles[0]?.value ?? ""
			if (!addRowShown(props) || picked.length === 0 || roleProblem(props, role) !== undefined) return $.evolve({ picked, query: "" })
			// nothing goes while one chip is wrong: the person fixes it first
			if (picked.some((p) => pickProblem(props, p) !== undefined)) return $.evolve({ picked, query: "" })
			const people = picked.filter((p) => p.kind === "candidate").map((p) => p.value)
			const emails = picked.filter((p) => p.kind === "email").map((p) => p.value)
			const request = `${EMAILS}${model.seq}`
			let step = $.evolve({
				picked: [],
				query: "",
				active: 0,
				seq: model.seq + 1,
				attempt: model.attempt + 1,
				sent: emails.length === 0 ? model.sent : [...model.sent.slice(-9), { request, emails, role }],
			})
			for (const id of people) step = step.emit(ShareEvents.RequestedAdd({ id, role }))
			if (emails.length > 0) step = step.emit(ShareEvents.RequestedInvite({ request, emails, role }))
			return step
		},
		InvitedByEmail: ($, { emails, role }) => {
			const props = $.props
			const bad = emails.find((e) => pickProblem(props, { kind: "email", value: e }) !== undefined)
			if (!canManage(props) || props.inviteEmails !== true || emails.length === 0 || bad !== undefined || roleProblem(props, role) !== undefined) {
				return $.model
			}
			const request = `${EMAILS}${$.model.seq}`
			return $.evolve({ seq: $.model.seq + 1, sent: [...$.model.sent.slice(-9), { request, emails, role }] }).emit(
				ShareEvents.RequestedInvite({ request, emails, role }),
			)
		},
		ClickedRetryInvite: ($, { request }) => {
			const sent = $.model.sent.find((x) => x.request === request)
			if (sent === undefined) return $.model
			// the addresses come back as chips, to fix or send again
			return $.evolve({
				sent: $.model.sent.filter((x) => x.request !== request),
				picked: withTokens($.props, $.model.picked, sent.emails),
				role: sent.role,
			})
		},
		PickedGeneralRole: ($, { role }) => {
			const general = $.props.general
			if (general === undefined || !canManage($.props) || role === general.role || rank($.props, role) < 0) return $.model
			return $.emit(ShareEvents.RequestedGeneral({ value: general.value, role }))
		},
		ClickedClose: ($) =>
			$.evolve({ removing: null, widening: null, copied: null, inviteCopied: null }).emit(ShareEvents.RequestedClose()),
	}
})
