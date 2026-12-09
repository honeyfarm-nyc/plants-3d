const { spawn } = require("node:child_process");
const { createInterface } = require("node:readline");

function pythonWorker(script) {
  const executable = process.env.PLANTS3D_PYTHON || (process.platform === "win32" ? "python" : "python3");
  const child = spawn(executable, ["-B", "-u", script], { windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
  const reader = createInterface({ input: child.stdout });
  const pending = new Map();
  let sequence = 0;
  let failure;
  let stderr = "";
  let closed = false;

  function fail(error) {
    if (failure) return;
    failure = error;
    for (const request of pending.values()) {
      clearTimeout(request.timer);
      request.reject(error);
    }
    pending.clear();
  }
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", chunk => { stderr = (stderr + chunk).slice(-2000); });
  child.on("error", error => fail(new Error("Could not start the Plants 3D Python worker. Set PLANTS3D_PYTHON to a Python executable. " + error.message)));
  child.stdin.on("error", error => fail(error));
  child.on("exit", code => fail(new Error("Plants 3D Python worker exited (" + code + "). " + stderr.trim())));
  reader.on("line", line => {
    let response;
    try {
      response = JSON.parse(line);
      if (!response || !Number.isInteger(response.id)) throw new Error("missing response ID");
    } catch (error) {
      fail(new Error("Invalid response from Plants 3D Python worker: " + error.message));
      child.kill();
      return;
    }
    const request = pending.get(response.id);
    if (!request) return;
    pending.delete(response.id);
    clearTimeout(request.timer);
    if (response.error !== undefined) request.reject(new Error(response.error));
    else request.resolve(response.result);
  });

  return {
    get failed() { return Boolean(failure); },
    generate(project, ages, backend, includeMesh = false, summary = false) {
      if (failure) return Promise.reject(failure);
      if (closed) return Promise.reject(new Error("Plants 3D Python worker is closed"));
      const id = ++sequence;
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          fail(new Error("Plants 3D Python worker timed out"));
          child.kill();
        }, 120000);
        pending.set(id, { resolve, reject, timer });
        child.stdin.write(JSON.stringify({ id, project, ages, backend, includeMesh, summary }) + "\n");
      });
    },
    close() {
      closed = true;
      if (!child.stdin.destroyed) child.stdin.end();
    }
  };
}

module.exports = { pythonWorker };
