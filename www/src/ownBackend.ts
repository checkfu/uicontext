import apiSource from "../../examples/backend/api.ts?raw"
import clientSource from "../../examples/backend/client.ts?raw"
import liveSource from "../../examples/backend/live.ts?raw"
import mainSource from "../../examples/backend/main.ts?raw"
import queriesSource from "../../examples/backend/queries.ts?raw"
import serverSource from "../../examples/backend/server.ts?raw"
import { backendSource } from "./exampleText.ts"

// What a template’s page says to a product with a backend of its own, beyond the one line its
// manifest gives: what the pages depend on, and how to connect them. The page renders it and its
// Markdown twin prints it, so the two can’t drift apart. The code is examples/backend, which is
// type-checked and which test/backend-example.test.ts runs.

/** One file of the worked example: what it's for, and its code as an app would hold it. */
export interface BackendStep {
	readonly title: string
	readonly says: string
	/** where the file goes in an app */
	readonly file: string
	/** the repository's file, when `code` is all of it */
	readonly source?: string
	readonly code: string
}

/** What a template’s pages depend on, and how to connect them to a backend. */
export interface OwnBackend {
	/** where its pages meet a backend */
	readonly intro: string
	/** what the pages depend on: its name, where it lives, and what it asks of a backend */
	readonly depends: ReadonlyArray<{ readonly name: string; readonly file: string; readonly says: string }>
	/** the worked example, for the template it's written for */
	readonly steps?: ReadonlyArray<BackendStep>
	/** what else to know, a paragraph each */
	readonly after: ReadonlyArray<string>
}

/** The template whose page holds the worked example; the others link to it. */
export const workedExample = "saas-dashboard"

const whole = (name: string, source: string) => ({ file: `src/backend/${name}`, source: `examples/backend/${name}`, code: backendSource(source) })

export const ownBackend: Readonly<Record<string, OwnBackend>> = {
	"saas-dashboard": {
		intro: "This example connects the dashboard to an HTTP server with Effect’s `HttpApi`. One file defines the API, and the server and the browser both import it, so a change to one that breaks the other is a type error. It serves three members of `Dashboard`: `customers`, `customer` and `addNote`. The rest stay in memory until you add them the same way.",
		depends: [],
		steps: [
			{ title: "Define the API", says: "Each endpoint names its path, what it answers with and how it can fail. The shapes and errors are the template’s own, from `domain/`.", ...whole("api.ts", apiSource) },
			{ title: "Answer it on the server", says: "One handler for each endpoint. Swap the sample for your database.", ...whole("server.ts", serverSource) },
			{ title: "Start the server", says: "This runs on Bun, with `bun src/backend/main.ts`. On Node, serve the same Layer with `HttpRouter.serve` and `NodeHttpServer` from `@effect/platform-node`. In development, send `/api` to it from `vite.config.ts`: `server: { proxy: { \"/api\": \"http://localhost:3000\" } }`.", ...whole("main.ts", mainSource) },
			{ title: "Call it from the app", says: "`HttpApiClient` makes a typed client from the API. The errors you declared arrive as they are: `DashboardNotFound` shows “Account not found”, and `DashboardRefused` shows its reason under the note. A lost connection becomes `Unreachable`, which the page shows with Try again.", ...whole("client.ts", clientSource) },
			{
				title: "Switch the template over",
				says: "Replace the last line of `services/Dashboard.ts` with this, and import `DashboardClient`, `httpDashboard` and `FetchHttpClient`, which is in `effect/http`. Pages now read accounts and save notes through the server. Once the API serves every member, delete `sample` here.",
				file: "services/Dashboard.ts",
				code: liveSource.slice(liveSource.indexOf("/** The API's members")).trimEnd(),
			},
			{ title: "Query it from your own pages", says: "A page you add can skip the service. `UiHttpApi` makes a query or a Command from an endpoint. Provide its `layer` with `DashboardClient.layer` and `FetchHttpClient.layer`. A failed connection reaches these as `HttpApiClientError`.", ...whole("queries.ts", queriesSource) },
		],
		after: [
			"Move members that share data together. Here, cancelling a plan or retrying a payment still changes the accounts in memory, not the server’s, so those come next.",
			"Check sign-in and permissions on the server. Add an `HttpApiMiddleware` to the group that reads the session cookie before any handler runs, then check in the handler that this person may see or change this account. Take a note’s author from that session, never from the request.",
			"Everything the browser loads is public. Keep database passwords and API keys in server files, and never import a server file into `api.ts` or `client.ts`.",
		],
	},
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
		after: [
			"`IssuesLive`, the last line of `services/Issues.ts`, is the one place to point at your Layer. Every page, the root and the phone screens install it, so all of them run on your backend.",
			"For one page inside an app of your own, render its `NoDeps` export (`IssuesPageNoDeps`, `NewIssueDialogNoDeps`) and provide `Issues` above it, with the Layers the page’s last line lists.",
		],
	},
}
