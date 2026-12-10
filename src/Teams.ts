import { Component } from "effect/ui"
import { Html, HtmlCommand } from "effect/ui/html"
import * as stylex from "@stylexjs/stylex"
import { Schema } from "effect"
import * as Agent from "./agent/Agent.ts"
import { activeTeams, archivedTeams } from "./domain/Team.ts"
import { pendingOf, refusalOf } from "./domain/Outcome.ts"
import {
	changeProblem,
	draftProblem,
	memberProblem,
	membersOf,
	nameProblem,
	renameProblem,
	type Team,
	teamOf,
	TeamsLogic,
	TeamsMessage,
	type TeamsModel,
	type TeamsProps,
} from "./Teams.core.ts"
import { buttonStyle } from "./Button.ts"
import { Checkbox } from "./Checkbox.ts"
import { field } from "./FormControls.ts"
import { Avatar } from "./Glyph.ts"
import { countLabel, labels } from "./Locale.ts"
import { teamsLabels } from "./locale/en/teams.ts"
import { SkeletonList } from "./Skeleton.ts"
import { EmptyState } from "./EmptyState.ts"
import { liveRegion, sx } from "./Sx.ts"
import { color, corner, density, elevation, font, motion, space, stroke, tracking, weight } from "./tokens.stylex.ts"

export { Team, TeamsEvents, TeamsProps } from "./Teams.core.ts"

// Teams: a workspace's teams, each with its people. Owners and admins make one, rename it where it
// sits, choose who's in it and archive it; archived teams wait below, ready to restore. Everyone else
// sees the same list, read-only, with the reason.
//
//   Teams(h, { key: "teams", props: { teams, people, readOnly, outcome },
//     onEmit: { RequestedCreate, RequestedRename, RequestedArchive, RequestedMember } })

const { t } = labels(teamsLabels)

const DraftField = /* @__PURE__ */ Html.ref("Teams.draft", "input")
const NewButton = /* @__PURE__ */ Html.ref("Teams.new", "button")
const RenameField = /* @__PURE__ */ Html.ref("Teams.rename", "input")
const RenameButton = /* @__PURE__ */ Html.ref("Teams.renameButton", "button")
const silent = () => Component.noop

const TeamsAgent = Agent.contract({
	component: "Teams",
	message: TeamsMessage,
	id: (props: TeamsProps) => props.agentId ?? "teams",
	label: () => "Teams",
	snapshot: {
		schema: Schema.Struct({
			teams: Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.String, members: Schema.Array(Schema.String), archived: Schema.Boolean })),
			canChange: Schema.Boolean,
		}),
		from: (_model: TeamsModel, props) => ({
			teams: (props.teams ?? []).map((team) => ({ id: team.id, name: team.name, members: team.members, archived: team.archived === true })),
			canChange: props.readOnly === undefined,
		}),
	},
	choices: (_model, props) => props.people.slice(0, 200).map((p) => ({ value: p.id, label: p.name })),
	actions: {
		ClickedNew: { description: "Open the new team form", enabled: (_m, p) => p.readOnly === undefined },
		UpdatedDraft: { description: "Type the new team's name", enabled: (m) => m.draft !== null },
		SubmittedDraft: {
			description: "Make the team with the typed name. Target: { name }",
			consequential: true,
			target: (model) => ({ name: (model.draft ?? "").trim() }),
			enabled: (m, p) => m.draft !== null && p.readOnly === undefined,
			check: (m, p) => nameProblem(p, m.draft ?? ""),
		},
		ClickedArchive: {
			description: "Archive a team, by id: it leaves pickers, and its work stays. Target: { team, name }",
			consequential: true,
			targetOf: (_m, props, m: { readonly team: string }) => ({ team: m.team, name: teamOf(props, m.team)?.name ?? null }),
			enabled: (_m, p) => p.readOnly === undefined,
			check: (_m, props, m: { readonly team: string }) => changeProblem(props, m.team),
		},
		ClickedRestore: {
			description: "Restore an archived team, by id",
			enabled: (_m, p) => p.readOnly === undefined && archivedTeams(p.teams ?? []).length > 0,
			check: (_m, props, m: { readonly team: string }) => changeProblem(props, m.team),
		},
		ToggledMember: {
			description: "Add someone to a team (member: true) or take them off (member: false), by ids. Target: { team, person, member }",
			consequential: true,
			targetOf: (_m, _props, m: { readonly team: string; readonly person: string; readonly member: boolean }) => ({ team: m.team, person: m.person, member: m.member }),
			enabled: (_m, p) => p.readOnly === undefined,
			check: (_m, props, m: { readonly team: string; readonly person: string }) => memberProblem(props, m.team, m.person),
			settled: (_m, props, m: { readonly team: string; readonly person: string; readonly member: boolean }) =>
				teamOf(props, m.team)?.members.includes(m.person) === m.member || refusalOf(props.outcome) !== null,
		},
	},
})

