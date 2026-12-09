import type { Actor } from "../../../src/domain/Actor.ts"
import type { Team } from "../../../src/domain/Team.ts"
import { Teams } from "../../../src/native/Teams.ts"
import { padded } from "../demo.ts"

const teamPeople: ReadonlyArray<Actor> = [
	{ id: "u1", name: "Ana Lima", kind: "person" },
	{ id: "u2", name: "Bo Chen", kind: "person" },
	{ id: "u3", name: "Cy Park", kind: "person" },
	{ id: "u4", name: "Di Okafor", kind: "person" },
]

const teamsSample: ReadonlyArray<Team> = [
	{ id: "t1", name: "Web", key: "WEB", members: ["u1", "u2", "u3"] },
	{ id: "t2", name: "Mobile", key: "MOB", members: ["u4"] },
	{ id: "t3", name: "Growth", members: [], archived: true },
]

export default padded((h, s) => {
	const teams = s.get<ReadonlyArray<Team>>("teams", teamsSample)
	const change = (f: (t: Team) => Team, id: string) => s.to("teams", teams.map((t) => (t.id === id ? f(t) : t)))
	return Teams(h, {
		props: { teams, people: teamPeople },
		onEmit: {
			RequestedCreate: ({ name }) => s.to("teams", [...teams, { id: `t${teams.length + 1}`, name, members: [] }]),
			RequestedRename: ({ team, name }) => change((t) => ({ ...t, name }), team),
			RequestedArchive: ({ team, archived }) => change((t) => ({ ...t, archived }), team),
			RequestedMember: ({ team, person, member }) => change((t) => ({ ...t, members: member ? [...t.members, person] : t.members.filter((p) => p !== person) }), team),
		},
	})
})
