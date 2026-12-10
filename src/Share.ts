import { Command, Component, type Renderer, UiSchema } from "effect/ui"
import { browserClipboardLayer } from "./BrowserClipboard.ts"
import { writeClipboard } from "./Clipboard.ts"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { touchArea } from "./touch.stylex.ts"
import { Effect, Redacted, Schema } from "effect"
import * as Agent from "./agent/Agent.ts"
import { Button } from "./Button.ts"
import { field } from "./FormControls.ts"
import { Dialog } from "./Dialog.ts"
import { Avatar } from "./Glyph.ts"
import { sx, liveRegion, visuallyHidden } from "./Sx.ts"
import { tint } from "./tints.stylex.ts"
import { color, corner, density, elevation, font, motion, space, stroke, weight, family } from "./tokens.stylex.ts"
import { labels } from "./Locale.ts"
import { refusalOf } from "./domain/Outcome.ts"
import { shareLabels } from "./locale/en/share.ts"
import {
	ShareLogic,
	ShareMessageFields,
	ShareModel,
	SharePick,
	ShareProps,
	addProblem,
	addRowShown,
	canManage,
	candidateByEmail,
	candidateOf,
	changeProblem,
	changeable,
	entryOf,
	generalIndex,
	generalProblem,
	invitePending,
	isEmail,
	isPending,
	mayInvite,
	pickProblem,
	refusalIn,
	removeProblem,
	roleLabel,
	roleProblem,
	sharedEmail,
	suggestionsFor,
	visible,
	widens,
} from "./Share.core.ts"

const { t } = labels(shareLabels)

// Sharing: who has which role on an object, add people or groups, change a role, remove someone, and
// set general access (who else can open it). Shown as a native modal <dialog> or inline on a page.
//
// - Roles are the app's, ordered from least to most access: [Can view, Can comment, Can edit, Full
//   access]. `maxRole` stops the person granting more than they have.
// - Each entry names where its access comes from ("From the Design team", "Inherited from Projects")
//   and can be locked with the reason ("Owner", "Change it on the parent page").
// - Every change only asks: the app sends the command and the new entries come back as props.
// - The add row takes people and groups from `candidates` and, with `inviteEmails`, any email
//   address: type or paste a list, each becomes a chip, a bad address says so, and Invite asks for
//   all of them at once with one role.
//
//   RoleBadge(h, { label: "Owner" })


export {
	GeneralOption,
	INVITE_LINK,
	isEmail,
	emailTokens,
	pickProblem,
	RoleOption,
	ShareCandidate,
	ShareEntry,
	ShareEvents,
	ShareModel,
	SharePick,
	ShareProps,
	suggestionsFor,
	EMAILS,
} from "./Share.core.ts"

const ShareBrowserFields = {
	ClickedCopyLink: {},
	ClickedCopyInvite: {},
	CompletedCopy: { ok: Schema.Boolean, which: Schema.Literals(["link", "invite"]) },
	CompletedWait: { copies: Schema.Number },
	CompletedFocus: {},
}
const ShareBrowserMessage = /* @__PURE__ */ UiSchema.TaggedEnum(ShareBrowserFields)

/** Every message the browser's sharing takes: the core's, and copying and focus. */
export const ShareMessage = /* @__PURE__ */ UiSchema.TaggedEnum({ ...ShareMessageFields, ...ShareBrowserFields })

/** Copies a link. Protect clipboard command arguments because an invitation link grants access. */
export const CopyLink = /* @__PURE__ */ Command.make(
	"Share.copyLink",
	{ args: { text: Schema.Redacted(Schema.String), which: Schema.Literals(["link", "invite"]) } },
	({ text, which }) =>
		writeClipboard(Redacted.value(text)).pipe(
			Effect.as(ShareMessage.CompletedCopy({ ok: true, which })),
			Effect.orElseSucceed(() => ShareMessage.CompletedCopy({ ok: false, which })),
		),
)

