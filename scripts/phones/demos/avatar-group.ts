import { AvatarGroup } from "../../../src/native/AvatarGroup.ts"
import { screen } from "../demo.ts"

export default screen((h) =>
	AvatarGroup(h, {
		props: {
			label: "In this doc",
			people: [
				{ id: "ada", name: "Ada Lovelace", presence: "active" },
				{ id: "grace", name: "Grace Hopper" },
				{ id: "alan", name: "Alan Turing", presence: "away" },
				{ id: "katherine", name: "Katherine Johnson" },
				{ id: "edsger", name: "Edsger Dijkstra" },
				{ id: "barbara", name: "Barbara Liskov" },
			],
			size: "md",
		},
	}),
)
