import { Context, Effect, Layer } from "effect"
import { HttpApiClient, HttpApiClientError } from "effect/http-api"
import { DashboardRefused } from "../../src/templates/saas-dashboard/domain/Dashboard.ts"
import type { Dashboard } from "../../src/templates/saas-dashboard/services/Dashboard.ts"
import { Unreachable } from "../../src/templates/shared/sample.ts"
import { DashboardApi } from "./api.ts"

/** The API's client. In a browser it calls the page's own origin; anywhere else, give `make` a `baseUrl`. */
export class DashboardClient extends Context.Service<DashboardClient, HttpApiClient.ForApi<typeof DashboardApi>>()("backend/DashboardClient") {
	static readonly layer = Layer.effect(DashboardClient, HttpApiClient.make(DashboardApi))
}

/** Declared errors pass through. A lost connection or an answer that doesn't fit the API is logged, then fails as the page expects. */
const orElse = <E2>(error: () => E2) => <A, E, R>(call: Effect.Effect<A, E, R>) =>
	HttpApiClientError.wrap(call).pipe(
		Effect.tapError((e) => (e instanceof HttpApiClientError.HttpApiClientError ? Effect.logWarning(`Dashboard API: ${e.message}`) : Effect.void)),
		Effect.catchTag("HttpApiClientError", () => Effect.fail(error())),
	)

/** The members of `Dashboard` the API serves. `Dashboard` is imported as a type only, since its file imports this one. */
export const httpDashboard = Effect.gen(function* () {
	const { customers } = yield* DashboardClient
	const unreachable = orElse(() => new Unreachable())
	return {
		customers: unreachable(customers.list()),
		customer: (id) => unreachable(customers.get({ params: { id } })),
		addNote: (id, body) => customers.addNote({ params: { id }, payload: { body } }).pipe(
			orElse(() => new DashboardRefused({ reason: "The server didn’t answer. Check the notes, then try again." })),
		),
	} satisfies Partial<typeof Dashboard.Service>
})
