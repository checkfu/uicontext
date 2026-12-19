// What a template’s page says to a product with a backend of its own, beyond the one line its
// manifest gives: what the pages depend on, and the smallest Layer of its own. The page renders it
// and its Markdown twin prints it, so the two can’t drift apart.

/** What a template’s pages depend on, and the smallest Layer of a product’s own. */
export interface OwnBackend {
	/** where its pages meet a backend */
	readonly intro: string
	/** what the pages depend on: its name, where it lives, and what it asks of a backend */
	readonly depends: ReadonlyArray<{ readonly name: string; readonly file: string; readonly says: string }>
	/** the smallest Layer of a product’s own: what to do, the code, and what else it allows */
	readonly example: { readonly says: string; readonly code: string; readonly after: string }
}

export const ownBackend: Readonly<Record<string, OwnBackend>> = {
	"issue-tracker": {
		intro: "The pages run on any backend that answers as `Issues`. A page or a component imports `services/Issues.ts` for the service and the Layer it installs, `queries/` for its reads, and nothing else under `services/`: not the sample data, not the sample’s state.",
		depends: [
			{
				name: "The data model",
				file: "domain/",
				says: "The shapes a read answers with and a write takes: an issue with its description, comments and activity (`IssueDetail`), a `NewIssue`, an `IssueEdit`, a `NewComment`, the `Workspace` of projects, cycles and teams, the Inbox’s notifications, the settings. They live in `domain/` and the kit’s `domain/`. Your backend answers in these shapes, and a page draws them as they are.",
			},
			{
				name: "One service",
				file: "services/Issues.ts",
				says: "`Issues` is the interface every read and write goes through, one member each: `list`, `get`, `create`, `update`, `comment`, `workspace`, `views` and the rest, together `IssuesService`. `Issues.sample` is the reference backend: in memory, filled by `services/seed.ts`. `IssuesLive` is the Layer every page, the root and the phone screens install, and the file’s last line points it at the sample.",
			},
			{
				name: "The queries",
				file: "queries/",
				says: "`ListIssues`, `GetIssue`, `GetWorkspace`, `ListViews` and the rest are each one line over the service, so they stay as they are. A read that fails with `Unreachable` shows why and offers Try again. A write refused with `IssueRefused` shows the reason your backend gave, and what was typed stays.",
			},
		],
		example: {
			says: "`IssuesLive`, the last line of `services/Issues.ts`, is the one place to point at your Layer. Every page, the root and the phone screens install it, so all of them run on your backend:",
			code: `import { HttpClient, HttpClientResponse } from "effect/http"

/** Your backend over HTTP: a member for each of \`IssuesService\`. */
const makeHttpIssues = Effect.gen(function* () {
	const http = yield* HttpClient.HttpClient
	return Issues.of({
		list: http.get("/api/issues").pipe(
			Effect.flatMap(HttpClientResponse.schemaBodyJson(Schema.Array(Item))),
			// a read the server didn't answer fails Unreachable, which the page shows with Try again
			Effect.mapError(() => new Unreachable()),
		),
		// get, create, update, comment …
	})
})

/** The implementation the app runs: your backend. */
export const IssuesLive = Layer.effect(Issues, makeHttpIssues)`,
			after: "For one page inside an app of your own, render its `NoDeps` export (`IssuesPageNoDeps`, `NewIssueDialogNoDeps`) and provide `Issues` above it, with the Layers the page’s last line lists.",
		},
	},
}
