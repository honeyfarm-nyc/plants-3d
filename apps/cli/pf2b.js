import pf2b from "../desktop/pf2b.cjs";

const isolated = process.argv[2] === "--isolated";
const args = process.argv.slice(isolated ? 3 : 2);
const lods = args[0] === "--lods";
if (lods) args.shift();
const [output, input, seed, day, ...extra] = args;
try {
  if (!output || (isolated && !input) || extra.length || (input && !seed))
    throw new Error("Usage: node apps/cli/pf2b.js [--isolated] [--lods] OUTPUT_PARENT [PLANT.tpf SEED [DAY]]");
  const result = await pf2b.generate(output, input ? { input, lods, seed: Number(seed), isolated, day: day === undefined ? undefined : Number(day) } : { lods });
  console.log(JSON.stringify(result));
} catch (error) {
  console.error(JSON.stringify({ error: error.message }));
  process.exitCode = 1;
}
