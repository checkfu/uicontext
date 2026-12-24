import { UiHttpApi } from "effect/ui"
import { CustomersTag } from "../../src/templates/saas-dashboard/domain/Dashboard.ts"
import { Reads } from "../../src/templates/shared/Reload.ts"
import { DashboardApi } from "./api.ts"
import { DashboardClient } from "./client.ts"

// For pages of your own: a query and a Command straight from the API. Their args, results and
// errors come from the endpoint. They share the template's tags, so a write on either side refreshes both.

export class GetAccount extends UiHttpApi.QueryService<GetAccount>()("backend/GetAccount", {
	api: DashboardApi,
	client: DashboardClient,
	group: "customers",
	endpoint: "get",
	staleTime: "5 minutes",
	tags: [Reads, CustomersTag],
}) {}

export class PostNote extends UiHttpApi.CommandService<PostNote>()("backend/PostNote", {
	api: DashboardApi,
	client: DashboardClient,
	group: "customers",
	endpoint: "addNote",
	invalidates: () => [CustomersTag],
}) {}
