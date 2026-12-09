import { SkillLibrary } from "../../../src/native/Skills.ts"
import { padded } from "../demo.ts"

export default padded((h) => SkillLibrary(h, {
	props: {
		id: "wren",
		label: "Wren's skills",
		skills: [
			{ id: "draft", name: "Book a table", description: "Book for the team on Fridays, near the office.", draft: true, enabled: false, origin: "Drafted by Wren" },
			{ id: "menus", name: "Check café menus", description: "Every Monday, read the menus and list what changed.", enabled: true, usage: "Used 4 times this week" },
			{ id: "receipts", name: "File receipts", description: "Sort receipts by month and total them.", enabled: false },
		],
		can: ["enable", "accept", "delete", "edit"],
	},
}))
