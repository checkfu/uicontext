import { Command, type Renderer, UiSchema } from "@effect/ui"
import { Html, HtmlCommand } from "@effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Effect, Redacted, Schema } from "effect"
import * as Agent from "../agent/Agent.ts"
import { Button } from "../Button.ts"
import { field } from "../Controls.ts"
import { Dialog, DialogFooter } from "../Dialog.ts"
import { Avatar } from "../Glyph.ts"
import { sx } from "../Sx.ts"
import { color, font, motion, radius, shadow, space } from "../tokens.stylex.ts"

// K-SHARE: who has which role on an object, add people or groups, change a role, remove someone, and
// set general access (who else can open it). Shown as a native modal <dialog> or inline on a page.
//
// - Roles are the app's, ordered from least to most access: [Can view, Can comment, Can edit, Full
//   access]. `maxRole` stops the person granting more than they have.
// - Each entry names where its access comes from ("From the Design team", "Inherited from Projects")
//   and can be locked with the reason ("Owner", "Change it on the parent page").
// - Every change only asks: the app sends the command and the new entries come back as props.
//
//   RoleBadge(h, { label: "Owner" })

export const RoleOption = Schema.Struct({
	value: Schema.String,
	label: Schema.String,
	/** what it allows, said under the choice */
	description: Schema.optional(Schema.String),
})
export type RoleOption = typeof RoleOption.Type

export const ShareEntry = Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	/** an email, a member count, "Agent" */
	detail: Schema.optional(Schema.String),
	kind: Schema.Literals(["person", "group", "agent", "domain", "link"]),
	role: Schema.String,
	/** where the access comes from, when not given here: "From the Design team", "Inherited from Projects" */
	source: Schema.optional(Schema.String),
	/** why this row can't change: "Owner", "Change it on the parent page" */
	lockedReason: Schema.optional(Schema.String),
	/** the person looking: shown as "(you)" */
	you: Schema.optional(Schema.Boolean),
	/** a change was sent and hasn't come back */
	pending: Schema.optional(Schema.Boolean),
})
export type ShareEntry = typeof ShareEntry.Type

export const ShareCandidate = Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	detail: Schema.optional(Schema.String),
	kind: Schema.Literals(["person", "group", "agent", "domain"]),
})
export type ShareCandidate = typeof ShareCandidate.Type

export const GeneralOption = Schema.Struct({
	value: Schema.String,
	label: Schema.String,
	description: Schema.optional(Schema.String),
	/** why it can't be chosen: "Turned off by your admin" */
	lockedReason: Schema.optional(Schema.String),
})
export type GeneralOption = typeof GeneralOption.Type

export const ShareProps = Schema.Struct({
	/** this share control's id for agents, unique on the page: "share-page-q3" */
	agentId: Schema.optional(Schema.String),
	/** what is shared: "Q3 plan" */
	objectName: Schema.String,
	/** "Share", "Share this agent"; `Share "<objectName>"` by default */
	title: Schema.optional(Schema.String),
	roles: Schema.Array(RoleOption),
	/** the most the person may grant, by value; roles above it are disabled */
	maxRole: Schema.optional(Schema.String),
	entries: Schema.Array(ShareEntry),
	/** who can be added; empty or left out hides the add row */
	candidates: Schema.optional(Schema.Array(ShareCandidate)),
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
	/** may the person change sharing; when false, everything is read-only with `readOnlyReason` */
	canManage: Schema.Boolean,
	readOnlyReason: Schema.optional(Schema.String),
	/** at least one entry must keep this role: { role: "owner", message: "A workspace needs at least one owner." } */
	keepOne: Schema.optional(Schema.Struct({ role: Schema.String, message: Schema.String })),
	/** a line about what sharing means here: "People who run the agent get its access, not their own." */
	note: Schema.optional(Schema.String),
	/** a change is still being applied: "Applying to 12 subfolders…" */
	applying: Schema.optional(Schema.String),
	/** a failed change, from the app's rejection copy */
	error: Schema.optional(Schema.String),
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
			/** the request is out */
			pending: Schema.optional(Schema.Boolean),
			/** what it grants and for how long: "Joins as Editor. Expires in 7 days." */
			note: Schema.optional(Schema.String),
		}),
	),
	/** a native modal dialog (with `open`) or inline on the page */
	layout: Schema.optional(Schema.Literals(["dialog", "inline"])),
	open: Schema.optional(Schema.Boolean),
})
export type ShareProps = typeof ShareProps.Type

