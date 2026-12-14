import pf2b from "../desktop/pf2b.cjs";

const [output, input, seed, ...extra] = process.argv.slice(2);
try {
  if (!output || extra.length || (input && !seed))
    throw new Error("Usage: node apps/cli/pf2b.js OUTPUT_PARENT [PLANT.tpf SEED]");
  const result = await pf2b.generate(output, input ? { input, seed: Number(seed) } : {});
  console.log(JSON.stringify(result));
} catch (error) {
  console.error(JSON.stringify({ error: error.message }));
  process.exitCode = 1;
}
