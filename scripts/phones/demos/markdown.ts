import { Prose } from "../../../src/native/Prose.ts"
import { padded } from "../demo.ts"

export default padded((h) => Prose(h, { props: { text: "## Release notes\n\nLogin no longer **loops** after a password reset. See [ENG-41](https://example.com) for the fix.\n\n1. Sign out everywhere\n2. Reset the password\n3. Sign in once\n\n- [x] Tests\n- [ ] Docs\n\n> Ship it Friday.\n\n`retry: 3`" } }))