export const ShareModel = Schema.Struct({
	removing: Schema.NullOr(Schema.String),
	widening: Schema.NullOr(Schema.String),
	copied: Schema.NullOr(Schema.Boolean),
	inviteCopied: Schema.NullOr(Schema.Boolean),
	attempt: Schema.Number,
})
export type ShareModel = typeof ShareModel.Type

export const ShareMessage = UiSchema.TaggedEnum({
	AddedEntry: { id: Schema.String, role: Schema.String },
	ChangedRole: { id: Schema.String, role: Schema.String },
	ClickedRemove: { id: Schema.String },
	ClickedKeep: {},
	ConfirmedRemove: { id: Schema.String },
	ChoseGeneral: { value: Schema.String },
	ConfirmedGeneral: { value: Schema.String },
	CancelledGeneral: {},
	ClickedCopyLink: {},
	ClickedInviteLink: {},
	ClickedCopyInvite: {},
	CompletedCopy: { ok: Schema.Boolean, which: Schema.Literals(["link", "invite"]) },
	ClickedClose: {},
	CompletedFocus: {},
})

export const ShareEvents = UiSchema.TaggedEnum({
	RequestedAdd: { id: Schema.String, role: Schema.String },
	RequestedRole: { id: Schema.String, role: Schema.String },
	RequestedRemove: { id: Schema.String },
	RequestedGeneral: { value: Schema.String },
	/** make an invitation link; send it back as `invite.url` */
	RequestedInviteLink: {},
	RequestedClose: {},
})

/** Copies a link. Protect clipboard command arguments because an invitation link grants access. */
export const CopyLink = Command.make(
	"Share.copyLink",
	{ args: { text: Schema.Redacted(Schema.String), which: Schema.Literals(["link", "invite"]) } },
	({ text, which }) =>
		Effect.tryPromise({
			try: () => navigator.clipboard.writeText(Redacted.value(text)),
			catch: () => "clipboard-unavailable" as const,
		}).pipe(
			Effect.as(ShareMessage.CompletedCopy({ ok: true, which })),
			Effect.orElseSucceed(() => ShareMessage.CompletedCopy({ ok: false, which })),
		),
)

const mayInvite = (props: ShareProps) =>
	props.canManage && props.invite !== undefined && props.invite.url === undefined && props.invite.pending !== true

const rank = (props: ShareProps, role: string) => props.roles.findIndex((r) => r.value === role)
const roleLabel = (props: ShareProps, role: string) => props.roles.find((r) => r.value === role)?.label ?? role
const entryOf = (props: ShareProps, id: string) => props.entries.find((e) => e.id === id)
const candidateOf = (props: ShareProps, id: string) => props.candidates?.find((c) => c.id === id)

/** Why this role can't be granted, or undefined. */
const roleProblem = (props: ShareProps, role: string) => {
	if (rank(props, role) < 0) {
		return `There's no role ${role}.`
	}
	if (props.maxRole !== undefined && rank(props, role) > rank(props, props.maxRole)) {
		return `${roleLabel(props, role)} is more than your own access.`
	}
	return undefined
}

/** Why this entry can't lose its role (by a change or removal), or undefined. */
const keepProblem = (props: ShareProps, entry: ShareEntry, newRole: string | null) => {
	if (props.keepOne === undefined || entry.role !== props.keepOne.role || newRole === props.keepOne.role) {
		return undefined
	}
	const holders = props.entries.filter((e) => e.role === props.keepOne?.role).length
	return holders <= 1 ? props.keepOne.message : undefined
}

const changeable = (props: ShareProps, entry: ShareEntry | undefined) =>
	props.canManage &&
	entry !== undefined &&
	entry.lockedReason === undefined &&
	entry.pending !== true &&
	(props.maxRole === undefined || rank(props, entry.role) <= rank(props, props.maxRole))

const generalIndex = (props: ShareProps, value: string) =>
	props.general?.options.findIndex((o) => o.value === value) ?? -1
