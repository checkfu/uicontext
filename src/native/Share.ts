import { Pressable } from "@effect/ui-native/kit/Pressable"
import { Share as SystemShare } from "@effect/ui-native/kit/Share"
import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Redacted, Schema } from "effect"
import { refusalOf } from "../domain/Outcome.ts"
import { labels } from "../locale/labels.ts"
import { shareLabels } from "../locale/en/share.ts"
import {
	addRowShown,
	candidateByEmail,
	candidateOf,
	canManage,
	changeable,
	generalIndex,
	invitePending,
	isEmail,
	isPending,
	mayInvite,
	pickProblem,
	refusalIn,
	removeProblem,
	roleLabel,
	roleProblem,
	ShareCoreMessage,
	ShareLogic,
	type SharePick,
	sharedEmail,
	suggestionsFor,
} from "../Share.core.ts"
import { Avatar } from "./Avatar.ts"
import { Button } from "./Button.ts"
import { Chip } from "./Chip.ts"
import { Icon } from "./Icon.ts"
import { Sheet } from "./Sheet.ts"
import { themed, themeOf, pressFeedback } from "./Theme.ts"
import { a11yState } from "./AccessibilityState.ts"

export { GeneralOption, RoleOption, ShareCandidate, ShareEntry, ShareEvents, ShareProps } from "../Share.core.ts"

const { t } = labels(shareLabels)

// Sharing on a phone: the browser's rules (../Share.core.ts) as rows. A role you may change opens
// the roles under its row, with Remove; Remove and wider general access ask first, in the row. The
// link and an invite link go to the system's share sheet, where Copy is too. With `layout: "dialog"` it is a
// sheet; otherwise it sits in the screen.
//
//   Share(h, { props: { objectName: "Q3 plan", roles, entries, candidates, general, link, can: ["manage"] },
//     onEmit: { RequestedAdd: ({ id, role }) => ..., RequestedRole: ..., RequestedGeneral: ... } })

const NativeMessage = UiSchema.TaggedEnum({
	/** a role button: the roles under an entry's row, "invite" for the add row's, "general" for general access */
	ToggledRoles: { for: Schema.String },
	PressedShareLink: {},
	PressedShareInvite: {},
})

const styles = themed((t) => ({
	root: { gap: t.space.lg },
	section: { gap: t.space.sm },
	heading: { ...t.type.control, color: t.color.muted },
	field: {
		...t.type.body,
		fontSize: t.font.lg,
		lineHeight: undefined,
		color: t.color.fg,
		backgroundColor: t.color.panel,
		minHeight: t.density.control,
		paddingHorizontal: t.space.lg,
		borderWidth: t.stroke.control,
		borderColor: t.color.controlLine,
		borderRadius: t.corner.control,
	},
	wrap: { flexDirection: "row", flexWrap: "wrap", gap: t.space.xs },
	card: { backgroundColor: t.color.panel, borderWidth: t.stroke.hairline, borderColor: t.color.line, borderRadius: t.corner.card, borderCurve: "continuous", overflow: "hidden" },
	row: { gap: t.space.sm, paddingHorizontal: t.space.lg, paddingVertical: t.space.md, borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
	first: { borderTopWidth: 0 },
	line: { flexDirection: "row", alignItems: "center", gap: t.space.lg, minHeight: t.density.row },
	busy: { opacity: 0.6 },
	who: { flex: 1, minWidth: 0 },
	name: { ...t.type.body, fontSize: t.font.lg, fontWeight: t.weight.medium, color: t.color.fg },
	detail: { ...t.type.meta, color: t.color.muted },
	// the size of a person's avatar beside it, so every name starts on one line
	mark: { width: 24, height: 24, borderRadius: t.corner.pill, backgroundColor: t.color.raised, alignItems: "center", justifyContent: "center" },
	role: { ...t.type.meta, color: t.color.muted, backgroundColor: t.color.selected, paddingHorizontal: t.space.md, paddingVertical: t.space.xxs, borderRadius: t.corner.pill, overflow: "hidden" },
	rolePick: { flexDirection: "row", alignItems: "center", gap: t.space.xs, minHeight: t.density.control, paddingHorizontal: t.space.md, borderRadius: t.corner.control, borderWidth: t.stroke.control, borderColor: t.color.line },
	rolePickText: { ...t.type.control, color: t.color.fg },
	pressed: { backgroundColor: t.color.hover },
	indent: { paddingStart: 28 + t.space.lg },
	actions: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: t.space.sm, paddingStart: 28 + t.space.lg },
	confirm: { ...t.type.body, color: t.color.muted, flexBasis: "100%" },
	suggestion: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.row, paddingHorizontal: t.space.lg },
	note: { ...t.type.body, color: t.color.muted },
	error: { ...t.type.body, color: t.color.danger },
	link: { ...t.type.code, color: t.color.fg, backgroundColor: t.color.raised, padding: t.space.md, borderRadius: t.corner.control },
} as const))

