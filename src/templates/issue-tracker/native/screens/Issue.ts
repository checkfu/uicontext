import * as Native from "@effect/ui-native/Native"
import { Command, UiSchema } from "effect/ui"
import { Option, Schema } from "effect"
import { AsyncResult } from "effect/reactivity"
import { toMarkdown } from "../../../../Blocks.ts"
import { accepted, Outcome, pending, refused } from "../../../../domain/Outcome.ts"
import { Edit } from "../../../../domain/RecordQuery.ts"
import { Detail } from "../../../../native/Detail.ts"
import { EmptyState } from "../../../../native/EmptyState.ts"
import { Skeleton } from "../../../../native/Skeleton.ts"
import { themed, themeOf, themeSource } from "../../../../native/Theme.ts"
import { since } from "../../../shared/clock.ts"
import { type IssueDetail, issueFieldsFor, issuePanel } from "../../domain/Issue.ts"
import { teamOf, type Workspace } from "../../domain/Workspace.ts"
import { GetIssue } from "../../queries/GetIssue.ts"
import { GetWorkspace } from "../../queries/GetWorkspace.ts"
import { ListIssues } from "../../queries/ListIssues.ts"
import { EditIssue } from "../../writes.ts"

// One issue on a phone, pushed over its list: the title and the fields as rows, then the description
// and what happened. A tap on a field edits it in a sheet; the new value shows at once, and a
// refusal (Done needs an estimate) puts the old one back and says why.

const IssueMessage = UiSchema.TaggedEnum({
	RequestedEdit: Edit.fields,
	SucceededEdit: { request: Schema.String },
	FailedEdit: { request: Schema.String, reason: Schema.String },
})

const IssueProps = Schema.Struct({ id: Schema.String, now: Schema.String })

const emptyWorkspace: Workspace = { cycles: [], projects: [] }

const styles = themed((t) => ({
	screen: { flex: 1, backgroundColor: t.color.app },
	content: { padding: t.space.xl, paddingBottom: t.space.xxl },
	section: { gap: t.space.sm },
	heading: { ...t.type.meta, color: t.color.muted, fontWeight: t.weight.semibold },
	body: { ...t.type.body, fontSize: t.font.lg, color: t.color.fg },
	empty: { ...t.type.body, color: t.color.faint },
	entry: { ...t.type.body, color: t.color.muted },
	who: { color: t.color.fg, fontWeight: t.weight.medium },
	loading: { padding: t.space.xl, gap: t.space.lg },
} as const))

export const IssueScreen = Native.component({
	name: "IssueScreen",
	props: IssueProps,
	model: Schema.Struct({ outcomes: Schema.Array(Outcome) }),
	message: IssueMessage,
	reads: { theme: themeSource },
	queries: {
		detail: { query: GetIssue, args: ({ props }) => ({ id: props.id }) },
		issues: { query: ListIssues, args: () => ({}) },
		workspace: { query: GetWorkspace, args: () => ({}) },
	},
}).make({
	init: () => ({ outcomes: [] }),
	update: {
		RequestedEdit: ($, { request, item, key, value }) =>
			$.evolve({ outcomes: (o) => [...o.slice(-40), pending(request)] }).run(
				EditIssue.make({ id: item, key, value }).pipe(Command.match({
					onSuccess: () => IssueMessage.SucceededEdit({ request }),
					onFailure: (e) => IssueMessage.FailedEdit({ request, reason: e._tag === "IssueRefused" ? e.reason : "This issue no longer exists." }),
				})),
			),
		SucceededEdit: ($, { request }) => $.evolve({ outcomes: (o) => [...o.filter((x) => x.request !== request), accepted(request)] }),
		FailedEdit: ($, { request, reason }) => $.evolve({ outcomes: (o) => [...o.filter((x) => x.request !== request), refused(request, reason)] }),
	},
	view: (h, model) => {
		const s = styles(themeOf(h))
		const result = h.queries.detail
		if (AsyncResult.isInitial(result)) {
			return h.view.style(s.screen).children(h.view.style(s.loading).children(Skeleton(h, { lines: 2 }), Skeleton(h, { shape: "rect", height: 160 })))
		}
		if (!AsyncResult.isSuccess(result)) {
			const missing = Option.exists(AsyncResult.error(result), (e) => e._tag === "IssueNotFound")
			return h.view.style(s.screen).children(
				EmptyState(h, missing ? { title: "This issue is gone", hint: "It may have been deleted or moved." } : { title: "Couldn't load this issue", hint: "Check your connection and go back." }),
			)
		}
		const { issue, description, activity }: IssueDetail = result.value
		const issues = AsyncResult.getOrElse(h.queries.issues, () => [])
		const fields = issueFieldsFor(AsyncResult.getOrElse(h.queries.workspace, () => emptyWorkspace), issues)
		const text = toMarkdown(description).trim()
		const team = teamOf(String(issue.values["team"] ?? ""))
		return h.scroll.style(s.screen).contentContainerStyle(s.content).keyboardShouldPersistTaps("handled").children(
			Detail(h, {
				key: issue.id,
				props: {
					record: issue,
					fields,
					panel: issuePanel(issue),
					outcomes: model.outcomes,
					titleEditable: true,
					trail: team === undefined ? [issue.id] : [team.name, issue.id],
				},
				// the page shows no header actions and no previous and next, so only edits come up
				onEmit: { RequestedEdit: (e) => IssueMessage.RequestedEdit(e), RequestedAction: () => undefined, RequestedOpen: () => undefined },
				slots: {
					body: h.view.style(s.section).children(
						h.text.style(s.heading).prop("role", "heading").children("Description"),
						text === "" ? h.text.style(s.empty).children("No description.") : h.text.style(s.body).prop("selectable", true).children(text),
					),
					activity: h.view.style(s.section).children(
						activity.length > 0 && h.text.style(s.heading).prop("role", "heading").children("Activity"),
						...activity.slice(-6).map((entry) =>
							h.text.key(entry.id).style(s.entry).children(
								h.text.style(s.who).children(entry.actor.name),
								` ${entry.action}${entry.to?.label === undefined ? "" : ` to ${entry.to.label}`} · ${since(entry.at, h.props.now)}`,
							)),
					),
				},
			}),
		)
	},
})
