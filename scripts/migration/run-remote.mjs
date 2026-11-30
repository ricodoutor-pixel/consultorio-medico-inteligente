import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

const sshKey = path.join(os.homedir(), ".ssh", "pyr_vps");
const remoteHost = "root@179.236.244.168";

export function runRemote(script) {
  const result = execFileSync("ssh", [
    "-i", sshKey,
    "-o", "BatchMode=yes",
    "-o", "StrictHostKeyChecking=no",
    remoteHost,
    "bash"
  ], {
    input: script,
    encoding: "utf8"
  });
  return result;
}

if (process.argv[2]) {
  const filePath = path.resolve(process.argv[2]);
  const code = fs.readFileSync(filePath, "utf8");
  console.log(runRemote(code));
}
