import { Command, Component, Query } from "effect/ui"
import { Effect } from "effect"
import { Unreachable } from "../../shared/sample.ts"
import { Bots } from "../services/Bots.ts"
import { UsagePeriod, UsageReport } from "../usage.ts"
import { Reads } from "../../shared/Reload.ts"

/** What the bots cost over the last 7 or 30 days, by bot, person and day. */
export class GetUsage extends Query.Service<GetUsage>()("bot-console/GetUsage", {
	args: { period: UsagePeriod },
	success: UsageReport,
	error: Unreachable,
	staleTime: "1 minute",
	tags: [Reads],
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => ({ period }) => bots.usage(period)))
}

/** Reads the usage again, as after a failed load. */
export const ReloadUsage = Command.make("bot-console/ReloadUsage", { args: { period: UsagePeriod } }, ({ period }) => Effect.as(GetUsage.invalidate({ period }), Component.noop))
