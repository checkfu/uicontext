import { BranchRules } from "../../../src/native/BranchRules.ts"
import { padded } from "../demo.ts"

export default padded((h) => BranchRules(h, {
	props: {
		label: "Branch rules for fieldwork/web",
		rules: [
			{ id: "main", pattern: "main", reviews: 2, checks: true, forcePush: false, agents: "pullRequest" },
			{ id: "release", pattern: "release/*", reviews: 1, checks: true, forcePush: false, agents: "none" },
			{ id: "agents", pattern: "agent/**", reviews: 0, checks: true, forcePush: true, agents: "push" },
		],
	},
}))
