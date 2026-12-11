// Structured errors shared by the engine, CLI, and MCP server.

export const exitCodes = {
  ok: 0,
  unexpected: 1,
  invalid: 2,
  generation: 3,
  write: 4
};

// Error code → exit code. Codes are part of the agent-facing contract; do not rename them.
export const errorCodes = {
  USAGE: exitCodes.invalid,
  UNKNOWN_COMMAND: exitCodes.invalid,
  INVALID_PARAMETER: exitCodes.invalid,
  INVALID_PROJECT: exitCodes.invalid,
  INVALID_IMAGE: exitCodes.invalid,
  UNKNOWN_PRESET: exitCodes.invalid,
  INVALID_SPEC: exitCodes.invalid,
  READ_FAILED: exitCodes.invalid,
  BUDGET_EXCEEDED: exitCodes.generation,
  GENERATION_FAILED: exitCodes.generation,
  WRITE_FAILED: exitCodes.write,
  INTERNAL: exitCodes.unexpected
};

export class PlantsError extends Error {
  constructor(code, message, { field, allowed, cause } = {}) {
    super(message, cause ? { cause } : undefined);
    this.name = "PlantsError";
    this.code = code;
    if (field !== undefined) this.field = field;
    if (allowed !== undefined) this.allowed = allowed;
  }
}

export const invalid = (field, message, allowed) =>
  new PlantsError("INVALID_PARAMETER", message, { field, allowed });

export function errorEnvelope(error) {
  const code = error instanceof PlantsError ? error.code : "INTERNAL";
  const body = { code, message: error.message };
  if (error.field !== undefined) body.field = error.field;
  if (error.allowed !== undefined) body.allowed = error.allowed;
  return { ok: false, error: body };
}

export function exitCodeFor(error) {
  return errorCodes[error instanceof PlantsError ? error.code : "INTERNAL"] ?? exitCodes.unexpected;
}