/** Waits, then lets "Link copied" go. */
const WaitAfterCopy = /* @__PURE__ */ Command.make("Share.waitAfterCopy", { args: { copies: Schema.Number } }, ({ copies }) =>
	Effect.sleep("2 seconds").pipe(Effect.as(ShareMessage.CompletedWait({ copies }))),
)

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
			readOnly: canManage(props) ? null : (props.readOnlyReason ?? "Read-only"),
			inviteLink:
				props.invite === undefined
					? null
					: props.invite.url !== undefined
						? ("ready" as const)
						: invitePending(props)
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
			enabled: (_model, props) => visible(props) && canManage(props) && (props.candidates ?? []).length > 0,
			check: (_model, props, message: { readonly id: string; readonly role: string }) =>
				addProblem(props, message.id, message.role),
			settled: (_model, props, message: { readonly id: string }) => entryOf(props, message.id) !== undefined || refusalIn(props) !== null,
		},
		PickedRole: {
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
				entryOf(props, message.id)?.role === message.role || refusalIn(props) !== null,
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
				entryOf(props, message.id) === undefined || refusalIn(props) !== null,
		},
		InvitedByEmail: {
			description: "Invite people by email address at a role. Target: { emails }.",
			consequential: true,
			targetOf: (_model, _props, message: { readonly emails: ReadonlyArray<string> }) => ({ emails: message.emails.join(", ") }),
			enabled: (_model, props) => visible(props) && canManage(props) && props.inviteEmails === true,
			check: (_model, props, message: { readonly emails: ReadonlyArray<string>; readonly role: string }) =>
				message.emails.length === 0
					? "Name at least one email address."
					: (message.emails.map((e) => pickProblem(props, { kind: "email", value: e })).find((p) => p !== undefined) ??
						roleProblem(props, message.role)),
		},
		ClickedInviteLink: {
			description:
				"Make an invitation link that lets anyone who has it join. The person copies it; you don't see it.",
			consequential: true,
			target: (_model, props) => ({ inviteLink: props.invite?.url === undefined ? "none" : "ready" }),
			enabled: (_model, props) => visible(props) && mayInvite(props),
			settled: (_model, props) => props.invite?.url !== undefined || refusalIn(props) !== null,
		},
		ConfirmedGeneral: {
			description: "Set general access (a value from generalOptions). Widening is consequential: target { general }.",
			consequential: (_model, props, message: { readonly value: string }) => widens(props, message.value),
			target: (_model, props) => ({ general: props.general?.value ?? null }),
			enabled: (_model, props) => visible(props) && canManage(props) && props.general !== undefined,
			check: (_model, props, message: { readonly value: string }) => generalProblem(props, message.value),
			settled: (_model, props, message: { readonly value: string }) =>
				props.general?.value === message.value || refusalIn(props) !== null,
		},
	},
})