const widens = (props: ShareProps, value: string) =>
	props.general !== undefined && generalIndex(props, value) > generalIndex(props, props.general.value)

const addProblem = (props: ShareProps, id: string, role: string) => {
	if (!props.canManage) {
		return props.readOnlyReason ?? "You can't change sharing here."
	}
	if (candidateOf(props, id) === undefined) {
		return entryOf(props, id) === undefined ? `${id} can't be added here.` : `${entryOf(props, id)?.name} already has access.`
	}
	return roleProblem(props, role)
}

const changeProblem = (props: ShareProps, id: string, role: string) => {
	const entry = entryOf(props, id)
	if (entry === undefined) {
		return `${id} isn't shared with.`
	}
	if (!changeable(props, entry)) {
		return entry.lockedReason ?? `${entry.name}'s access can't be changed here.`
	}
	return roleProblem(props, role) ?? keepProblem(props, entry, role)
}

const removeProblem = (props: ShareProps, id: string) => {
	const entry = entryOf(props, id)
	if (entry === undefined) {
		return `${id} isn't shared with.`
	}
	if (!changeable(props, entry)) {
		return entry.lockedReason ?? `${entry.name} can't be removed here.`
	}
	return keepProblem(props, entry, null)
}

const generalProblem = (props: ShareProps, value: string) => {
	const option = props.general?.options.find((o) => o.value === value)
	if (!props.canManage || option === undefined) {
		return `General access can't be set to ${value} here.`
	}
	return option.lockedReason
}

const visible = (props: ShareProps) => props.layout !== "dialog" || props.open === true

/**
 * Agents read who has which role and the general access. Adding someone, changing a role, removing
 * someone and widening general access are consequential, each naming the entry it changes.
 */
const ShareAgent = Agent.contract({
	component: "Share",
	message: ShareMessage,
	id: (props: ShareProps) => props.agentId ?? `share:${props.objectName}`,
	label: (_model: ShareModel, props) => `Sharing of ${props.objectName}`,
	snapshot: {
		schema: Schema.Struct({
			roles: Schema.Array(Schema.String),
			maxRole: Schema.NullOr(Schema.String),
			entries: Schema.Array(
				Schema.Struct({
					id: Schema.String,
					name: Schema.String,
					kind: Schema.String,
					role: Schema.String,
					source: Schema.NullOr(Schema.String),
					locked: Schema.NullOr(Schema.String),
				}),
			),
			general: Schema.NullOr(Schema.String),
			generalOptions: Schema.Array(Schema.String),
			readOnly: Schema.NullOr(Schema.String),
			/** whether an invite link exists; never the link itself, which lets anyone join */
			inviteLink: Schema.NullOr(Schema.Literals(["none", "pending", "ready"])),
		}),
		from: (_model, props) => ({
			roles: props.roles.map((r) => r.value),
			maxRole: props.maxRole ?? null,
			entries: props.entries.map((e) => ({
				id: e.id,
				name: e.name,
				kind: e.kind,
				role: e.role,
				source: e.source ?? null,
				locked: e.lockedReason ?? null,
			})),
			general: props.general?.value ?? null,
			generalOptions: props.general?.options.map((o) => o.value) ?? [],
			readOnly: props.canManage ? null : (props.readOnlyReason ?? "Read-only"),
			inviteLink:
				props.invite === undefined
					? null
					: props.invite.url !== undefined
						? ("ready" as const)
						: props.invite.pending === true
							? ("pending" as const)
							: ("none" as const),
		}),
	},
	choices: (_model, props) =>
		(props.candidates ?? []).map((c) => ({ value: c.id, label: c.detail === undefined ? c.name : `${c.name} (${c.detail})` })),
	actions: {
		AddedEntry: {
			description: "Share with a candidate (id from page_query) at a role. Target: { id, role: null }.",
			consequential: true,
			targetOf: (_model, props, message: { readonly id: string }) => ({
				id: message.id,
				role: entryOf(props, message.id)?.role ?? null,
			}),
			enabled: (_model, props) => visible(props) && props.canManage && (props.candidates ?? []).length > 0,
			check: (_model, props, message: { readonly id: string; readonly role: string }) =>
				addProblem(props, message.id, message.role),
			settled: (_model, props, message: { readonly id: string }) => entryOf(props, message.id) !== undefined || props.error !== undefined,
		},
		ChangedRole: {
			description: "Change an entry's role. Target: { id, role } as in the snapshot.",
			consequential: true,
			targetOf: (_model, props, message: { readonly id: string }) => ({
				id: message.id,
				role: entryOf(props, message.id)?.role ?? null,
			}),
			enabled: (_model, props) => visible(props) && props.entries.some((e) => changeable(props, e)),
			check: (_model, props, message: { readonly id: string; readonly role: string }) =>
				changeProblem(props, message.id, message.role),
			settled: (_model, props, message: { readonly id: string; readonly role: string }) =>
				entryOf(props, message.id)?.role === message.role || props.error !== undefined,
		},
		ConfirmedRemove: {
			description: "Remove an entry's access. Target: { id, role } as in the snapshot.",
			consequential: true,
			targetOf: (_model, props, message: { readonly id: string }) => ({
				id: message.id,
				role: entryOf(props, message.id)?.role ?? null,
			}),
			enabled: (_model, props) => visible(props) && props.entries.some((e) => changeable(props, e)),
			check: (_model, props, message: { readonly id: string }) => removeProblem(props, message.id),
			settled: (_model, props, message: { readonly id: string }) =>
				entryOf(props, message.id) === undefined || props.error !== undefined,
		},
		ClickedInviteLink: {
			description:
				"Make an invitation link that lets anyone who has it join. The person copies it; you don't see it.",
			consequential: true,
			target: (_model, props) => ({ inviteLink: props.invite?.url === undefined ? "none" : "ready" }),
			enabled: (_model, props) => visible(props) && mayInvite(props),
			settled: (_model, props) => props.invite?.url !== undefined || props.error !== undefined,
		},
		ConfirmedGeneral: {
			description: "Set general access (a value from generalOptions). Widening is consequential: target { general }.",
			consequential: (_model, props, message: { readonly value: string }) => widens(props, message.value),
			target: (_model, props) => ({ general: props.general?.value ?? null }),
			enabled: (_model, props) => visible(props) && props.canManage && props.general !== undefined,
			check: (_model, props, message: { readonly value: string }) => generalProblem(props, message.value),
			settled: (_model, props, message: { readonly value: string }) =>
				props.general?.value === message.value || props.error !== undefined,
		},
	},
})

