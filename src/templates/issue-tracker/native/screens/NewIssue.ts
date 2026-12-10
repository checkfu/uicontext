import * as Native from "@effect/ui-native/Native"
import { Command, Router, UiSchema } from "effect/ui"
import { Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Value } from "../../../../domain/Record.ts"
import { Button } from "../../../../native/Button.ts"
import { Chip, ChipList } from "../../../../native/Chip.ts"
import { SegmentedControl } from "../../../../native/SegmentedControl.ts"
import { Sheet } from "../../../../native/Sheet.ts"
import { Switch } from "../../../../native/Switch.ts"
import { TextField } from "../../../../native/TextField.ts"
import { themeOf, themeSource } from "../../../../native/Theme.ts"
import { showToast, ToastProvider } from "../../../../native/Toast.ts"
import { me, members } from "../../domain/Issue.ts"
import { emptyWorkspace, teams, activeTeams } from "../../domain/Workspace.ts"
import { templatesFor } from "../../domain/Team.ts"
import { applyTemplate } from "../../issueTemplates.ts"
import { Block, fromMarkdown, toMarkdown } from "../../../../Blocks.ts"
import { RichEditor } from "../RichEditor.ts"
import { issueKeysOf } from "../../rich-text.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ListIssues } from "../../queries/ListIssues.ts"
import { IssueTrackerRoute } from "../../routes.ts"
import { similarIssues } from "../../domain/Similar.ts"
import { settledText } from "../../../../domain/Similarity.ts"
import { SimilarList } from "../../../../native/SimilarList.ts"
import { CreateIssue, DiscardIssueDrafts, SaveIssueDraft } from "../../writes.ts"
import { Draft, isBlankDraft } from "../../../../domain/Drafts.ts"
import { formatCount } from "../../../../domain/Format.ts"
import { CreateWithAi } from "../CreateWithAi.ts"

// A new issue, in a sheet over any screen: the template it starts from, a title, its team, a few words
// of description, and whether it's yours. Create files it and says so in a toast with a way to open it.
// Closing it with something typed keeps a draft, which the Drafts screen and the toast reopen.

const NewIssueMessage = UiSchema.TaggedEnum({
	ChangedTitle: { value: Schema.String },
	ChangedDescription: { blocks: Schema.Array(Block) },
	PickedTemplate: { id: Schema.NullOr(Schema.String) },
	PickedTeam: { team: Schema.String },
	ToggledMine: { on: Schema.Boolean },
	PressedCreate: {},
	/** a likely duplicate: the sheet closes and it opens */
	PressedSimilar: { id: Schema.String },
	RequestedClose: {},
	SavedDraft: { id: Schema.String },
	PressedDiscardDraft: {},
	DiscardedDraft: {},
	SucceededCreate: { id: Schema.String },
	FailedCreate: { reason: Schema.String },
	PickedMode: { mode: Schema.String },
	CreatedWithAi: { keys: Schema.Array(Schema.String) },
})

export const NewIssueEvents = UiSchema.TaggedEnum({
	/** filed; the toast offers to open it */
	Created: { id: Schema.String },
	Closed: {},
})

const NewIssueProps = Schema.Struct({
	/** where it starts: the team on screen, for one */
	values: Schema.Record(Schema.String, Value),
	/** a draft to pick up where it was left */
	draft: Schema.optional(Schema.NullOr(Draft)),
})

const NewIssueModel = Schema.Struct({
	title: Schema.String,
	/** the description in Markdown, and its blocks as typed; null shows the Markdown afresh */
	description: Schema.String,
	body: Schema.NullOr(Schema.Array(Block)),
	/** a new start for the description's editor, when a template fills it */
	fresh: Schema.Number,
	team: Schema.String,
	/** the template it started from, and the priority and labels that brought */
	template: Schema.NullOr(Schema.String),
	values: Schema.Record(Schema.String, Value),
	mine: Schema.Boolean,
	error: Schema.NullOr(Schema.String),
	busy: Schema.Boolean,
	/** writing it by hand, or handing the AI what you have */
	mode: Schema.Literals(["write", "ai"]),
	/** the draft it was reopened from, which a save replaces and a create clears */
	draft: Schema.NullOr(Schema.String),
	/** closed, and keeping what was typed as a draft */
	closing: Schema.Boolean,
})

/** A template's Markdown as blocks, with the same ids each time it's drawn. */
const startingBlocks = (markdown: string) => {
	let n = 0
	return fromMarkdown(markdown, () => `new-issue-b${n++}`)
}