const styles = stylex.create({
	inline: {
		display: "flex",
		flexDirection: "column",
		gap: space.lg,
		minWidth: 0,
		containerType: "inline-size",
		padding: { default: space.xl, "@media (max-width: 480px)": space.lg },
		borderRadius: corner.card,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
		boxShadow: elevation.card,
		color: color.fg,
		fontSize: font.base,
	},
	body: {
		display: "flex",
		flexDirection: "column",
		gap: space.lg,
		paddingInline: { default: space.xxl, "@media (max-width: 480px)": space.lg },
		paddingBlock: space.xl,
		minWidth: 0,
		containerType: "inline-size",
	},
	inlineTitle: { margin: 0, fontSize: font.base, fontWeight: weight.semibold, letterSpacing: "-0.01em" },
	add: { display: "flex", flexWrap: "wrap", alignItems: "flex-start", gap: space.sm },
	addField: { position: "relative", display: "flex", flexDirection: "column", gap: space.xs, flexGrow: 1, flexBasis: 240, minWidth: 0 },
	addActions: { display: "flex", alignItems: "center", gap: space.sm, paddingTop: { default: 22, "@container (max-width: 420px)": 0 }, marginInlineStart: "auto" },
	tokens: {
		boxSizing: "border-box",
		display: "flex",
		flexWrap: "wrap",
		alignItems: "center",
		gap: space.xs,
		minHeight: { default: 32, "@media (pointer: coarse)": `calc(${density.control} + 2px)` },
		// on a touch screen the typing line fills the box, so it's a whole target
		paddingBlock: { default: 3, "@media (pointer: coarse)": 0 },
		paddingInline: space.sm,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: { default: color.controlLine, ":focus-within": color.fg },
		borderRadius: corner.control,
		backgroundColor: color.panel,
		boxShadow: { default: "none", ":focus-within": `0 0 0 3px ${tint.fgWash}` },
		cursor: "text",
		transitionProperty: "border-color, box-shadow",
		transitionDuration: motion.fast,
		outline: { default: "none", ":focus-within": "2px solid transparent" },
	},
	tokensInvalid: { borderColor: { default: color.danger, ":focus-within": color.danger } },
	chip: {
		display: "inline-flex",
		alignItems: "center",
		gap: 2,
		maxWidth: "100%",
		height: `calc(${density.control} - 8px)`,
		paddingInlineStart: space.sm,
		borderRadius: corner.pill,
		backgroundColor: color.selected,
		color: color.fg,
		fontSize: font.sm,
	},
	chipInvalid: {
		backgroundColor: `color-mix(in srgb, ${color.danger} 12%, ${color.panel})`,
		color: color.danger,
		textDecorationLine: "underline",
		textDecorationStyle: "wavy",
		textDecorationColor: color.danger,
	},
	chipText: { minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	chipRemove: {
		display: "grid",
		placeItems: "center",
		width: { default: 22, "@media (pointer: coarse)": 32 },
		height: { default: 22, "@media (pointer: coarse)": 32 },
		padding: 0,
		borderWidth: 0,
		borderRadius: corner.pill,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: "inherit",
		fontSize: font.base,
		lineHeight: 1,
		cursor: "pointer",
		outline: { default: "none", ":focus-visible": `${stroke.focus} solid ${color.focusRing}` },
		// a finger gets 44px around the small ×
		position: { default: null, "@media (pointer: coarse)": "relative" },
		"::after": { content: touchArea.content, position: "absolute", insetInline: touchArea.reach, insetBlock: touchArea.reach },
	},
	query: {
		flexGrow: 1,
		flexBasis: 120,
		minWidth: 0,
		height: { default: 24, "@media (pointer: coarse)": density.control },
		padding: 0,
		borderWidth: 0,
		backgroundColor: "transparent",
		color: color.fg,
		fontFamily: "inherit",
		fontSize: { default: font.sm, "@media (pointer: coarse)": 16 },
		outline: "none",
		"::placeholder": { color: color.faint },
	},
	suggestions: {
		position: "absolute",
		zIndex: 2,
		top: "100%",
		insetInline: 0,
		display: "flex",
		flexDirection: "column",
		marginTop: space.xs,
		padding: space.xs,
		borderRadius: corner.popover,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.overlay,
		boxShadow: elevation.menu,
	},
	hiddenList: { display: "none" },
	suggestion: {
		display: "flex",
		alignItems: "center",
		gap: space.sm,
		minHeight: { default: 36, "@media (pointer: coarse)": 44 },
		paddingInline: space.sm,
		borderRadius: corner.tag,
		cursor: "pointer",
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
	},
	suggestionActive: { backgroundColor: color.selected },
	smallAvatar: { width: 28, height: 28 },
	fieldError: { margin: 0, color: color.danger, fontSize: font.sm },
	roleField: { flexShrink: 0 },
	errorRow: { display: "flex", flexWrap: "wrap", alignItems: "center", gap: space.sm, justifyContent: "space-between" },
	generalRole: { alignSelf: "flex-start" },
	grow: { flexGrow: 1, minWidth: 180 },
	select: { height: density.control, paddingInline: space.md, borderRadius: corner.control },
	heading: { margin: 0, color: color.muted, fontSize: font.sm, fontWeight: weight.medium },
	list: { display: "flex", flexDirection: "column", margin: 0, padding: 0, listStyle: "none" },
	entry: { display: "flex", flexDirection: "column", gap: space.sm, minHeight: `calc(${density.control} + 12px)`, justifyContent: "center", paddingBlock: space.xs },
	// on a narrow card the role and its actions drop below the name rather than squeezing it to a letter
	entryRow: { display: "flex", flexWrap: "wrap", alignItems: "center", columnGap: space.md, rowGap: space.xxs, minWidth: 0 },
	who: { display: "flex", flexDirection: "column", flexGrow: 1, flexBasis: 0, minWidth: "min(100%, 140px)" },
	name: { margin: 0, fontSize: font.sm, fontWeight: weight.medium, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	you: { color: color.faint },
	detail: { margin: 0, color: color.muted, fontSize: font.xs, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" },
	controls: { display: "flex", alignItems: "center", gap: space.xs, flexShrink: 0, marginInlineStart: "auto" },
	roleSelect: {
		height: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control },
		paddingInline: space.sm,
		borderWidth: stroke.control,
		borderStyle: "solid",
		borderColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.line }, ":focus-visible": color.fg },
		boxShadow: { default: "none", ":focus-visible": `0 0 0 3px ${tint.fgWash}` },
		borderRadius: corner.control,
		backgroundColor: { default: "transparent", ":hover": { default: null, "@media (hover: hover) and (pointer: fine)": color.hover } },
		color: color.fg,
		fontFamily: "inherit",
		fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" },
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
		borderRadius: corner.pill,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.raised,
		color: color.muted,
		fontSize: font.xs,
		fontWeight: weight.medium,
		whiteSpace: "nowrap",
	},
	avatar: {
		display: "inline-flex",
		alignItems: "center",
		justifyContent: "center",
		flexShrink: 0,
		width: 28,
		height: 28,
		borderRadius: corner.pill,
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
		borderRadius: corner.control,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
		fontSize: font.sm,
	},
	confirmText: { margin: 0, flexGrow: 1, minWidth: 200, lineHeight: 1.45 },
	general: { display: "flex", alignItems: "flex-start", gap: space.md },
	generalText: { display: "flex", flexDirection: "column", gap: space.xs, flexGrow: 1, minWidth: 0 },
	generalSelect: { alignSelf: "flex-start", height: { default: `calc(${density.control} - 4px)`, "@media (pointer: coarse)": density.control }, paddingInline: space.sm },
	muted: { margin: 0, color: color.muted, fontSize: font.sm, lineHeight: 1.45 },
	note: { margin: 0, color: color.muted, fontSize: font.sm, lineHeight: 1.5 },
	applying: { margin: 0, color: color.info, fontSize: font.sm },
	error: {
		margin: 0,
		paddingBlock: space.sm,
		paddingInline: space.md,
		borderRadius: corner.control,
		backgroundColor: color.raised,
		boxShadow: `inset 0 0 0 ${stroke.hairline} ${color.line}`,
		color: color.danger,
		fontSize: font.sm,
	},
	footer: { display: "flex", alignItems: "center", gap: space.md, flexWrap: "wrap" },
	invite: { display: "flex", flexDirection: "column", alignItems: "flex-start", gap: space.xs },
	inviteRow: { display: "flex", alignItems: "center", gap: space.sm, alignSelf: "stretch" },
	inviteInput: { flexGrow: 1, minWidth: 0, height: density.control, fontFamily: family.mono, fontVariantLigatures: "none", fontSize: { default: font.sm, "@media (pointer: coarse)": "1rem" } },
	spacer: { flexGrow: 1 },
	copied: { color: color.success, fontSize: font.sm },
})