const styles = stylex.create({
	inline: {
		display: "flex",
		flexDirection: "column",
		gap: space.lg,
		minWidth: 0,
		padding: space.xl,
		borderRadius: radius.lg,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
		boxShadow: shadow.sm,
		color: color.fg,
		fontSize: font.base,
	},
	body: {
		display: "flex",
		flexDirection: "column",
		gap: space.lg,
		paddingInline: space.xxl,
		paddingBlock: space.xl,
		minWidth: 0,
	},
	title: { margin: 0, fontSize: font.lg, fontWeight: 600, letterSpacing: "-0.01em" },
	inlineTitle: { margin: 0, fontSize: font.base, fontWeight: 600, letterSpacing: "-0.01em" },
	add: { display: "flex", flexWrap: "wrap", alignItems: "flex-end", gap: space.sm },
	grow: { flexGrow: 1, minWidth: 180 },
	select: { height: 32, paddingInline: space.md, borderRadius: radius.md },
	heading: { margin: 0, color: color.muted, fontSize: font.sm, fontWeight: 500 },
	list: { display: "flex", flexDirection: "column", margin: 0, padding: 0, listStyle: "none" },
	entry: { display: "flex", flexDirection: "column", gap: space.sm, minHeight: 44, justifyContent: "center", paddingBlock: space.xs },
	entryRow: { display: "flex", alignItems: "center", gap: space.md, minWidth: 0 },
	who: { display: "flex", flexDirection: "column", flexGrow: 1, minWidth: 0 },
	name: { margin: 0, fontSize: font.sm, fontWeight: 500, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	you: { color: color.faint },
	detail: { margin: 0, color: color.muted, fontSize: font.xs, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	controls: { display: "flex", alignItems: "center", gap: space.xs, flexShrink: 0 },
	roleSelect: {
		height: 28,
		paddingInline: space.sm,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: { default: "transparent", ":hover": color.line, ":focus-visible": color.fg },
		boxShadow: { default: "none", ":focus-visible": `0 0 0 3px color-mix(in srgb, ${color.fg} 8%, transparent)` },
		borderRadius: radius.md,
		backgroundColor: { default: "transparent", ":hover": color.hover },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: font.sm,
		outline: { default: "none", ":focus": "2px solid transparent" },
		cursor: "pointer",
		transitionProperty: "background-color, border-color, box-shadow",
		transitionDuration: motion.fast,
		transitionTimingFunction: motion.ease,
	},
	locked: { color: color.faint, fontSize: font.sm, whiteSpace: "nowrap" },
	badge: {
		display: "inline-flex",
		alignItems: "center",
		height: 20,
		paddingInline: space.sm,
		borderRadius: radius.full,
		borderWidth: 1,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.raised,
		color: color.muted,
		fontSize: font.xs,
		fontWeight: 500,
		whiteSpace: "nowrap",
	},
	avatar: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		flexShrink: 0,
		width: 28,
		height: 28,
		borderRadius: radius.full,
		backgroundColor: color.selected,
		color: color.muted,
		fontSize: font.sm,
	},
	confirm: {
		display: "flex",
		flexWrap: "wrap",
		alignItems: "center",
		gap: space.sm,
		padding: space.md,
		borderRadius: radius.md,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 1px ${color.line}`,
		fontSize: font.sm,
	},
	confirmText: { margin: 0, flexGrow: 1, minWidth: 200, lineHeight: 1.45 },
	general: { display: "flex", alignItems: "flex-start", gap: space.md },
	generalText: { display: "flex", flexDirection: "column", gap: space.xs, flexGrow: 1, minWidth: 0 },
	generalSelect: { alignSelf: "flex-start", height: 28, paddingInline: space.sm },
	muted: { margin: 0, color: color.muted, fontSize: font.sm, lineHeight: 1.45 },
	note: { margin: 0, color: color.muted, fontSize: font.sm, lineHeight: 1.5 },
	applying: { margin: 0, color: color.info, fontSize: font.sm },
	error: {
		margin: 0,
		paddingBlock: space.sm,
		paddingInline: space.md,
		borderRadius: radius.md,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 1px ${color.line}`,
		color: color.danger,
		fontSize: font.sm,
	},
	footer: { display: "flex", alignItems: "center", gap: space.md, flexWrap: "wrap" },
	invite: { display: "flex", flexDirection: "column", alignItems: "flex-start", gap: space.xs },
	inviteRow: { display: "flex", alignItems: "center", gap: space.sm, alignSelf: "stretch" },
	inviteInput: { flexGrow: 1, minWidth: 0, height: 32, fontFamily: font.mono, fontSize: font.sm },
	spacer: { flexGrow: 1 },
	copied: { color: color.success, fontSize: font.sm },
})

const kindMark = { group: "◎", domain: "@", link: "↗" } as const

/** A role as a small pill: "Owner", "Can edit". */
export const RoleBadge = <M>(h: Html.H<M>, options: { readonly label: string }) =>
	h.span.attrs(sx(styles.badge)).children(options.label)

const KeepButton = Html.ref("Share.keep", "button")
const PersonSelect = Html.ref("Share.person", "select")
const GeneralSelect = Html.ref("Share.general", "select")

const focus = <N extends HTMLElement>(ref: Renderer.Ref<N>) =>
	HtmlCommand.focus(ref, () => ShareMessage.CompletedFocus())

/** Who has which role on one object, add people, change roles, and general access. */
export const Share = Html.component({
	name: "Share",
	props: ShareProps,
	model: ShareModel,
	message: ShareMessage,
	events: ShareEvents,
}).make({
	init: () => ({ removing: null, widening: null, copied: null, inviteCopied: null, attempt: 0 }),
	subscriptions: ($) => [ShareAgent($)],
	update: {
		AddedEntry: ($, { id, role }) =>
			addProblem($.props, id, role) === undefined
				? $.evolve({ attempt: $.model.attempt + 1 })
						.emit(ShareEvents.RequestedAdd({ id, role }))
						.run(focus(PersonSelect))
				: $.model,
		ChangedRole: ($, { id, role }) =>
			changeProblem($.props, id, role) === undefined ? $.emit(ShareEvents.RequestedRole({ id, role })) : $.model,
		ClickedRemove: ($, { id }) =>
			removeProblem($.props, id) === undefined ? $.evolve({ removing: id }).run(focus(KeepButton.at(id))) : $.model,
		ClickedKeep: ($) => $.evolve({ removing: null }),
		ConfirmedRemove: ($, { id }) =>
			removeProblem($.props, id) === undefined
				? $.evolve({ removing: null }).emit(ShareEvents.RequestedRemove({ id }))
				: $.evolve({ removing: null }),
		ChoseGeneral: ($, { value }) => {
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
		CancelledGeneral: ($) => $.evolve({ widening: null, attempt: $.model.attempt + 1 }).run(focus(GeneralSelect)),
		ClickedCopyLink: ($) =>
			$.props.link === undefined ? $.model : $.run(CopyLink.make({ text: Redacted.make($.props.link), which: "link" })),
		ClickedInviteLink: ($) =>
			mayInvite($.props) ? $.evolve({ inviteCopied: null }).emit(ShareEvents.RequestedInviteLink()) : $.model,
		ClickedCopyInvite: ($) =>
			$.props.invite?.url === undefined ? $.model : $.run(CopyLink.make({ text: $.props.invite.url, which: "invite" })),
		CompletedCopy: ($, { ok, which }) => (which === "link" ? $.evolve({ copied: ok }) : $.evolve({ inviteCopied: ok })),
		ClickedClose: ($) =>
			$.evolve({ removing: null, widening: null, copied: null, inviteCopied: null }).emit(ShareEvents.RequestedClose()),
		CompletedFocus: ($) => $.model,
	},
	view: (h, model) => {
		const props = h.props
		const base = (props.agentId ?? `share-${props.objectName}`).replaceAll(/[^A-Za-z0-9_-]+/g, "-").toLowerCase()
		const titleId = `${base}-title`
		const title = props.title ?? `Share “${props.objectName}”`
		const dialog = props.layout === "dialog"
		const candidates = props.candidates ?? []
		const defaultRole = props.defaultRole ?? props.roles[0]?.value ?? ""
		const roleOptions = (selected: string) =>
			props.roles.map((r) =>
				h.option
					.key(r.value)
					.attrs({ value: r.value })
					.selected(r.value === selected)
					.disabled(roleProblem(props, r.value) !== undefined)
					.children(r.label),
			)
		const marker = (entry: { readonly id: string; readonly name: string; readonly kind: string }) =>
			entry.kind === "person" || entry.kind === "agent"
				? Avatar(h, { id: entry.id, name: entry.name, agent: entry.kind === "agent" }, 28)
				: h.span
						.attrs({ "aria-hidden": "true", ...sx(styles.avatar) })
						.children(kindMark[entry.kind as keyof typeof kindMark] ?? "•")
		const addRow =
			props.canManage &&
			candidates.length > 0 &&
			h.form
				.key(`add-${model.attempt}`)
				.attrs({ "aria-label": `Add people to ${props.objectName}`, ...sx(styles.add) })
				.on("submit", ({ fields }) =>
					ShareMessage.AddedEntry({ id: fields.person ?? "", role: fields.role ?? defaultRole }),
				)
				.children(
					h.label.attrs(sx(field.label, styles.grow)).children(
						"Add people or groups",
						h.select
							.ref(PersonSelect)
							.attrs({ name: "person", required: "", ...sx(field.input, styles.select) })
							.children(
								h.option.attrs({ value: "" }).children("Choose…"),
								...candidates.map((c) =>
									h.option
										.key(c.id)
										.attrs({ value: c.id })
										.children(c.detail === undefined ? c.name : `${c.name} · ${c.detail}`),
								),
							),
					),
					h.label
						.attrs(sx(field.label))
						.children(
							"Role",
							h.select.attrs({ name: "role", ...sx(field.input, styles.select) }).children(...roleOptions(defaultRole)),
						),
					Button(h, { tone: "primary", type: "submit" }).children("Invite"),
				)
		const entries = h.ul.attrs({ "aria-label": "People with access", ...sx(styles.list) }).children(
			...props.entries.map((entry) => {
				const canChange = changeable(props, entry)
				const removing = model.removing === entry.id
				const label = `${entry.name}${entry.you === true ? " (you)" : ""}`
				return h.li.key(entry.id).attrs({ "aria-busy": entry.pending === true ? "true" : undefined, ...sx(styles.entry) }).children(
					h.div.attrs(sx(styles.entryRow)).children(
						marker(entry),
						h.div
							.attrs(sx(styles.who))
							.children(
								h.p
									.attrs(sx(styles.name))
									.children(entry.name, entry.you === true && h.span.attrs(sx(styles.you)).children(" (you)")),
								(entry.detail !== undefined || entry.source !== undefined) &&
									h.p
										.attrs(sx(styles.detail))
										.children([entry.detail, entry.source].filter((p) => p !== undefined).join(" · ")),
							),
						h.div.attrs(sx(styles.controls)).children(
							canChange
								? h.select
										.attrs({ "aria-label": `Role for ${label}`, ...sx(styles.roleSelect) })
										.on("change", ({ value }) => ShareMessage.ChangedRole({ id: entry.id, role: value }))
										.children(...roleOptions(entry.role))
								: RoleBadge(h, { label: roleLabel(props, entry.role) }),
							canChange &&
								!removing &&
								Button(h, { size: "sm", emphasis: "ghost" })
									.attrs({ "aria-label": `Remove ${label}` })
									.on("click", ShareMessage.ClickedRemove({ id: entry.id }))
									.children("Remove"),
							!canChange &&
								entry.lockedReason !== undefined && entry.lockedReason.toLocaleLowerCase() !== roleLabel(props, entry.role).toLocaleLowerCase() &&
								h.span.attrs(sx(styles.locked)).children(entry.lockedReason),
						),
					),
					removing &&
						h.div
							.attrs({ role: "group", "aria-label": `Remove ${label}?`, ...sx(styles.confirm) })
							.children(
								h.p
									.attrs(sx(styles.confirmText))
									.children(
										`Remove ${entry.name}'s access to ${props.objectName}?${entry.kind === "group" ? " Everyone in the group loses it unless they have it another way." : ""}`,
									),
								Button(h, { size: "sm" })
									.ref(KeepButton.at(entry.id))
									.on("click", ShareMessage.ClickedKeep())
									.children("Keep"),
								Button(h, { size: "sm", tone: "danger" })
									.on("click", ShareMessage.ConfirmedRemove({ id: entry.id }))
									.children("Remove"),
							),
				)
			}),
		)
		const general = props.general
		const current = general?.options.find((o) => o.value === general.value)
		const widening = general?.options.find((o) => o.value === model.widening)
		const generalBlock =
			general !== undefined &&
			h.div.attrs(sx(styles.general)).children(
				h.span.attrs({ "aria-hidden": "true", ...sx(styles.avatar) }).children(kindMark.link),
				h.div.attrs(sx(styles.generalText)).children(
					props.canManage
						? h.select
								.key(`general-${model.attempt}`)
								.ref(GeneralSelect)
								.attrs({
									"aria-label": "General access",
									"aria-describedby": `${base}-general-description`,
									...sx(field.input, styles.generalSelect),
								})
								.on("change", ({ value }) => ShareMessage.ChoseGeneral({ value }))
								.children(
									...general.options.map((o) =>
										h.option
											.key(o.value)
											.attrs({ value: o.value })
											.selected(o.value === (model.widening ?? general.value))
											.disabled(o.lockedReason !== undefined)
											.children(o.lockedReason === undefined ? o.label : `${o.label} (${o.lockedReason})`),
									),
								)
						: h.p.attrs(sx(styles.name)).children(current?.label ?? general.value),
					h.p
						.attrs({ id: `${base}-general-description`, ...sx(styles.muted) })
						.children(
							[
								current?.description,
								general.role === undefined || generalIndex(props, general.value) <= 0
									? undefined
									: roleLabel(props, general.role),
							]
								.filter((p) => p !== undefined)
								.join(" · "),
						),
					widening !== undefined &&
						h.div
							.attrs({ role: "group", "aria-label": "Confirm wider access", ...sx(styles.confirm) })
							.children(
								h.p
									.attrs(sx(styles.confirmText))
									.children(
										`${widening.label}: ${widening.description ?? "more people will be able to open it"}. Continue?`,
									),
								Button(h, { size: "sm" }).on("click", ShareMessage.CancelledGeneral()).children("Cancel"),
								Button(h, { size: "sm", tone: "warning" })
									.on("click", ShareMessage.ConfirmedGeneral({ value: widening.value }))
									.children("Share more widely"),
							),
				),
			)
		const footer = [
			props.link !== undefined &&
				Button(h, { size: "sm" }).on("click", ShareMessage.ClickedCopyLink()).children("Copy link"),
			model.copied === true && h.span.attrs({ role: "status", ...sx(styles.copied) }).children("Link copied"),
			model.copied === false &&
				h.span.attrs({ role: "status", ...sx(styles.muted) }).children(`Couldn't copy. The link is ${props.link ?? ""}`),
			h.span.attrs(sx(styles.spacer)),
			dialog && Button(h, { tone: "primary" }).on("click", ShareMessage.ClickedClose()).children("Done"),
		] as const
		const invite = props.invite
		const inviteBlock =
			invite !== undefined &&
			(props.canManage || invite.url !== undefined) &&
			h.div.attrs(sx(styles.invite)).children(
				invite.url === undefined
					? Button(h, { size: "sm" })
							.disabled(!mayInvite(props))
							.on("click", ShareMessage.ClickedInviteLink())
							.children(invite.pending === true ? "Making a link…" : (invite.label ?? "Create invite link"))
					: h.div.attrs(sx(styles.inviteRow)).children(
							h.input
								.attrs({
									type: "text",
									readonly: "",
									value: Redacted.value(invite.url),
									"aria-label": "Invite link",
									"aria-describedby": invite.note === undefined ? undefined : `${base}-invite-note`,
									...sx(field.input, styles.inviteInput),
								}),
							Button(h, { size: "sm", tone: "primary" })
								.on("click", ShareMessage.ClickedCopyInvite())
								.children("Copy invite link"),
						),
				invite.pending === true && h.span.attrs({ role: "status", ...sx(styles.muted) }).children("Making a link…"),
				model.inviteCopied === true && h.span.attrs({ role: "status", ...sx(styles.copied) }).children("Invite link copied"),
				model.inviteCopied === false &&
					h.span.attrs({ role: "status", ...sx(styles.muted) }).children("Couldn't copy. Select the link and copy it."),
				invite.note !== undefined &&
					h.p.attrs({ id: `${base}-invite-note`, ...sx(styles.muted) }).children(invite.note),
			)
		const content = [
			!props.canManage &&
				h.p.attrs({ role: "note", ...sx(styles.note) }).children(props.readOnlyReason ?? "You can see who has access, but not change it."),
			addRow,
			inviteBlock,
			props.error !== undefined && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(props.error),
			props.applying !== undefined && h.p.attrs({ role: "status", ...sx(styles.applying) }).children(props.applying),
			h.p.attrs(sx(styles.heading)).children("People with access"),
			entries,
			general !== undefined && h.p.attrs(sx(styles.heading)).children("General access"),
			generalBlock,
			props.note !== undefined && h.p.attrs(sx(styles.note)).children(props.note),
		] as const
		if (dialog) {
			return Dialog(h, {
				open: props.open === true,
				onClose: ShareMessage.ClickedClose(),
				labelledBy: titleId,
				size: "md",
				children: [
					h.div
						.attrs(sx(styles.body))
						.children(h.h2.attrs({ id: titleId, ...sx(styles.title) }).children(title), ...content),
					DialogFooter(h, [h.div.attrs(sx(styles.footer, styles.grow)).children(...footer)]),
				],
			})
		}
		return h.section
			.attrs({ "aria-labelledby": titleId, ...sx(styles.inline) })
			.children(
				h.h3.attrs({ id: titleId, ...sx(styles.inlineTitle) }).children(title),
				...content,
				(props.link !== undefined || model.copied !== null) && h.div.attrs(sx(styles.footer)).children(...footer),
			)
	},
})