const kindMark = { group: "people", domain: "building", link: "link", email: "mail" } as const

export const Share = /* @__PURE__ */ Native.component(ShareLogic, {
	message: NativeMessage,
	model: Schema.Struct({ roles: Schema.NullOr(Schema.String) }),
}).make({
	init: () => ({ roles: null }),
	update: {
		ToggledRoles: ($, { for: target }) => $.evolve({ roles: $.model.roles === target ? null : target }),
		// a pick closes the roles; the core asked for the change
		PickedRole: ($) => $.evolve({ roles: null }),
		PickedInviteRole: ($) => $.evolve({ roles: null }),
		PickedGeneralRole: ($) => $.evolve({ roles: null }),
		ClickedClose: ($) => $.evolve({ roles: null }),
		// the system's share sheet: Copy, Messages, Mail
		PressedShareLink: ($) => ($.props.link === undefined ? $.model : $.run(SystemShare.make({ message: $.props.link }).pipe(Command.asNoop))),
		PressedShareInvite: ($) =>
			$.props.invite?.url === undefined ? $.model : $.run(SystemShare.make({ message: Redacted.value($.props.invite.url) }).pipe(Command.asNoop)),
	},
	view: (h, model) => {
		const props = h.props
		const theme = themeOf(h)
		const s = styles(theme)
		const manage = canManage(props)
		const title = props.title ?? `Share “${props.objectName}”`
		const defaultRole = props.defaultRole ?? props.roles[0]?.value ?? ""
		const inviteRole = model.role ?? defaultRole
		const typed = model.query.trim()
		const suggestions = suggestionsFor(props, model.query, model.picked)
		const offerEmail = props.inviteEmails === true && isEmail(typed) && candidateByEmail(props, typed) === undefined

		const marker = (id: string, name: string, kind: string) =>
			kind === "person" || kind === "agent"
				? Avatar(h, { id, name, agent: kind === "agent", size: "sm", decorative: true })
				: h.view.style(s.mark).prop("importantForAccessibility", "no-hide-descendants").children(Icon(h, kindMark[kind as keyof typeof kindMark] ?? "people", { size: 14, color: theme.color.muted }))

		// the roles a row offers, under it, once its role button is pressed
		const roleChoices = (target: string, current: string, pick: (role: string) => typeof ShareCoreMessage.Type) =>
			model.roles === target &&
			h.view.style({ ...s.wrap, ...s.indent }).prop("role", "radiogroup").prop("accessibilityLabel", t(h, "share.role")).children(
				...props.roles.flatMap((r) =>
					roleProblem(props, r.value) === undefined ? [Chip(h, { label: r.label, selected: r.value === current, onPress: pick(r.value), testID: `share-role-${target}-${r.value}` }).key(r.value)] : [],
				),
			)
		const rolePick = (target: string, label: string, current: string, busy = false) =>
			Pressable(h, { ...(busy ? {} : { onPress: NativeMessage.ToggledRoles({ for: target }) }), props: { disabled: busy, ...pressFeedback(s.pressed) } })
				.style(s.rolePick)
				.prop("role", "button")
				.prop("accessibilityLabel", `${label}: ${roleLabel(props, current)}`)
				.prop("accessibilityState", a11yState({ expanded: model.roles === target }))
				.prop("testID", `share-roles-${target}`)
				.children(
					h.text.style(s.rolePickText).prop("importantForAccessibility", "no").children(roleLabel(props, current)),
					Icon(h, "chevronDown", { size: 14, color: theme.color.muted }),
				)

		// --- the add row: chips for who's picked, the field, suggestions, a role and Invite
		const chipLabel = (pick: SharePick) => (pick.kind === "candidate" ? (candidateOf(props, pick.value)?.name ?? pick.value) : pick.value)
		const emailsPending = model.sent.filter((x) => isPending(props, x.request))
		const emailsRefused = model.sent.flatMap((x) => {
			const reason = refusalOf(props.outcomes?.findLast((o) => o.request === x.request))
			return reason === null ? [] : [{ ...x, reason }]
		})
		const addRow =
			addRowShown(props) &&
			h.view.style(s.section).children(
				model.picked.length > 0 &&
					h.view.style(s.wrap).children(
						...model.picked.map((pick, index) => {
							const problem = pickProblem(props, pick)
							return Chip(h, { label: problem === undefined ? chipLabel(pick) : `${chipLabel(pick)} ⚠`, onRemove: ShareCoreMessage.ClickedRemovePick({ index }), removeLabel: t(h, "share.removeLabel", { label: chipLabel(pick) }) }).key(`${pick.kind}:${pick.value}`)
						}),
					),
				...model.picked.flatMap((pick) => {
					const problem = pickProblem(props, pick)
					return problem === undefined ? [] : [h.text.key(`problem:${pick.value}`).style(s.error).children(problem)]
				}),
				h.input
					.style(s.field)
					.value(model.query)
					.placeholder(props.inviteEmails === true ? t(h, "share.namesOrEmailsComma") : t(h, "share.searchPeopleAndGroups"))
					.prop("placeholderTextColor", theme.color.faint)
					.prop("keyboardType", props.inviteEmails === true ? "email-address" : "default")
					.prop("autoCapitalize", "none")
					.prop("autoCorrect", false)
					.prop("returnKeyType", "done")
					.prop("accessibilityLabel", props.inviteEmails === true ? t(h, "share.inviteByNameOr") : t(h, "share.addPeopleOrGroups"))
					.prop("testID", "share-query")
					.on("input", ({ value }) => ShareCoreMessage.UpdatedQuery({ value }))
					.on("submit", () => ShareCoreMessage.PressedQueryKey({ key: "Enter" })),
				(suggestions.length > 0 || offerEmail) &&
					h.view.style(s.card).prop("role", "list").prop("accessibilityLabel", t(h, "share.suggestions")).children(
						...suggestions.map((c, index) =>
							Pressable(h, { onPress: ShareCoreMessage.PickedSuggestion({ index }), props: { ...pressFeedback(s.pressed) } })
								.key(c.id)
								.style({ ...s.suggestion, ...(index === 0 ? {} : { borderTopWidth: theme.stroke.hairline, borderColor: theme.color.line }) })
								.prop("role", "button")
								.prop("accessibilityLabel", c.detail === undefined ? c.name : `${c.name}, ${c.detail}`)
								.children(
									marker(c.id, c.name, c.kind),
									h.view.style(s.who).children(
										h.text.style(s.name).prop("numberOfLines", 1).children(c.name),
										c.detail !== undefined && h.text.style(s.detail).prop("numberOfLines", 1).children(c.detail),
									),
								),
						),
						offerEmail &&
							Pressable(h, { onPress: ShareCoreMessage.PickedSuggestion({ index: suggestions.length }), props: { ...pressFeedback(s.pressed) } })
								.key(`email:${typed}`)
								.style(s.suggestion)
								.prop("role", "button")
								.children(
									marker(typed, typed, "email"),
									h.view.style(s.who).children(
										h.text.style(s.name).prop("numberOfLines", 1).children(`Invite ${typed}`),
										h.text.style(s.detail).children(sharedEmail(props, typed) ? "Already has access" : "By email"),
									),
								),
					),
				h.view.style({ flexDirection: "row", alignItems: "center", gap: theme.space.sm }).children(
					props.roles.length > 1 && rolePick("invite", t(h, "share.roleForThePeople"), inviteRole),
					h.view.style({ flex: 1 }),
					Button(h, {
						label: emailsPending.length > 0 ? t(h, "share.inviting") : t(h, "share.invite"),
						tone: "primary",
						emphasis: "solid",
						disabled: model.picked.length === 0 && typed === "",
						onPress: ShareCoreMessage.SubmittedInvite(),
						testID: "share-invite",
					}),
				),
				model.roles === "invite" && roleChoices("invite", inviteRole, (role) => ShareCoreMessage.PickedInviteRole({ role })),
				...emailsPending.map((x) =>
					h.text.key(`pending-${x.request}`).style(s.note).prop("accessibilityLiveRegion", "polite").children(t(h, "share.invitingValue", { value: x.emails.length === 1 ? x.emails[0]! : t(h, "share.lengthPeople", { length: x.emails.length }) })),
				),
				...emailsRefused.map((x) =>
					h.view.key(`refused-${x.request}`).style(s.section).children(
						h.text.style(s.error).children(t(h, "share.couldnTInviteEmails", { emails: x.emails.join(", "), reason: x.reason })),
						Button(h, { label: t(h, "share.editAndRetry"), size: "sm", onPress: ShareCoreMessage.ClickedRetryInvite({ request: x.request }) }),
					),
				),
			)

		// --- who has access
		const entries = h.view.style(s.card).prop("role", "list").prop("accessibilityLabel", t(h, "share.peopleWithAccess")).children(
			...props.entries.map((entry, index) => {
				const busy = isPending(props, entry.id)
				const canChange = changeable(props, entry)
				const canRemove = removeProblem(props, entry.id) === undefined
				const label = entry.you === true ? `${entry.name}${t(h, "share.you")}` : entry.name
				return h.view
					.key(entry.id)
					.style({ ...s.row, ...(index === 0 ? s.first : {}), ...(busy ? s.busy : {}) })
					.prop("accessibilityState", a11yState({ busy }))
					.prop("testID", `share-entry-${entry.id}`)
					.children(
						h.view.style(s.line).children(
							marker(entry.id, entry.name, entry.kind),
							h.view.style(s.who).children(
								h.text.style(s.name).prop("numberOfLines", 1).children(label),
								(entry.source ?? entry.detail) !== undefined && h.text.style(s.detail).prop("numberOfLines", 1).children(entry.source ?? entry.detail ?? ""),
								!canChange && entry.lockedReason !== undefined && entry.lockedReason.toLocaleLowerCase() !== roleLabel(props, entry.role).toLocaleLowerCase() && h.text.style(s.detail).children(entry.lockedReason),
							),
							canChange ? rolePick(entry.id, t(h, "share.roleForLabel", { label: entry.name }), entry.role, busy) : h.text.style(s.role).children(roleLabel(props, entry.role)),
						),
						canChange && roleChoices(entry.id, entry.role, (role) => ShareCoreMessage.PickedRole({ id: entry.id, role })),
						model.removing === entry.id
							? h.view.style(s.actions).prop("accessibilityLabel", t(h, "share.removeLabel2", { label })).children(
									h.text.style(s.confirm).children(
										t(h, "share.removeNameSAccess", { name: entry.name, objectName: props.objectName, value: entry.kind === "group" ? t(h, "share.everyoneInTheGroup") : "" }),
									),
									Button(h, { label: t(h, "share.keep"), size: "sm", onPress: ShareCoreMessage.ClickedKeep({ id: entry.id }) }),
									Button(h, { label: t(h, "share.removeLabel", { label: entry.name }), size: "sm", tone: "danger", emphasis: "solid", onPress: ShareCoreMessage.ConfirmedRemove({ id: entry.id }) }),
								)
							// Remove sits with the roles once they're open, so the list reads as names and roles;
							// a row with no roles to pick keeps it in sight
							: canRemove && (!canChange || model.roles === entry.id) &&
									h.view.style(s.actions).children(
										Button(h, { label: t(h, "share.remove"), size: "sm", emphasis: "ghost", disabled: busy, onPress: ShareCoreMessage.ClickedRemove({ id: entry.id }), testID: `share-remove-${entry.id}` }),
									),
					)
			}),
		)

		// --- general access: who else can open it
		const general = props.general
		const current = general?.options.find((o) => o.value === general.value)
		const widening = general?.options.find((o) => o.value === model.widening)
		const generalBlock =
			general !== undefined &&
			h.view.style(s.section).children(
				h.text.style(s.heading).prop("role", "heading").children(t(h, "share.generalAccess")),
				h.view.style(s.card).prop("role", "radiogroup").prop("accessibilityLabel", t(h, "share.generalAccess")).children(
					...general.options.map((o, index) => {
						const checked = o.value === general.value
						const locked = o.lockedReason !== undefined || !manage
						return Pressable(h, { ...(locked ? {} : { onPress: ShareCoreMessage.PickedGeneral({ value: o.value }) }), props: { disabled: locked, ...pressFeedback(s.pressed) } })
							.key(o.value)
							.style({ ...s.row, ...(index === 0 ? s.first : {}), ...(locked && !checked ? s.busy : {}) })
							.prop("role", "radio")
							.prop("accessibilityLabel", o.label)
							.prop("accessibilityState", a11yState({ checked, disabled: locked }))
							.prop("testID", `share-general-${o.value}`)
							.children(
								h.view.style(s.line).children(
									h.view.style(s.who).children(
										h.text.style(s.name).children(o.label),
										(o.lockedReason ?? o.description) !== undefined && h.text.style(s.detail).children(o.lockedReason ?? o.description ?? ""),
									),
									checked && Icon(h, "check", { size: 18, color: theme.color.accent }),
								),
							)
					}),
				),
				manage && general.role !== undefined && generalIndex(props, general.value) > 0 &&
					h.view.style(s.section).children(
						rolePick("general", t(h, "share.roleForValue", { value: current?.label ?? t(h, "share.generalAccess2") }), general.role),
						roleChoices("general", general.role, (role) => ShareCoreMessage.PickedGeneralRole({ role })),
					),
				widening !== undefined &&
					h.view.style(s.section).prop("accessibilityLabel", t(h, "share.confirmWiderAccess")).children(
						h.text.style(s.note).children(t(h, "share.changeToLabelReplace", { label: widening.label, replace: (widening.description ?? "More people will be able to open it.").replace(/\.?$/u, ".") })),
						h.view.style(s.wrap).children(
							Button(h, { label: t(h, "share.cancel"), size: "sm", onPress: ShareCoreMessage.CancelledGeneral() }),
							Button(h, { label: t(h, "share.shareMoreWidely"), size: "sm", tone: "warning", emphasis: "solid", onPress: ShareCoreMessage.ConfirmedGeneral({ value: widening.value }), testID: "share-widen" }),
						),
					),
			)

		// --- links: the object's own, and an invitation anyone can join with
		const invite = props.invite
		const links = h.view.style(s.section).children(
			props.link !== undefined && Button(h, { label: t(h, "share.copyLink"), size: "sm", icon: Icon(h, "globe", 15), onPress: NativeMessage.PressedShareLink(), testID: "share-link" }),
			invite !== undefined &&
				(manage || invite.url !== undefined) &&
				(invite.url === undefined
					? Button(h, { label: invitePending(props) ? t(h, "share.makingALink") : (invite.label ?? t(h, "share.createInviteLink")), size: "sm", busy: invitePending(props), disabled: !mayInvite(props), onPress: ShareCoreMessage.ClickedInviteLink() })
					: h.view.style(s.section).children(
							h.text.style(s.link).prop("selectable", true).prop("accessibilityLabel", t(h, "share.inviteLink")).children(Redacted.value(invite.url)),
							Button(h, { label: t(h, "share.copyInviteLink"), size: "sm", tone: "primary", onPress: NativeMessage.PressedShareInvite() }),
						)),
			invite?.note !== undefined && h.text.style(s.note).children(invite.note),
		)

		const refusal = refusalIn(props)
		const body = h.view.style(s.root).children(
			!manage && h.text.style(s.note).children(props.readOnlyReason ?? t(h, "share.youCanSeeWho")),
			addRow,
			refusal !== null && h.text.style(s.error).prop("accessibilityLiveRegion", "assertive").children(refusal),
			props.applying !== undefined && h.text.style(s.note).prop("accessibilityLiveRegion", "polite").children(props.applying),
			h.view.style(s.section).children(h.text.style(s.heading).prop("role", "heading").children(t(h, "share.peopleWithAccess")), entries),
			generalBlock,
			links,
			props.note !== undefined && h.text.style(s.note).children(props.note),
		)

		if (props.layout === "dialog") {
			// a closed sheet draws nothing, and a view needs a root
			return h.view.children(Sheet(h, {
				key: "share",
				open: props.open === true,
				title,
				onOpenChange: (open) => (open ? undefined : ShareCoreMessage.ClickedClose()),
				children: body,
				footer: Button(h, { label: t(h, "share.done"), tone: "primary", emphasis: "solid", onPress: ShareCoreMessage.ClickedClose() }),
			}))
		}
		return h.view.prop("testID", "share").children(h.text.style({ ...theme.type.control, fontSize: theme.font.base, fontWeight: theme.weight.semibold, color: theme.color.fg }).prop("role", "heading").children(title), body)
	},
})
