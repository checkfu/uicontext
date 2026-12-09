import { Composer } from "../../../src/native/Composer.ts"
import { ChatScreen } from "../../../src/native/Conversation.ts"
import { ada, scene, scout } from "../demo.ts"

export default scene((h) => ChatScreen(h, { thread: h.view, composer: Composer(h, { props: { label: "Message Scout", mentionables: [scout, ada] } }) }))