const kindMark = { group: "◎", domain: "@", link: "↗" } as const

/** A role as a small pill: "Owner", "Can edit". */
export const RoleBadge = <M>(h: Html.H<M>, options: {
	/** the role's name: "Owner" */
	readonly label: string
}) =>
	h.span.attrs(sx(styles.badge)).children(options.label)

const KeepButton = /* @__PURE__ */ Html.ref("Share.keep", "button")
/** Where focus goes back to when a removal is called off. */
const RemoveButton = /* @__PURE__ */ Html.ref("Share.remove", "button")
const QueryInput = /* @__PURE__ */ Html.ref("Share.query", "input")
const PersonSelect = /* @__PURE__ */ Html.ref("Share.person", "select")
const GeneralSelect = /* @__PURE__ */ Html.ref("Share.general", "select")

const focus = <N extends HTMLElement>(ref: Renderer.Ref<N>) =>
	HtmlCommand.focus(ref, () => ShareMessage.CompletedFocus())

/** Who has which role on one object, add people, change roles, and general access. */
export const Share = /* @__PURE__ */ Html.component(ShareLogic, { message: ShareBrowserMessage }).make({
	subscriptions: ($) => [ShareAgent($)],
	update: {
		// the host's part runs after the core's: focus follows what the core did
		AddedEntry: ($, { id, role }) => (addProblem($.props, id, role) === undefined ? $.run(focus(PersonSelect)) : $.model),
		ClickedRemove: ($, { id }) => ($.model.removing === id ? $.run(focus(KeepButton.at(id))) : $.model),
		ClickedKeep: ($, { id }) => $.run(focus(RemoveButton.at(id))),
		CancelledGeneral: ($) => $.run(focus(GeneralSelect)),
		PickedSuggestion: ($) => $.run(focus(QueryInput)),
		ClickedRemovePick: ($) => $.run(focus(QueryInput)),
		SubmittedInvite: ($) => (addRowShown($.props) ? $.run(focus(QueryInput)) : $.model),
		ClickedRetryInvite: ($) => $.run(focus(QueryInput)),
		ClickedCopyLink: ($) =>
			$.props.link === undefined
				? $.model
				: $.evolve({ copied: null }).run(CopyLink.make({ text: Redacted.make($.props.link), which: "link" })),
		ClickedCopyInvite: ($) =>
			$.props.invite?.url === undefined ? $.model : $.run(CopyLink.make({ text: $.props.invite.url, which: "invite" })),
		CompletedCopy: ($, { ok, which }) => {
			const copies = $.model.copies + 1
			// "copied" goes after a moment; "couldn't copy" stays, with the link to select
			const next = which === "link" ? $.evolve({ copied: ok, copies }) : $.evolve({ inviteCopied: ok, copies })
			return ok ? next.run(WaitAfterCopy.make({ copies })) : next
		},
		CompletedWait: ($, { copies }) =>
			copies === $.model.copies
				? $.evolve({ copied: $.model.copied === true ? null : $.model.copied, inviteCopied: $.model.inviteCopied === true ? null : $.model.inviteCopied })
				: $.model,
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
		const inviteRole = model.role ?? defaultRole
		const suggestions = suggestionsFor(props, model.query, model.picked)
		const typed = model.query.trim()
		const offerEmail = props.inviteEmails === true && isEmail(typed) && candidateByEmail(props, typed) === undefined
		const options = [
			...suggestions.map((c) => ({ key: c.id, name: c.name, detail: c.detail, kind: c.kind as string, id: c.id })),
			...(offerEmail ? [{ key: `email:${typed}`, name: `Invite ${typed}`, detail: sharedEmail(props, typed) ? "Already has access" : "By email", kind: "email", id: typed }] : []),
		]
		const listId = `${base}-suggestions`
		const optionId = (i: number) => `${listId}-${i}`
		const problems = model.picked.flatMap((p) => {
			const problem = pickProblem(props, p)
			return problem === undefined ? [] : [problem]
		})
		const emailsPending = model.sent.filter((x) => isPending(props, x.request))
		const emailsRefused = model.sent.flatMap((x) => {
			const reason = refusalOf(props.outcomes?.findLast((o) => o.request === x.request))
			return reason === null ? [] : [{ ...x, reason }]
		})
		const chipLabel = (pick: SharePick) =>
			pick.kind === "candidate" ? (candidateOf(props, pick.value)?.name ?? pick.value) : pick.value
		const addRow =
			addRowShown(props) &&
			h.form
				.key("add")
				.attrs({ "aria-label": t(h, "share.addPeopleToObjectname", { objectName: props.objectName }), novalidate: "", ...sx(styles.add) })
				.on("submit", ShareMessage.SubmittedInvite())
				.children(
					h.div.attrs(sx(styles.addField)).children(
						h.label
							.attrs({ for: `${base}-query`, ...sx(field.label) })
							.children(props.inviteEmails === true ? t(h, "share.inviteByNameOr") : t(h, "share.addPeopleOrGroups")),
						h.div.attrs(sx(styles.tokens, problems.length > 0 && styles.tokensInvalid)).children(
							...model.picked.map((pick, i) => {
								const problem = pickProblem(props, pick)
								const label = chipLabel(pick)
								return h.span
									.key(`${pick.kind}:${pick.value}`)
									.attrs({ title: problem, ...sx(styles.chip, problem !== undefined && styles.chipInvalid) })
									.children(
										h.span.attrs(sx(styles.chipText)).children(label),
										h.button
											.attrs({ type: "button", "aria-label": t(h, "share.removeLabel", { label }), ...sx(styles.chipRemove) })
											.on("click", ShareMessage.ClickedRemovePick({ index: i }))
											.children("×"),
									)
							}),
							h.input
								.ref(QueryInput)
								.attrs({
									id: `${base}-query`,
									type: "text",
									inputmode: props.inviteEmails === true ? "email" : undefined,
									autocomplete: "off",
									spellcheck: "false",
									role: "combobox",
									"aria-autocomplete": "list",
									"aria-expanded": options.length > 0 ? "true" : "false",
									"aria-controls": listId,
									"aria-activedescendant": options.length > 0 ? optionId(Math.min(model.active, options.length - 1)) : undefined,
									"aria-describedby": problems.length > 0 ? `${base}-problems` : undefined,
									placeholder: model.picked.length > 0 ? "" : (props.inviteEmails === true ? t(h, "share.namesOrEmailsComma") : t(h, "share.searchPeopleAndGroups")),
									...sx(styles.query),
								})
								.value(model.query)
								.on("input", ({ value }) => ShareMessage.UpdatedQuery({ value }))
								.on(
									"keydown",
									({ key, composing }) =>
										composing
											? undefined
											: key === "ArrowDown" || key === "ArrowUp"
												? options.length > 0 ? ShareMessage.PressedQueryKey({ key }) : undefined
												: key === "Enter" || key === "," || key === ";"
													? typed !== "" ? ShareMessage.PressedQueryKey({ key: key === ";" ? "," : key }) : key === "Enter" ? ShareMessage.SubmittedInvite() : undefined
													: key === "Tab"
														? typed !== "" ? ShareMessage.PressedQueryKey({ key }) : undefined
														: key === "Backspace"
															? model.query === "" && model.picked.length > 0 ? ShareMessage.PressedQueryKey({ key }) : undefined
															: key === "Escape" && model.query !== ""
																? ShareMessage.PressedQueryKey({ key })
																: undefined,
									{ preventDefault: true },
								),
						),
						h.div
							.attrs({ id: listId, role: "listbox", "aria-label": t(h, "share.suggestions"), ...sx(styles.suggestions, options.length === 0 && styles.hiddenList) })
							.children(
								...options.map((o, i) =>
									h.div
										.key(o.key)
										.attrs({
											id: optionId(i),
											role: "option",
											"aria-selected": `${i === model.active}`,
											...sx(styles.suggestion, i === model.active && styles.suggestionActive),
										})
										.on("mousedown", () => ShareMessage.PickedSuggestion({ index: i }), { preventDefault: true })
										.children(
											o.kind === "email"
												? h.span.attrs({ "aria-hidden": "true", ...sx(styles.avatar, styles.smallAvatar) }).children("@")
												: marker({ id: o.id, name: o.name, kind: o.kind }),
											h.span.attrs(sx(styles.who)).children(
												h.span.attrs(sx(styles.name)).children(o.name),
												o.detail !== undefined && h.span.attrs(sx(styles.detail)).children(o.detail),
											),
										),
								),
							),
						problems.length > 0 &&
							h.p.attrs({ id: `${base}-problems`, role: "alert", ...sx(styles.fieldError) }).children(problems[0]!),
					),
					h.div.attrs(sx(styles.addActions)).children(
						h.label.attrs(sx(field.label, styles.roleField)).children(
							h.span.attrs(sx(visuallyHidden)).children(t(h, "share.role")),
							h.select
								.attrs({ name: "role", "aria-label": t(h, "share.roleForThePeople"), ...sx(field.input, styles.select) })
								.on("change", ({ value }) => ShareMessage.PickedInviteRole({ role: value }))
								.children(...roleOptions(inviteRole)),
						),
						Button(h, { tone: "primary", type: "submit" })
							.disabled(model.picked.length === 0 && typed === "")
							.children(emailsPending.length > 0 ? t(h, "share.inviting") : t(h, "share.invite")),
					),
				)
		const inviteNotes = [
			...emailsPending.map((x) =>
				h.p
					.key(`pending-${x.request}`)
					.attrs({ role: "status", ...sx(styles.applying) })
					.children(t(h, "share.invitingValue", { value: (x.emails.length === 1 ? x.emails[0]! : t(h, "share.lengthPeople", { length: x.emails.length })) })),
			),
			...emailsRefused.map((x) =>
				h.div
					.key(`refused-${x.request}`)
					.attrs({ role: "alert", ...sx(styles.error, styles.errorRow) })
					.children(
						h.span.children(t(h, "share.couldnTInviteEmails", { emails: x.emails.join(", "), reason: x.reason })),
						Button(h, { size: "sm" }).on("click", ShareMessage.ClickedRetryInvite({ request: x.request })).children(t(h, "share.editAndRetry")),
					),
			),
		]

		const entries = h.ul.attrs({ "aria-label": t(h, "share.peopleWithAccess"), ...sx(styles.list) }).children(
			...props.entries.map((entry) => {
				const canChange = changeable(props, entry)
				const removing = model.removing === entry.id
				const label = `${entry.name}${entry.you === true ? " (you)" : ""}`
				return h.li.key(entry.id).attrs({ "aria-busy": isPending(props, entry.id) ? "true" : undefined, ...sx(styles.entry) }).children(
					h.div.attrs(sx(styles.entryRow)).children(
						marker(entry),
						h.div
							.attrs(sx(styles.who))
							.children(
								h.p
									.attrs(sx(styles.name))
									.children(entry.name, entry.you && h.span.attrs(sx(styles.you)).children(t(h, "share.you"))),
								(entry.detail !== undefined || entry.source !== undefined) &&
									h.p
										.attrs(sx(styles.detail))
										.children([entry.detail, entry.source].filter((p) => p !== undefined).join(" · ")),
							),
						h.div.attrs(sx(styles.controls)).children(
							canChange
								? h.select
										.attrs({ "aria-label": t(h, "share.roleForLabel", { label }), ...sx(styles.roleSelect) })
										.on("change", ({ value }) => ShareMessage.PickedRole({ id: entry.id, role: value }))
										.children(...roleOptions(entry.role))
								: RoleBadge(h, { label: roleLabel(props, entry.role) }),
							canChange &&
								!removing &&
								Button(h, { size: "sm", emphasis: "ghost" })
									.ref(RemoveButton.at(entry.id))
									.attrs({ "aria-label": t(h, "share.removeLabel", { label }) })
									.on("click", ShareMessage.ClickedRemove({ id: entry.id }))
									.children(t(h, "share.remove")),
							!canChange &&
								entry.lockedReason !== undefined && entry.lockedReason.toLocaleLowerCase() !== roleLabel(props, entry.role).toLocaleLowerCase() &&
								h.span.attrs(sx(styles.locked)).children(entry.lockedReason),
						),
					),
					removing &&
						h.div
							.attrs({ role: "group", "aria-label": t(h, "share.removeLabel2", { label }), ...sx(styles.confirm) })
							.on("keydown", ({ key }) => (key === "Escape" ? ShareMessage.ClickedKeep({ id: entry.id }) : undefined))
							.children(
								h.p
									.attrs(sx(styles.confirmText))
									.children(
										t(h, "share.removeNameSAccess", { name: entry.name, objectName: props.objectName, value: (entry.kind === "group" ? t(h, "share.everyoneInTheGroup") : "") }),
									),
								Button(h, { size: "sm" })
									.ref(KeepButton.at(entry.id))
									.on("click", ShareMessage.ClickedKeep({ id: entry.id }))
									.children(t(h, "share.keep")),
								Button(h, { size: "sm", tone: "danger" })
									.on("click", ShareMessage.ConfirmedRemove({ id: entry.id }))
									.children(t(h, "share.remove")),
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
					canManage(props)
						? h.select
								.key(`general-${model.attempt}`)
								.ref(GeneralSelect)
								.attrs({
									"aria-label": t(h, "share.generalAccess"),
									"aria-describedby": `${base}-general-description`,
									...sx(field.input, styles.generalSelect),
								})
								.on("change", ({ value }) => ShareMessage.PickedGeneral({ value }))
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
					canManage(props) &&
						general.role !== undefined &&
						generalIndex(props, general.value) > 0 &&
						h.select
							.key(`general-role-${model.attempt}`)
							.attrs({ "aria-label": t(h, "share.roleForValue", { value: (current?.label ?? t(h, "share.generalAccess2")) }), ...sx(styles.roleSelect, styles.generalRole) })
							.on("change", ({ value }) => ShareMessage.PickedGeneralRole({ role: value }))
							.children(...roleOptions(general.role)),
					h.p
						.attrs({ id: `${base}-general-description`, ...sx(styles.muted) })
						.children(
							[
								current?.description,
								general.role === undefined || generalIndex(props, general.value) <= 0 || canManage(props)
									? undefined
									: roleLabel(props, general.role),
							]
								.filter((p) => p !== undefined)
								.join(" · "),
						),
					widening !== undefined &&
						h.div
							.attrs({ role: "group", "aria-label": t(h, "share.confirmWiderAccess"), ...sx(styles.confirm) })
							.on("keydown", ({ key }) => (key === "Escape" ? ShareMessage.CancelledGeneral() : undefined))
							.children(
								h.p
									.attrs(sx(styles.confirmText))
									.children(
										t(h, "share.changeToLabelReplace", { label: widening.label, replace: (widening.description ?? "More people will be able to open it.").replace(/\.?$/u, ".") }),
									),
								Button(h, { size: "sm" }).on("click", ShareMessage.CancelledGeneral()).children(t(h, "share.cancel")),
								Button(h, { size: "sm", tone: "warning" })
									.on("click", ShareMessage.ConfirmedGeneral({ value: widening.value }))
									.children(t(h, "share.shareMoreWidely")),
							),
				),
			)
		const footer = [
			props.link !== undefined &&
				Button(h, { size: "sm" }).on("click", ShareMessage.ClickedCopyLink()).children(t(h, "share.copyLink")),
			h.span.attrs({ role: "status", ...sx(liveRegion.quiet, styles.copied) }).children(model.copied === true ? t(h, "share.linkCopied") : null),
			h.span.attrs({ role: "status", ...sx(liveRegion.quiet, styles.muted) }).children(model.copied === false ? t(h, "share.couldnTCopyThe", { link: (props.link ?? "") }) : null),
			h.span.attrs(sx(styles.spacer)),
			dialog && Button(h, { tone: "primary" }).on("click", ShareMessage.ClickedClose()).children(t(h, "share.done")),
		] as const
		const invite = props.invite
		const inviteBlock =
			invite !== undefined &&
			(canManage(props) || invite.url !== undefined) &&
			h.div.attrs(sx(styles.invite)).children(
				invite.url === undefined
					? Button(h, { size: "sm" })
							.disabled(!mayInvite(props))
							.on("click", ShareMessage.ClickedInviteLink())
							.children(invitePending(props) ? t(h, "share.makingALink") : (invite.label ?? t(h, "share.createInviteLink")))
					: h.div.attrs(sx(styles.inviteRow)).children(
							h.input
								.attrs({
									type: "text",
									readonly: "",
									value: Redacted.value(invite.url),
									"aria-label": t(h, "share.inviteLink"),
									"aria-describedby": invite.note === undefined ? undefined : `${base}-invite-note`,
									...sx(field.input, styles.inviteInput),
								}),
							Button(h, { size: "sm", tone: "primary" })
								.on("click", ShareMessage.ClickedCopyInvite())
								.children(t(h, "share.copyInviteLink")),
						),
				h.span.attrs({ role: "status", ...sx(liveRegion.quiet, styles.muted) }).children(invitePending(props) ? t(h, "share.makingALink") : null),
				h.span.attrs({ role: "status", ...sx(liveRegion.quiet, styles.copied) }).children(model.inviteCopied === true ? t(h, "share.inviteLinkCopied") : null),
				h.span.attrs({ role: "status", ...sx(liveRegion.quiet, styles.muted) }).children(model.inviteCopied === false ? t(h, "share.couldnTCopySelect") : null),
				invite.note !== undefined &&
					h.p.attrs({ id: `${base}-invite-note`, ...sx(styles.muted) }).children(invite.note),
			)
		const content = [
			!canManage(props) &&
				h.p.attrs({ role: "note", ...sx(styles.note) }).children(props.readOnlyReason ?? t(h, "share.youCanSeeWho")),
			addRow,
			...inviteNotes,
			inviteBlock,
			refusalIn(props) !== null && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(refusalIn(props)),
			h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.applying) }).children(props.applying !== undefined ? props.applying : null),
			h.p.attrs(sx(styles.heading)).children(t(h, "share.peopleWithAccess")),
			entries,
			general !== undefined && h.p.attrs(sx(styles.heading)).children(t(h, "share.generalAccess")),
			generalBlock,
			props.note !== undefined && h.p.attrs(sx(styles.note)).children(props.note),
		] as const
		if (dialog) {
			return Dialog(h, {
				open: props.open === true,
				onOpenChange: () => ShareMessage.ClickedClose(),
				size: "md",
				title,
				children: [h.div.attrs(sx(styles.body)).children(...content)], footer: [h.div.attrs(sx(styles.footer, styles.grow)).children(...footer)],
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
}).pipe(Component.provide(browserClipboardLayer))
