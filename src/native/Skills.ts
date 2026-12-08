import * as Native from "@effect/ui-native/Native"
import { full, may, missing, type Skill, skillMatches, skillOf, SkillLibraryLogic, SkillLibraryMessage, skillRequest } from "../Skills.core.ts"
import { pendingOf, refusalOf } from "../domain/Outcome.ts"
import { formatNumber } from "../domain/Format.ts"
import { labels } from "../locale/labels.ts"
import { skillsLabels } from "../locale/en/skills.ts"
import { Button } from "./Button.ts"
import { Callout } from "./Callout.ts"
import { ConfirmDialog } from "./Dialog.ts"
import { EmptyState } from "./EmptyState.ts"
import { SkeletonList } from "./Skeleton.ts"
import { StatusBadge } from "./StatusBadge.ts"
import { Switch } from "./Switch.ts"
import { TextField } from "./TextField.ts"
import { themed, themeOf } from "./Theme.ts"

export { SkillLibraryEvents, SkillLibraryProps } from "../Skills.core.ts"

const { t } = labels(skillsLabels)

// Skills on a phone: the same library and rules as the browser's (../Skills.core.ts). Each skill is
// a row with its switch; a draft the agent wrote has Accept and Decline; Edit opens the fields in
// place; Delete asks first. Importing files and picking a scope stay in the browser.

const styles = themed((t) => ({
	root: { gap: t.space.lg },
	head: { flexDirection: "row", alignItems: "center", gap: t.space.sm },
	title: { ...t.type.cardTitle, color: t.color.fg, flex: 1 },
	limit: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	list: { gap: 0 },
	skill: { gap: t.space.sm, paddingVertical: t.space.md, borderBottomWidth: t.stroke.hairline, borderColor: t.color.line },
	draft: { paddingHorizontal: t.space.lg, borderRadius: t.corner.control, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.raised, marginVertical: t.space.xs },
	top: { flexDirection: "row", alignItems: "flex-start", gap: t.space.md },
	text: { flex: 1, minWidth: 0, gap: t.space.xxs },
	name: { ...t.type.control, fontWeight: t.weight.semibold, color: t.color.fg },
	desc: { ...t.type.body, color: t.color.muted },
	meta: { ...t.type.meta, color: t.color.faint },
	badges: { flexDirection: "row", flexWrap: "wrap", gap: t.space.xs },
	error: { ...t.type.meta, color: t.color.danger },
	actions: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm },
	// a row of ghost buttons lines its first label up with the text above
	ghostRow: { marginStart: -t.space.md },
	editor: { gap: t.space.md, padding: t.space.lg, borderRadius: t.corner.card, borderWidth: t.stroke.hairline, borderColor: t.color.line, backgroundColor: t.color.panel },
	sub: { ...t.type.meta, color: t.color.muted },
} as const))