const styles = stylex.create({
	root: { display: "flex", flexDirection: "column", gap: space.lg, minWidth: 0 },
	head: { display: "flex", alignItems: "center", justifyContent: "space-between", gap: space.md, flexWrap: "wrap" },
	count: { margin: 0, fontSize: font.sm, color: color.faint, fontVariantNumeric: "tabular-nums" },
	note: { margin: 0, fontSize: font.sm, color: color.muted },
	card: {
		display: "flex",
		flexDirection: "column",
		minWidth: 0,
		margin: 0,
		padding: 0,
		listStyle: "none",
		borderRadius: corner.card,
		borderWidth: stroke.hairline,
		borderStyle: "solid",
		borderColor: color.line,
		backgroundColor: color.panel,
		boxShadow: elevation.card,
		overflow: "clip",
	},
	team: {
		display: "flex",
		flexDirection: "column",
		borderTopWidth: { default: 1, ":first-child": 0 },
		borderTopStyle: "solid",
		borderTopColor: color.line,
	},
	row: {
		display: "flex",
		alignItems: "center",
		gap: space.md,
		flexWrap: "wrap",
		rowGap: space.sm,
		minHeight: `calc(${density.row} + 16px)`,
		paddingInline: space.lg,
		paddingBlock: space.sm,
	},
	busy: { opacity: 0.7 },
	who: { display: "flex", flexDirection: "column", flexGrow: 1, flexBasis: 0, minWidth: 96 },
	title: { minWidth: 0 },
	name: { fontSize: font.sm, fontWeight: weight.medium, color: color.fg, overflowWrap: "anywhere" },
	key: { marginInlineStart: space.sm, whiteSpace: "nowrap", fontSize: font.xs, color: color.faint, fontVariantNumeric: "tabular-nums", letterSpacing: tracking.label },
	faces: { display: "inline-flex", alignItems: "center" },
	face: { display: "inline-flex", marginInlineStart: { default: `calc(-1 * ${space.xs})`, ":first-child": 0 }, borderRadius: corner.pill, boxShadow: `0 0 0 2px ${color.panel}` },
	people: { fontSize: font.xs, color: color.muted, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
	controls: { display: "flex", alignItems: "center", gap: space.xs, marginInlineStart: "auto" },
	form: { display: "flex", alignItems: "flex-start", gap: space.sm, flexWrap: "wrap", flexGrow: 1, minWidth: 0 },
	input: { flexGrow: 1, flexBasis: 200, minWidth: 0 },
	error: { margin: 0, fontSize: font.sm, color: color.danger },
	rowError: { flexBasis: "100%" },
	panel: {
		display: "grid",
		gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 200px), 1fr))",
		gap: space.xs,
		paddingInline: space.lg,
		paddingBlock: space.md,
		maxBlockSize: 280,
		overflowY: "auto",
		overscrollBehavior: "contain",
	},
	open: { borderTopWidth: stroke.hairline, borderTopStyle: "solid", borderTopColor: color.line, backgroundColor: color.app },
	panelActions: { display: "flex", gap: space.sm, paddingInline: space.lg, paddingBlockEnd: space.md },
	chevron: { display: "inline-block", marginInlineStart: space.xxs, color: color.faint, transitionProperty: "transform", transitionDuration: motion.fast, transitionTimingFunction: motion.easeOut },
	chevronOpen: { transform: "rotate(90deg)" },
	archivedToggle: { alignSelf: "flex-start" },
	archived: { color: color.muted },
})

