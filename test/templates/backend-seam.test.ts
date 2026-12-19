import { it, layer } from "@effect/vitest"
import { Component, Router, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { HtmlLocator, HtmlPlay } from "effect/ui/html/testing"
import { Locator, TestHost } from "effect/ui/testing"
import { Effect, Layer, Schema } from "effect"
import { FollowLink } from "../../src/app/FollowLink.ts"
import { Value } from "../../src/domain/Record.ts"
import { only } from "../../src/Emit.ts"
import { IssueTrackerRoute } from "../../src/templates/issue-tracker/routes.ts"
import { DeleteView, IssuesPageNoDeps, ReorderIssue, SaveView, ShareView, UpdateIssue } from "../../src/templates/issue-tracker/pages/IssuesPage.ts"
import { CreateDraftIssue, NewIssueDialogNoDeps } from "../../src/templates/issue-tracker/components/NewIssueDialog.ts"
import { GetWorkspace } from "../../src/templates/issue-tracker/queries/GetWorkspace.ts"
import { ListFavorites } from "../../src/templates/issue-tracker/queries/Favorites.ts"
import { ListIssues } from "../../src/templates/issue-tracker/queries/ListIssues.ts"
import { ListViews } from "../../src/templates/issue-tracker/queries/ListViews.ts"
import { AddLabelTo, ArchiveIssues, ChangeFavorites, ChangeView, ConvertToProject, CopyIssue, DeleteIssues, DiscardIssueDrafts, FavoriteIssues, SaveIssueDraft } from "../../src/templates/issue-tracker/writes.ts"
import { IssueRefused } from "../../src/templates/issue-tracker/domain/Issue.ts"
import { Issues, type IssuesService } from "../../src/templates/issue-tracker/services/Issues.ts"
import { sampleNow } from "../../src/templates/shared/clock.ts"
import { SampleLatency, Unreachable } from "../../src/templates/shared/sample.ts"

// A product with a backend of its own takes the pages as they are. A page reads through its queries
// and writes through its Commands, and both go through the `Issues` service, whose Layer comes from
// the one provided above the page. Here that is a second backend, as a product's own would be: the
// reference service with two members of its own, a write it refuses and a read that fails.

const REFUSED = "New issues are paused while the workspace moves. Try again in a few minutes."

/** A second backend over the reference one: it refuses every new issue with a reason of its own, and its issues fail the first time they're asked. */
const secondBackend = Layer.effect(Issues, Effect.gen(function* () {
	const reference = yield* Issues
	let asked = 0
	// typed as the interface, so a member a backend leaves out or misspells is an error here
	const mine: IssuesService = {
		...reference,
		create: (issue) => Effect.fail(new IssueRefused({ reason: `“${issue.title.trim()}” wasn’t saved. ${REFUSED}` })),
		list: Effect.suspend(() => (++asked === 1 ? Effect.fail(new Unreachable()) : reference.list)),
	}
	return Issues.of(mine)
})).pipe(Layer.provide(Issues.sample))

const Asked = UiSchema.TaggedEnum({ RequestedCreate: { values: Schema.Record(Schema.String, Value) }, RequestedClose: {} })

/** The Issues page with the new-issue dialog its New issue button asks the root for, as App.ts opens it: enough of the root for both. */
const Tracker = Html.component({
	name: "Tracker",
	props: Schema.Struct({}),
	model: Schema.Struct({ creating: Schema.Boolean, values: Schema.Record(Schema.String, Value) }),
	message: Asked,
}).make({
	init: () => ({ creating: false, values: {} }),
	update: {
		RequestedCreate: ($, { values }) => $.evolve({ creating: true, values }),
		RequestedClose: ($) => $.evolve({ creating: false }),
	},
	view: (h, model) => h.div.children(
		IssuesPageNoDeps(h, { key: "issues", props: { scope: { _tag: "All" }, view: null, now: sampleNow, fresh: null }, onEmit: only({ RequestedCreate: ({ values }) => Asked.RequestedCreate({ values }) }) }),
		model.creating && NewIssueDialogNoDeps(h, { key: "new", props: { initialValues: model.values, draft: null }, onEmit: only({ RequestedClose: () => Asked.RequestedClose() }) }),
	),
	// the Layers each one's last line installs, over the second backend in place of `IssuesLive`
}).pipe(Component.provide(Layer.mergeAll(
	ListIssues.layer, ListViews.layer, GetWorkspace.layer, ListFavorites.layer, ChangeFavorites.layer, UpdateIssue.layer, ReorderIssue.layer, SaveView.layer, DeleteView.layer, ShareView.layer, ChangeView.layer, FavoriteIssues.layer, ArchiveIssues.layer, DeleteIssues.layer, AddLabelTo.layer, CopyIssue.layer, ConvertToProject.layer,
	CreateDraftIssue.layer, SaveIssueDraft.layer, DiscardIssueDrafts.layer,
).pipe(Layer.provide(secondBackend))))

// what an entry provides (a Router and the link Commands beside it), and the reference service
// answering without the sample's latency, so every read settles within a step
layer(Layer.mergeAll(FollowLink.layer, Layer.succeed(SampleLatency, 0))
	.pipe(Layer.provideMerge(Router.memory({ routes: IssueTrackerRoute, url: IssueTrackerRoute.print(IssueTrackerRoute.Issues()) })))
	.pipe(Layer.provideMerge(TestHost.layer())), { buildPerTest: true })("issue tracker pages on a second backend", (it) => {
	it.effect("say so when a read fails, and show the issues once the backend answers", () =>
		Effect.gen(function* () {
			const play = yield* HtmlPlay.make(Tracker, {})
			yield* play.expect(HtmlLocator.role("alert")).toHaveText(/^Couldn’t load the issues\./)
			const again = HtmlLocator.role("button", { name: "Try again" })
			yield* play.expect(again).toExist()
			yield* play.click(again)
			yield* play.expect(HtmlLocator.role("alert")).toBeAbsent()
			yield* play.expect(Locator.text("Inline errors for expired cards")).toExist()
		}))

	it.effect("show why a new issue was refused, in the backend's words, and keep what was typed", () =>
		Effect.gen(function* () {
			const play = yield* HtmlPlay.make(Tracker, {})
			const title = HtmlLocator.role("textbox", { name: "Title" })
			yield* play.click(HtmlLocator.role("button", { name: "New issue" }))
			yield* play.type(title, "Ship the template")
			yield* play.submit(title)
			// the reason is the sentence the backend gave, naming the words it was asked to save
			yield* play.expect(Locator.attr("id", "new-issue-title-error")).toHaveText(`“Ship the template” wasn’t saved. ${REFUSED}`)
			yield* play.expect(title).toHaveAttribute("aria-invalid", "true")
			// the dialog stays open with what was typed, ready for another try
			yield* play.expect(title).toHaveValue("Ship the template")
		}))
})
