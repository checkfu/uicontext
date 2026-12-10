import { AgentPicker } from "../../../src/native/AgentPicker.ts"
import type { AgentChoice } from "../../../src/domain/AgentDefault.ts"
import { agentHarnesses, agentModels } from "../../../www/src/examples/_shared/agent-models.ts"
import { padded, press } from "../demo.ts"

export default padded((h, s) => AgentPicker(h, {
	models: agentModels,
	agents: agentHarnesses,
	value: s.get<AgentChoice>("choice", { harness: "studio", model: "quill-4", effort: "high", fast: false }),
	onChange: s.set("choice"),
}), press("Quill 4 · High effort"))