export const NewIssue = Native.component({
	name: "NewIssue",
	props: NewIssueProps,
	model: NewIssueModel,
	message: NewIssueMessage,
	events: NewIssueEvents,
	reads: { theme: themeSource },
	queries: { workspace: { query: GetWorkspace, args: () => ({}) }, issues: { query: ListIssues, args: () => ({}) } },
}).make({
	init: ($) => {
		const draft = $.props.draft ?? null
		const values = draft === null ? $.props.values : { ...$.props.values, ...draft.values }
		return {
			title: draft?.title ?? "",
			description: draft?.body ?? "",
			body: null,
			fresh: 0,
			team: typeof values["team"] === "string" ? values["team"] : (teams[0]?.id ?? "web"),
			template: draft?.template ?? null,
			values,
			mine: draft !== null && values["assignee"] === me.id,
			error: null,
			busy: false,
			mode: "write" as const,
			draft: draft?.id ?? null,
			closing: false,
		}
	},
	update: {
		ChangedTitle: ($, { value }) => $.evolve({ title: value, error: null }),
		ChangedDescription: ($, { blocks }) => $.evolve({ body: blocks, description: toMarkdown(blocks) }),
		PickedTeam: ($, { team }) => $.evolve({ team }),
		PickedTemplate: ($, { id }) => {
			const templates = AsyncResult.getOrElse($.queries.workspace, () => emptyWorkspace).templates
			const next = templates.find((t) => t.id === id)
			const applied = applyTemplate($.model, templates.find((t) => t.id === $.model.template), next)
			return $.evolve({ ...applied, template: next?.id ?? null, ...(applied.description === $.model.description ? {} : { body: null, fresh: $.model.fresh + 1 }) })
		},
		ToggledMine: ($, { on }) => $.evolve({ mine: on }),
		PressedCreate: ($) => {
			const title = $.model.title.trim()
			if ($.model.busy) return $.model
			if (title === "") return $.evolve({ error: "Give it a title." })
			const values: Record<string, Value> = {
				priority: null, labels: [], estimate: null, cycle: null, project: null,
				...$.model.values,
				team: $.model.team,
				assignee: $.model.mine ? me.id : ($.model.values["assignee"] ?? null),
			}
			const description = $.model.description.trim()
			return $.evolve({ busy: true, error: null }).run(
				CreateIssue.make({ issue: { title, values, ...(description === "" ? {} : { description }) } }).pipe(Command.match({
					onSuccess: (issue) => NewIssueMessage.SucceededCreate({ id: issue.id }),
					onFailure: (e) => NewIssueMessage.FailedCreate({ reason: e.reason }),
				})),
			)
		},
		// something typed is kept as a draft; the sheet slides away while it saves
		RequestedClose: ($) => {
			if ($.model.closing) return $.model
			if (isBlankDraft({ title: $.model.title, body: $.model.description }) || $.model.busy || $.model.mode === "ai") return $.emit(NewIssueEvents.Closed())
			const values: Record<string, Value> = { ...$.model.values, team: $.model.team, ...($.model.mine ? { assignee: me.id } : {}) }
			return $.evolve({ closing: true }).run(SaveIssueDraft.make({ save: { id: $.model.draft, title: $.model.title, body: $.model.description, values, template: $.model.template } })
				.pipe(Command.map((draft) => NewIssueMessage.SavedDraft({ id: draft.id }))))
		},
		SavedDraft: ($, { id }) => $.send(ToastProvider, showToast({ id: `draft-saved:${id}`, title: "Kept in Drafts", variant: "success" })).emit(NewIssueEvents.Closed()),
		PressedDiscardDraft: ($) => ($.model.draft === null ? $.emit(NewIssueEvents.Closed())
			: $.evolve({ closing: true }).run(DiscardIssueDrafts.make({ ids: [$.model.draft] }).pipe(Command.map(() => NewIssueMessage.DiscardedDraft())))),
		DiscardedDraft: ($) => $.send(ToastProvider, showToast({ id: "draft-discarded", title: "Draft discarded" })).emit(NewIssueEvents.Closed()),
		SucceededCreate: ($, { id }) =>
			// a draft that became an issue is done with
			($.model.draft === null ? $.evolve({ busy: false }) : $.evolve({ busy: false, draft: null }).run(DiscardIssueDrafts.make({ ids: [$.model.draft] }).pipe(Command.asNoop))).send(ToastProvider, showToast({ id: `created:${id}`, title: `Created ${id}`, variant: "success" })).emit(NewIssueEvents.Created({ id })),
		FailedCreate: ($, { reason }) => $.evolve({ busy: false, error: reason }),
		PickedMode: ($, { mode }) => $.evolve({ mode: mode === "ai" ? "ai" : "write" }),
		CreatedWithAi: ($, { keys }) => $.send(ToastProvider, showToast({ id: `created:${keys.join(",")}`, title: keys.length === 1 ? `Created ${keys[0]} in triage` : `Created ${formatCount(keys.length, "issue")} in triage`, variant: "success" })),
		PressedSimilar: ($, { id }) => $.evolve({}).emit(NewIssueEvents.Closed()).run(Router.push(IssueTrackerRoute, IssueTrackerRoute.Issue({ params: { id } })).pipe(Command.asNoop)),
	},
	view: (h, model) => {
		const workspace = AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace)
		const templates = templatesFor(workspace.templates, model.team)
		const teamControl = SegmentedControl(h, {
			key: "team",
			label: "Team",
			value: model.team,
			fullWidth: true,
			options: activeTeams(workspace).map((t) => ({ value: t.id, label: t.name })),
			onChange: (team) => NewIssueMessage.PickedTeam({ team }),
		})
		return h.view.children(Sheet(h, {
			open: !model.closing,
			title: model.draft === null ? "New issue" : "Draft issue",
			onOpenChange: (open) => (open ? undefined : NewIssueMessage.RequestedClose()),
			children: [
				SegmentedControl(h, {
					key: "mode",
					label: "How",
					value: model.mode,
					fullWidth: true,
					options: [{ value: "write", label: "Write it" }, { value: "ai", label: "Create with AI" }],
					onChange: (mode) => NewIssueMessage.PickedMode({ mode }),
				}),
				...(model.mode === "ai"
					? [
						teamControl,
						CreateWithAi(h, { key: "ai", props: { team: model.team }, onEmit: { Created: ({ keys }) => NewIssueMessage.CreatedWithAi({ keys }), Opened: ({ key }) => NewIssueMessage.PressedSimilar({ id: key }) } }),
					]
					: [
						templates.length > 0 && ChipList(h, { label: "Start from" }, [
							Chip(h, { label: "Blank", selected: model.template === null, onPress: NewIssueMessage.PickedTemplate({ id: null }) }).key(":blank"),
							...templates.map((t) => Chip(h, { label: t.name, selected: model.template === t.id, onPress: NewIssueMessage.PickedTemplate({ id: t.id }) }).key(t.id)),
						]),
						TextField(h, { key: "title", label: "Title", value: model.title, placeholder: "What needs doing?", onChange: (value) => NewIssueMessage.ChangedTitle({ value }), returnKey: "next", autoFocus: true, testID: "new-issue-title", ...(model.error === null ? {} : { error: model.error }) }),
						teamControl,
						// likely duplicates, from the words typed so far
						SimilarList(h, {
							items: similarIssues(AsyncResult.getOrElse(h.queries.issues, () => []), workspace.states, settledText(model.title), model.description),
							onOpen: (id) => NewIssueMessage.PressedSimilar({ id }),
							testID: "new-issue-similar",
						}),
						h.text.style({ ...themeOf(h).type.meta, color: themeOf(h).color.muted }).prop("importantForAccessibility", "no").children("Description"),
						RichEditor(h, {
							key: `description:${model.fresh}`,
							id: "new-issue-description",
							label: "Description",
							blocks: model.body ?? startingBlocks(model.description),
							density: "compact",
							people: members,
							issues: AsyncResult.getOrElse(h.queries.issues, () => []),
							teamKeys: issueKeysOf(AsyncResult.getOrElse(h.queries.issues, () => [])),
							emptyPlaceholder: "Add a description…",
							onChange: (blocks) => NewIssueMessage.ChangedDescription({ blocks }),
						}),
						Switch(h, { checked: model.mine, label: "Assign to me", onToggle: (on) => NewIssueMessage.ToggledMine({ on }) }),
					]),
			],
			...(model.mode === "ai" ? {} : { footer: [
				model.draft !== null && Button(h, { label: "Discard draft", emphasis: "ghost", onPress: NewIssueMessage.PressedDiscardDraft(), testID: "new-issue-discard-draft" }),
				Button(h, { label: "Create issue", tone: "accent", busy: model.busy, busyLabel: "Creating…", onPress: NewIssueMessage.PressedCreate(), testID: "new-issue-create" }),
			] }),
		}))
	},
})
