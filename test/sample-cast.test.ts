import { describe, expect, it } from "vitest"
import { me as agentStudio } from "../src/templates/agent-studio/domain/Workspace.ts"
import { me as aiChat } from "../src/templates/ai-chat/services/seed.ts"
import { me as analytics } from "../src/templates/analytics/domain/Analytics.ts"
import { builder as automation } from "../src/templates/automation-builder/domain/Workflow.ts"
import { me as bots } from "../src/templates/bot-console/domain/Bot.ts"
import { me as design } from "../src/templates/design-tool/services/seed.ts"
import { me as docs } from "../src/templates/doc-workspace/domain/Doc.ts"
import { me as email } from "../src/templates/email/domain/Mail.ts"
import { me as helpdesk } from "../src/templates/helpdesk/domain/Helpdesk.ts"
import { me as issues } from "../src/templates/issue-tracker/domain/Issue.ts"
import { me as dashboard } from "../src/templates/saas-dashboard/domain/Dashboard.ts"
import { me as schedulingId } from "../src/templates/scheduling/domain/Scheduling.ts"
import { people as schedulingPeople } from "../src/templates/scheduling/services/seed.ts"
import { shopper } from "../src/templates/storefront/services/seed.ts"
import { crmMe as tables } from "../src/templates/tables/domain/Base.ts"
import { me as teamAssistant } from "../src/templates/team-assistant/domain/Team.ts"
import { me as teamChat } from "../src/templates/team-chat/services/seed.ts"
import { me as whiteboard } from "../src/templates/whiteboard/services/seed.ts"
import { me as work } from "../src/templates/work/domain/Work.ts"

// Each app is someone's own product, so each signs in as its own person: the same name in two apps
// reads as one demo account pasted around.

describe("sample cast", () => {
	it("signs in as a different person in every app", () => {
		const scheduling = schedulingPeople.find((p) => p.id === schedulingId)!
		const users = {
			agentStudio, aiChat, analytics, automation, bots, design, docs, email, helpdesk, issues, dashboard, scheduling,
			storefront: shopper, tables, teamAssistant, teamChat, whiteboard, work,
		}
		const names = Object.values(users).map((u) => u.name)
		expect(names.filter((name, i) => names.indexOf(name) !== i)).toEqual([])
	})
})
