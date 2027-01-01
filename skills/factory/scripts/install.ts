/** Links the factory skill into the folders where agents look for skills. Run: npm run install:factory. With options, it is the same as setup.ts. */
import { setup } from "./setup.ts";

const args = process.argv.slice(2);
await setup(args.length > 0 ? args : ["--targets", "agents,gemini,claude", "--yes"]);
