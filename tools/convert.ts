import { parseArgs } from "node:util";
import { selections, type Selection } from "../packages/shared/src/burp.ts";
import { convert } from "./backup.ts";

async function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: {
      only: { type: "string", default: "all" },
      "no-findings": { type: "boolean" },
    },
  });
  const [input, output] = positionals;
  const only = values.only;
  if (
    !input ||
    !output ||
    positionals.length !== 2 ||
    !only ||
    !Object.hasOwn(selections, only) ||
    (only === "findings" && values["no-findings"])
  ) {
    throw new Error(
      `Usage: pnpm convert INPUT.caidobak OUTPUT.xml [--only ${Object.keys(selections).join("|")}] [--no-findings]`,
    );
  }
  const stats = await convert(
    input,
    output,
    only as Selection,
    !values["no-findings"],
  );
  console.log(JSON.stringify(stats, undefined, 2));
}
main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
