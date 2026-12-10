import { Pressable } from "@effect/ui-native/kit/Pressable"
import * as Native from "@effect/ui-native/Native"
import { activeTeams, archivedTeams } from "../domain/Team.ts"
import { pendingOf } from "../domain/Outcome.ts"
import { labels } from "../locale/labels.ts"
import { countLabels } from "../locale/en/count.ts"
import { teamsLabels } from "../locale/en/teams.ts"
import { draftProblem, membersOf, renameProblem, type Team, TeamsLogic, TeamsMessage } from "../Teams.core.ts"
import { a11yState } from "./AccessibilityState.ts"
import { Avatar } from "./Avatar.ts"
import { Button } from "./Button.ts"
import { Checkbox } from "./Checkbox.ts"
import { EmptyState } from "./EmptyState.ts"
import { Icon } from "./Icon.ts"
import { Skeleton, SkeletonGroup } from "./Skeleton.ts"
import { TextField } from "./TextField.ts"
import { themed, themeOf, pressFeedback } from "./Theme.ts"

export { Team, TeamsEvents, TeamsProps } from "../Teams.core.ts"

// Teams on a phone: the same list and requests as the browser's (../Teams.core.ts). A team's row
// opens to its people as checkboxes, with Rename and Archive under them; renaming and naming a new
// team happen in a field where the row was.

const { t } = labels(teamsLabels)
const count = labels(countLabels).t

const styles = themed((t) => ({
	root: { gap: t.space.lg },
	head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: t.space.md },
	count: { ...t.type.meta, color: t.color.faint, fontVariant: ["tabular-nums"] },
	note: { ...t.type.body, color: t.color.muted },
	card: {
		backgroundColor: t.color.panel,
		borderWidth: t.stroke.hairline,
		borderColor: t.color.line,
		borderRadius: t.corner.card,
		borderCurve: "continuous",
		overflow: "hidden",
	},
	team: { borderTopWidth: t.stroke.hairline, borderColor: t.color.line },
	first: { borderTopWidth: 0 },
	row: { flexDirection: "row", alignItems: "center", gap: t.space.md, minHeight: t.density.row + t.space.md, paddingHorizontal: t.space.lg },
	pressed: { backgroundColor: t.color.hover },
	busy: { opacity: 0.6 },
	who: { flex: 1, minWidth: 0, gap: t.space.xxs },
	name: { ...t.type.body, fontSize: t.font.lg, fontWeight: t.weight.medium, color: t.color.fg },
	archived: { color: t.color.muted },
	meta: { ...t.type.meta, color: t.color.muted, fontVariant: ["tabular-nums"] },
	faces: { flexDirection: "row", alignItems: "center" },
	face: { marginStart: -t.space.xs, borderRadius: t.corner.pill, borderWidth: 2, borderColor: t.color.panel },
	firstFace: { marginStart: 0 },
	panel: { gap: t.space.xs, paddingHorizontal: t.space.lg, paddingBottom: t.space.md },
	actions: { flexDirection: "row", flexWrap: "wrap", gap: t.space.sm, paddingTop: t.space.sm },
	form: { gap: t.space.sm, padding: t.space.lg },
	formActions: { flexDirection: "row", gap: t.space.sm },
	error: { ...t.type.meta, color: t.color.danger },
	skeletonRow: { flexDirection: "row", alignItems: "center", gap: t.space.lg, paddingHorizontal: t.space.lg, minHeight: t.density.row + t.space.lg },
} as const))