export const SkillLibrary = Native.component(SkillLibraryLogic).make({
	view: (h, model) => {
		const props = h.props
		const s = styles(themeOf(h))
		const noun = props.noun ?? "skill"
		const deleteLabel = props.deleteCopy?.label ?? "Delete"
		const pending = pendingOf(props.outcome)
		const refusal = refusalOf(props.outcome)
		const busy = (action: string, id: string) => pending === skillRequest(action, id)
		const shown = props.skills.filter((k) => skillMatches(k, model.query))
		const deleting = model.deleting === null ? undefined : skillOf(props, model.deleting)
		const d = model.editing
		const saving = pending === "save"

		const editor = d !== null && h.view.key(`edit-${d.id ?? "new"}`).style(s.editor).children(
			TextField(h, { key: "skill-name", label: t(h, "skills.name"), value: d.name, required: true, ...(d.tried && d.name.trim() === "" ? { error: "Add a name." } : {}), onChange: (name) => SkillLibraryMessage.UpdatedDraft({ name }), testID: "skill-name" }),
			TextField(h, { key: "skill-description", label: t(h, "skills.descriptionWhenShouldIt"), value: d.description, required: true, multiline: true, ...(d.tried && d.description.trim() === "" ? { error: "Add a description." } : {}), onChange: (description) => SkillLibraryMessage.UpdatedDraft({ description }), testID: "skill-description" }),
			TextField(h, { key: "skill-body", label: t(h, "skills.instructions"), value: d.body, multiline: true, autoCapitalize: "sentences", onChange: (body) => SkillLibraryMessage.UpdatedDraft({ body }), testID: "skill-body" }),
			d.tried && missing(d).length > 0 && h.text.style(s.error).prop("role", "alert").children(t(h, "skills.addLackingToSave", { lacking: missing(d).join(" and ") })),
			h.view.style(s.actions).children(
				Button(h, { label: t(h, "skills.save"), size: "sm", tone: "primary", busy: saving, busyLabel: t(h, "skills.saving"), disabled: pending !== null && !saving, onPress: SkillLibraryMessage.SubmittedDraft() }),
				Button(h, { label: t(h, "skills.cancel"), size: "sm", emphasis: "ghost", onPress: SkillLibraryMessage.ClickedCancelEdit() }),
			),
		)

		const skillView = (k: Skill) => {
			if (d !== null && d.id === k.id) return editor
			return h.view.key(k.id).style({ ...s.skill, ...(k.draft === true ? s.draft : {}) }).prop("testID", `skill-${k.id}`).children(
				h.view.style(s.top).children(
					h.view.style(s.text).children(
						h.text.style(s.name).prop("role", "heading").children(k.name),
						h.text.style(s.desc).children(k.description),
					),
					k.enabled !== undefined && k.draft !== true && Switch(h, {
						key: `enable-${k.id}`,
						checked: k.enabled,
						disabled: !may(props, "enable", k.id),
						ariaLabel: t(h, "skills.useName", { name: k.name }),
						onToggle: (on) => SkillLibraryMessage.ToggledEnabled({ skill: k.id, on }),
						testID: `skill-${k.id}-enable`,
					}),
				),
				(k.draft === true || k.isDefault === true || k.published === true) && h.view.style(s.badges).children(
					k.draft === true && StatusBadge(h, { tone: "warning", label: t(h, "skills.draftFromTheAgent") }),
					k.isDefault === true && StatusBadge(h, { tone: "neutral", label: t(h, "skills.default") }),
					k.published === true && StatusBadge(h, { tone: k.unsynced === true ? "warning" : "info", label: k.unsynced === true ? t(h, "skills.changesNotSynced") : t(h, "skills.published") }),
				),
				(k.origin !== undefined || k.usage !== undefined || k.version !== undefined) && h.text.style(s.meta).children([k.origin, k.version, k.usage].filter((x) => x !== undefined).join(" · ")),
				k.readOnly !== undefined && h.text.style(s.meta).children(k.readOnly.text),
				k.error !== undefined && h.text.style(s.error).prop("role", "alert").children(k.error),
				k.readOnly === undefined && h.view.style(k.draft === true ? s.actions : { ...s.actions, ...s.ghostRow }).children(
					k.draft === true && props.can.includes("accept") && Button(h, { label: t(h, "skills.accept"), size: "sm", tone: "primary", busy: busy("accept", k.id), busyLabel: t(h, "skills.accepting"), disabled: !may(props, "accept", k.id), onPress: SkillLibraryMessage.ClickedAccept({ skill: k.id }) })
						.prop("accessibilityLabel", `${t(h, "skills.accept")} ${k.name}`),
					k.draft === true && props.can.includes("accept") && Button(h, { label: t(h, "skills.decline"), size: "sm", emphasis: "outline", busy: busy("decline", k.id), disabled: !may(props, "accept", k.id), onPress: SkillLibraryMessage.ClickedDecline({ skill: k.id }) })
						.prop("accessibilityLabel", `${t(h, "skills.decline")} ${k.name}`),
					props.can.includes("edit") && Button(h, { label: t(h, "skills.edit"), size: "sm", emphasis: "ghost", disabled: d !== null || !may(props, "edit", k.id), onPress: SkillLibraryMessage.ClickedEdit({ skill: k.id }) })
						.prop("accessibilityLabel", t(h, "skills.editName", { name: k.name })),
					k.published !== undefined && k.draft !== true && props.can.includes("publish") && Button(h, { label: k.published ? t(h, "skills.unpublish") : t(h, "skills.publish"), size: "sm", emphasis: "ghost", busy: busy("publish", k.id), busyLabel: t(h, "skills.publishing"), disabled: !may(props, "publish", k.id), onPress: SkillLibraryMessage.ClickedPublish({ skill: k.id, publish: !k.published }) }),
					k.published === true && k.unsynced === true && props.can.includes("sync") && Button(h, { label: t(h, "skills.syncChanges"), size: "sm", emphasis: "ghost", busy: busy("sync", k.id), busyLabel: t(h, "skills.syncing"), disabled: !may(props, "sync", k.id), onPress: SkillLibraryMessage.ClickedSync({ skill: k.id }) })
						.prop("accessibilityLabel", t(h, "skills.syncName", { name: k.name })),
					k.draft !== true && props.can.includes("default") && Button(h, { label: k.isDefault === true ? t(h, "skills.removeDefault") : t(h, "skills.makeDefault"), size: "sm", emphasis: "ghost", disabled: !may(props, "default", k.id), onPress: SkillLibraryMessage.ClickedDefault({ skill: k.id, on: k.isDefault !== true }) }),
					k.draft !== true && props.can.includes("delete") && Button(h, { label: deleteLabel, size: "sm", emphasis: "ghost", tone: "danger", busy: busy("delete", k.id), busyLabel: props.deleteCopy?.pendingLabel ?? t(h, "skills.deleting"), disabled: !may(props, "delete", k.id), onPress: SkillLibraryMessage.ClickedDelete({ skill: k.id }) })
						.prop("accessibilityLabel", `${deleteLabel} ${k.name}`),
				),
			)
		}

		const body = props.status === "loading"
			? SkeletonList(h, { label: t(h, "skills.loadingNounS", { noun }), shape: "rows", count: 4 })
			: props.skills.length === 0
				? EmptyState(h, { title: props.empty?.title ?? t(h, "skills.noNounSYet", { noun }), ...(props.empty?.hint === undefined ? {} : { hint: props.empty.hint }), density: "compact" })
				: shown.length === 0
					? h.view.style(s.root).children(
							h.text.style(s.sub).prop("accessibilityLiveRegion", "polite").children(t(h, "skills.noNounSMatch", { noun, query: model.query.trim() })),
							h.view.style(s.actions).children(Button(h, { label: t(h, "skills.clearSearch"), size: "sm", emphasis: "ghost", onPress: SkillLibraryMessage.ClickedClearQuery() })),
						)
					: h.view.style(s.list).children(...shown.map(skillView))

		return h.view.style(s.root).prop("testID", `skills-${props.id}`).children(
			// the screen's bar names the library when the label is hidden
			(props.hideLabel !== true || props.limit !== undefined) && h.view.style(s.head).children(
				props.hideLabel !== true && h.text.style(s.title).prop("role", "heading").children(props.label),
				props.limit !== undefined && h.text.style(s.limit).children(t(h, "skills.formatOfFormat", { format: formatNumber(props.limit.used), format2: formatNumber(props.limit.max) })),
			),
			full(props) && props.limit !== undefined && Callout(h, { tone: "warning" }, t(h, "skills.youVeReachedThe", { value: formatNumber(props.limit.max), noun })),
			refusal !== null && Callout(h, { tone: "danger" }, refusal),
			props.can.includes("create") && d === null && h.view.style(s.actions).children(
				Button(h, { label: t(h, "skills.newNoun", { noun }), size: "sm", emphasis: "outline", disabled: full(props) || pending !== null, onPress: SkillLibraryMessage.ClickedNew() }),
			),
			d !== null && d.id === null && editor,
			props.skills.length > 0 && props.status !== "loading" && TextField(h, {
				key: "skills-search",
				label: t(h, "skills.searchNounS", { noun }),
				value: model.query,
				placeholder: t(h, "skills.searchNounS", { noun }),
				returnKey: "search",
				autoCapitalize: "none",
				onChange: (query) => SkillLibraryMessage.UpdatedQuery({ query }),
				testID: `skills-${props.id}-search`,
			}),
			body,
			ConfirmDialog(h, {
				key: "skills-confirm",
				open: deleting !== undefined,
				title: deleting === undefined ? t(h, "skills.deletelabelThisNoun", { deleteLabel, noun }) : `${deleteLabel} “${deleting.name}”?`,
				description: props.deleteCopy?.description ?? (deleting?.published === true
					? "It's removed here and from everyone it was published to. Agents stop using it."
					: "Agents stop using it. This can't be undone."),
				confirmLabel: deleteLabel,
				onCancel: SkillLibraryMessage.ClickedCancelDelete(),
				onConfirm: SkillLibraryMessage.ConfirmedDelete(),
			}),
		)
	},
})