/** Up to three faces of a team's people, then a count. */
const Faces = <M>(h: Html.H<M>, people: ReadonlyArray<{ readonly id: string; readonly name: string; readonly image?: string | undefined; readonly kind: string }>) =>
	h.span.attrs({ "aria-hidden": "true", ...sx(styles.faces) }).children(
		...people.slice(0, 3).map((p) => h.span.key(p.id).attrs(sx(styles.face)).children(Avatar(h, { id: p.id, name: p.name, image: p.image, agent: p.kind !== "person" }, 20))),
	)

export const Teams = /* @__PURE__ */ Html.component(TeamsLogic).make({
	subscriptions: ($) => [TeamsAgent($)],
	update: {
		ClickedNew: ($) => ($.model.draft === null ? $.model : $.run(HtmlCommand.focus(DraftField, silent))),
		CanceledDraft: ($) => $.run(HtmlCommand.focus(NewButton, silent)),
		ClickedRename: ($, { team }) => ($.model.renaming?.team === team ? $.run(HtmlCommand.focus(RenameField, silent)) : $.model),
	},
	view: (h, model) => {
		const props = h.props
		const teams = props.teams
		const pending = pendingOf(props.outcome)
		const refusal = props.outcome?._tag === "Refused" ? props.outcome : null
		const editable = props.readOnly === undefined

		const nameForm = (options: { readonly ref: typeof DraftField; readonly label: string; readonly value: string; readonly problem: string | undefined; readonly save: string; readonly onInput: (name: string) => TeamsMessage; readonly onSubmit: TeamsMessage; readonly onCancel: TeamsMessage }) =>
			h.form
				.attrs(sx(styles.form))
				.on("submit", options.onSubmit)
				.on("keydown", ({ key }) => (key === "Escape" ? options.onCancel : undefined))
				.children(
					h.input
						.ref(options.ref)
						.attrs({
							type: "text",
							autocomplete: "off",
							"aria-label": options.label,
							"aria-invalid": options.problem === undefined ? undefined : "true",
							maxlength: "80",
							...sx(field.input, styles.input),
						})
						.value(options.value)
						.on("input", ({ value }) => options.onInput(value)),
					h.button.attrs({ type: "submit", ...sx(...buttonStyle({ size: "sm", emphasis: "solid" })) }).children(options.save),
					h.button.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) }).on("click", options.onCancel).children(t(h, "teams.cancel")),
					options.problem !== undefined && h.p.attrs({ role: "alert", ...sx(styles.error, styles.rowError) }).children(options.problem),
				)

		const teamRow = (team: Team) => {
			const busy = pending === team.id
			const archived = team.archived === true
			const people = membersOf(props, team)
			const open = model.open === team.id && !archived
			const renaming = model.renaming?.team === team.id
			const panelId = `${h.id("team")}-${team.id}`
			return h.li
				.key(team.id)
				.attrs({ "aria-busy": busy ? "true" : undefined, ...sx(styles.team, busy && styles.busy) })
				.children(
					h.div.attrs(sx(styles.row)).children(
						renaming
							? nameForm({
									ref: RenameField,
									label: t(h, "teams.renameName", { name: team.name }),
									value: model.renaming!.name,
									problem: renameProblem(props, model),
									save: t(h, "teams.save"),
									onInput: (name) => TeamsMessage.UpdatedRename({ name }),
									onSubmit: TeamsMessage.SubmittedRename(),
									onCancel: TeamsMessage.CanceledRename(),
								})
							: [
									h.div.attrs(sx(styles.who)).children(
										h.span.attrs(sx(styles.title)).children(
											h.span.attrs(sx(styles.name, archived && styles.archived)).children(team.name),
											team.key !== undefined && h.span.attrs(sx(styles.key)).children(team.key),
										),
										h.span.attrs(sx(styles.people)).children(countLabel(h, people.length, "member")),
									),
									people.length > 0 && Faces(h, people),
									h.div.attrs(sx(styles.controls)).children(
										archived
											? editable &&
												h.button
													.attrs({
														type: "button",
														"aria-label": t(h, "teams.restoreName", { name: team.name }),
														"aria-disabled": busy ? "true" : undefined,
														...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })),
													})
													.on("click", TeamsMessage.ClickedRestore({ team: team.id }))
													.children(t(h, "teams.restore"))
											: h.button
													.attrs({
														type: "button",
														"aria-expanded": open ? "true" : "false",
														"aria-controls": panelId,
														"aria-label": t(h, editable ? "teams.manageName" : "teams.showMembers", { name: team.name }),
														...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })),
													})
													.on("click", TeamsMessage.ToggledMembers({ team: team.id }))
													.children(t(h, editable ? "teams.manage" : "teams.members"), h.span.attrs({ "aria-hidden": "true", ...sx(styles.chevron, open && styles.chevronOpen) }).children("›")),
									),
								],
						refusal?.request === team.id && h.p.attrs({ role: "alert", ...sx(styles.error, styles.rowError) }).children(refusal.reason),
					),
					open &&
						h.div.attrs({ id: panelId, ...sx(styles.open) }).children(
						h.div.attrs({ role: "group", "aria-label": t(h, "teams.peopleIn", { name: team.name }), ...sx(styles.panel) }).children(
							...props.people.map((p) =>
								Checkbox(h, {
									key: p.id,
									checked: team.members.includes(p.id),
									label: p.name,
									readOnly: !editable || busy,
									onToggle: (member) => TeamsMessage.ToggledMember({ team: team.id, person: p.id, member }),
								}),
							),
						),
						editable &&
							h.div.attrs(sx(styles.panelActions)).children(
								h.button
									.ref(RenameButton.at(team.id))
									.attrs({ type: "button", "aria-label": t(h, "teams.renameName", { name: team.name }), ...sx(...buttonStyle({ size: "sm" })) })
									.on("click", TeamsMessage.ClickedRename({ team: team.id }))
									.children(t(h, "teams.rename")),
								h.button
									.attrs({ type: "button", "aria-label": t(h, "teams.archiveName", { name: team.name }), "aria-disabled": busy ? "true" : undefined, ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" })) })
									.on("click", TeamsMessage.ClickedArchive({ team: team.id }))
									.children(t(h, "teams.archive")),
							),
						),
				)
		}

		if (teams === null) return SkeletonList(h, { label: t(h, "teams.loading"), shape: "rows" })
		const active = activeTeams(teams)
		const archived = archivedTeams(teams)
		const creating = model.draft !== null
		return h.section.attrs({ "aria-label": t(h, "teams.teams"), ...sx(styles.root) }).children(
			h.div.attrs(sx(styles.head)).children(
				h.p.attrs({ role: "status", ...sx(liveRegion.quiet, styles.count) }).children(pending === "create" ? t(h, "teams.creating") : countLabel(h, active.length, "team")),
				editable && !creating &&
					h.button
						.ref(NewButton)
						.attrs({ type: "button", ...sx(...buttonStyle({ size: "sm" })) })
						.on("click", TeamsMessage.ClickedNew())
						.children(t(h, "teams.newTeam")),
			),
			props.readOnly !== undefined && h.p.attrs(sx(styles.note)).children(props.readOnly),
			creating &&
				nameForm({
					ref: DraftField,
					label: t(h, "teams.newTeamName"),
					value: model.draft!,
					problem: draftProblem(props, model),
					save: t(h, "teams.create"),
					onInput: (name) => TeamsMessage.UpdatedDraft({ name }),
					onSubmit: TeamsMessage.SubmittedDraft(),
					onCancel: TeamsMessage.CanceledDraft(),
				}),
			refusal?.request === "create" && h.p.attrs({ role: "alert", ...sx(styles.error) }).children(refusal.reason),
			active.length === 0
				? EmptyState(h, { headingLevel: 3, title: t(h, "teams.noTeams"), ...(editable ? { hint: t(h, "teams.noTeamsHint") } : {}) })
				: h.ul.attrs(sx(styles.card)).children(...active.map(teamRow)),
			archived.length > 0 &&
				h.button
					.attrs({ type: "button", "aria-expanded": model.archived ? "true" : "false", ...sx(...buttonStyle({ size: "sm", emphasis: "ghost" }), styles.archivedToggle) })
					.on("click", TeamsMessage.ToggledArchived())
					.children(t(h, "teams.archivedCount", { count: archived.length })),
			model.archived && archived.length > 0 && h.ul.attrs({ "aria-label": t(h, "teams.archived"), ...sx(styles.card) }).children(...archived.map(teamRow)),
		)
	},
})
