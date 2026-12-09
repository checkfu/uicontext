import { AgentList, AgentRow } from "../../../src/native/AgentList.ts"
import { padded } from "../demo.ts"

export default padded((h) => AgentList(h, { label: "Agents" }, [
	AgentRow(h, { key: "digest", name: "Weekly digest", persona: { shape: "drop", color: "teal" }, state: "waiting", stamp: "Fri", preview: "Every week · Needs you", unread: true }),
	AgentRow(h, { key: "incidents", name: "Incident tidy-up", persona: { shape: "hexagon", color: "amber" }, role: "Ops", stamp: "Nov 19", preview: "When a page is added under Incidents · Paused" }),
	AgentRow(h, { key: "glossary", name: "Glossary keeper with a very long name that needs to be cut", persona: { shape: "cloud", color: "purple" }, stamp: "Yesterday", preview: "When you run it", last: true }),
]))
