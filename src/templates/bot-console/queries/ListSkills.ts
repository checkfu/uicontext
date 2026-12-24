import { Query } from "effect/ui"
import { Schema } from "effect"
import { Skill } from "../domain/Bot.ts"
import { Unreachable } from "../../shared/sample.ts"
import { Bots } from "../services/Bots.ts"
import { Reads } from "../../shared/Reload.ts"

export const SkillsTag = Query.Tag("bot-console/skills")

/** What a bot knows how to do. */
export class ListSkills extends Query.Service<ListSkills>()("bot-console/ListSkills", {
	args: { bot: Schema.String },
	success: Schema.Array(Skill),
	error: Unreachable,
	staleTime: "30 seconds",
	tags: [Reads, SkillsTag],
}) {
	static readonly layer = this.toLayer(Bots.useSync((bots) => ({ bot }) => bots.skills(bot)))
}