export const Teams = Native.component(TeamsLogic).make({
	view: (h, model) => {
		const props = h.props
		const theme = themeOf(h)
		const s = styles(theme)
		const pending = pendingOf(props.outcome)
		const refusal = props.outcome?._tag === "Refused" ? props.outcome : null
		const editable = props.readOnly === undefined

		const error = (request: string) =>
			refusal?.request === request && h.text.style(s.error).prop("accessibilityLiveRegion", "polite").children(refusal.reason)

		const nameForm = (options: { readonly label: string; readonly value: string; readonly problem: string | undefined; readonly save: string; readonly onChange: (name: string) => TeamsMessage; readonly onSubmit: TeamsMessage; readonly onCancel: TeamsMessage; readonly testID: string }) =>
			h.view.style(s.form).children(
				TextField(h, {
					key: options.testID,
					label: options.label,
					value: options.value,
					onChange: options.onChange,
					onSubmit: options.onSubmit,
					autoCapitalize: "words",
					returnKey: "done",
					testID: options.testID,
					...(options.problem === undefined ? {} : { error: options.problem }),
				}),
				h.view.style(s.formActions).children(
					Button(h, { label: options.save, size: "sm", emphasis: "solid", onPress: options.onSubmit }),
					Button(h, { label: t(h, "teams.cancel"), size: "sm", emphasis: "ghost", onPress: options.onCancel }),
				),
			)

		const teamRow = (team: Team, index: number) => {
			const busy = pending === team.id
			const archived = team.archived === true
			const people = membersOf(props, team)
			const open = model.open === team.id
			if (model.renaming?.team === team.id) {
				return h.view.key(team.id).style({ ...s.team, ...(index === 0 ? s.first : {}) }).children(
					nameForm({
						label: t(h, "teams.renameName", { name: team.name }),
						value: model.renaming.name,
						problem: renameProblem(props, model),
						save: t(h, "teams.save"),
						onChange: (name) => TeamsMessage.UpdatedRename({ name }),
						onSubmit: TeamsMessage.SubmittedRename(),
						onCancel: TeamsMessage.CanceledRename(),
						testID: `rename-${team.id}`,
					}),
				)
			}
			return h.view
				.key(team.id)
				.style({ ...s.team, ...(index === 0 ? s.first : {}), ...(busy ? s.busy : {}) })
				.prop("testID", `team-${team.id}`)
				.children(
					Pressable(h, { onPress: TeamsMessage.ToggledMembers({ team: team.id }), props: { ...pressFeedback(s.pressed) } })
						.style(s.row)
						.prop("role", "button")
						.prop("accessibilityLabel", `${team.name}, ${count(h, `count.member.${people.length === 1 ? "one" : "other"}`, { n: people.length })}`)
						.prop("accessibilityState", a11yState({ expanded: open, busy }))
						.prop("testID", `team-row-${team.id}`)
						.children(
							h.view.style(s.who).prop("importantForAccessibility", "no-hide-descendants").children(
								h.text.style({ ...s.name, ...(archived ? s.archived : {}) }).prop("numberOfLines", 1).children(team.key === undefined ? team.name : `${team.name}  ${team.key}`),
								h.text.style(s.meta).children(count(h, `count.member.${people.length === 1 ? "one" : "other"}`, { n: people.length })),
							),
							people.length > 0 &&
								h.view.style(s.faces).prop("importantForAccessibility", "no-hide-descendants").children(
									...people.slice(0, 3).map((p, i) =>
										h.view.key(p.id).style({ ...s.face, ...(i === 0 ? s.firstFace : {}) }).children(Avatar(h, { id: p.id, name: p.name, agent: p.kind !== "person", size: "xs", decorative: true }))),
								),
							Icon(h, open ? "chevronDown" : "forward", { size: 14, color: theme.color.muted }),
						),
					open &&
						h.view.style(s.panel).children(
							!archived &&
								h.view.prop("role", "list").prop("accessibilityLabel", t(h, "teams.peopleIn", { name: team.name })).children(
									...props.people.map((p) =>
										Checkbox(h, {
											key: p.id,
											checked: team.members.includes(p.id),
											label: p.name,
											readOnly: !editable || busy,
											onToggle: (member) => TeamsMessage.ToggledMember({ team: team.id, person: p.id, member }),
											testID: `member-${team.id}-${p.id}`,
										}),
									),
								),
							editable &&
								h.view.style(s.actions).children(
									!archived && Button(h, { label: t(h, "teams.rename"), size: "sm", onPress: TeamsMessage.ClickedRename({ team: team.id }), testID: `rename-button-${team.id}` }),
									Button(h, {
										label: t(h, archived ? "teams.restore" : "teams.archive"),
										size: "sm",
										emphasis: "ghost",
										disabled: busy,
										onPress: archived ? TeamsMessage.ClickedRestore({ team: team.id }) : TeamsMessage.ClickedArchive({ team: team.id }),
										testID: `${archived ? "restore" : "archive"}-${team.id}`,
									}),
								),
							error(team.id),
						),
				)
		}

		if (props.teams === null) {
			return SkeletonGroup(h, { label: t(h, "teams.loading"), delay: false }).children(
				...[0, 1, 2].map((i) => h.view.key(`${i}`).style(s.skeletonRow).children(Skeleton(h, { shape: "text", width: "50%" }))),
			)
		}
		const active = activeTeams(props.teams)
		const archived = archivedTeams(props.teams)
		return h.view.style(s.root).prop("testID", "teams").children(
			h.view.style(s.head).children(
				h.text.style(s.count).prop("accessibilityLiveRegion", "polite").children(pending === "create" ? t(h, "teams.creating") : count(h, `count.team.${active.length === 1 ? "one" : "other"}`, { n: active.length })),
				editable && model.draft === null && Button(h, { label: t(h, "teams.newTeam"), size: "sm", onPress: TeamsMessage.ClickedNew(), testID: "new-team" }),
			),
			props.readOnly !== undefined && h.text.style(s.note).children(props.readOnly),
			model.draft !== null &&
				h.view.style(s.card).children(
					nameForm({
						label: t(h, "teams.newTeamName"),
						value: model.draft,
						problem: draftProblem(props, model),
						save: t(h, "teams.create"),
						onChange: (name) => TeamsMessage.UpdatedDraft({ name }),
						onSubmit: TeamsMessage.SubmittedDraft(),
						onCancel: TeamsMessage.CanceledDraft(),
						testID: "new-team-name",
					}),
				),
			error("create"),
			active.length === 0
				? EmptyState(h, { title: t(h, "teams.noTeams"), ...(editable ? { hint: t(h, "teams.noTeamsHint") } : {}), variant: "compact" })
				: h.view.style(s.card).children(...active.map(teamRow)),
			archived.length > 0 &&
				Button(h, { label: t(h, "teams.archivedCount", { count: archived.length }), size: "sm", emphasis: "ghost", onPress: TeamsMessage.ToggledArchived(), testID: "archived-teams" }),
			model.archived && archived.length > 0 && h.view.style(s.card).children(...archived.map(teamRow)),
		)
	},
})
