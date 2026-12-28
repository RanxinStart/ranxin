import type { ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { stripVTControlCharacters } from "node:util";
import { workflowLog, workflowProgress } from "./steps.ts";

// Only a positively acknowledged, echo-disabled terminal receives the payload.
// Markers are split in shell commands so terminal echo cannot spoof a handshake.
export function interactiveWorkflow(
  child: ChildProcess,
  script: string,
  shell: "bash" | "sh",
  onProgress: (message: string) => void = () => {},
  onLog: (message: string) => void = () => {},
) {
  const token = randomBytes(16).toString("hex");
  const ready = "RX_READY_" + token;
  const begin = "RX_BEGIN_" + token;
  const end = "RX_END_" + token + ":";
  let buffer = "";
  let phase: "prompt" | "ready" | "begin" | "output" | "done" = "prompt";
  let output = "";
  let exitCode: number | null = null;
  let failed = false;
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const send = (text: string) => child.stdin?.write(text, "utf8");
  const max = 512 * 1024;

  function accept(line: string) {
    if (phase === "ready" && line === ready) {
      phase = "begin";
      const encoded =
        Buffer.from(script, "utf8")
          .toString("base64")
          .match(/.{1,120}/g)
          ?.join("\n") ?? "";
      // A here-document keeps each terminal input line below canonical-mode limits.
      // One command list keeps the login prompt outside the result frame.
      send(
        "printf '\\n%s%s\\n' RX_BEGIN_ " +
          token +
          "; base64 -d <<'RX_PAYLOAD_" +
          token +
          "' | " +
          shell +
          " -s 2>/dev/null; rc=$?; printf '\\n%s%s:%s\\n' RX_END_ " +
          token +
          ' "$rc"; exit "$rc"\n' +
          encoded +
          "\nRX_PAYLOAD_" +
          token +
          "\n",
      );
    } else if (phase === "begin" && line === begin) {
      phase = "output";
    } else if (phase === "output" && line.startsWith(end)) {
      const code = line.slice(end.length);
      if (!/^(?:0|[1-9]\d{0,2})$/.test(code) || Number(code) > 255) failed = true;
      else exitCode = Number(code);
      phase = "done";
    } else if (phase === "output") {
      const progress = workflowProgress(line);
      const log = workflowLog(line);
      if (progress !== null) onProgress(progress);
      else if (log !== null) onLog(log);
      else output += line + "\n";
      if (output.length > max) failed = true;
    }
  }

  function feed(data: Buffer) {
    if (failed || phase === "done") return;
    try {
      buffer += decoder.decode(data, { stream: true });
      if (buffer.length > max) {
        failed = true;
        return;
      }
      let index = buffer.indexOf("\n");
      while (index !== -1) {
        const line = buffer.slice(0, index).replace(/\r/g, "");
        buffer = buffer.slice(index + 1);
        accept(line);
        if (failed) return;
        index = buffer.indexOf("\n");
      }
      // Login banners and shell prompts stay out of the structured result.
      if (phase === "prompt" && /[#$>]\s*$/.test(stripVTControlCharacters(buffer))) {
        phase = "ready";
        send("unset HISTFILE; stty -echo && printf '\\n%s%s\\n' RX_READY_ " + token + "\n");
      }
    } catch {
      failed = true;
    }
  }
  return {
    feed,
    result() {
      if (failed || phase !== "done" || exitCode === null) return null;
      return { output, exitCode };
    },
    get acknowledged() {
      return phase === "begin" || phase === "output" || phase === "done";
    },
  };
}
