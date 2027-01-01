// SPDX-License-Identifier: AGPL-3.0-or-later

import { copyFile, mkdir, readFile } from "node:fs/promises";
import { basename, join } from "node:path";

const { gitVersion, backendVersion } = JSON.parse(await readFile("src/build/version.json", "utf8"));
const arch = process.env.RUST_TARGET.split("-")[0];
const output = join(process.env.RUNNER_TEMP, "desktop");
await mkdir(output);

for (const file of JSON.parse(process.env.ARTIFACT_PATHS)) {
    let source = file;
    let name = basename(file).replace(backendVersion, gitVersion);
    if (file.endsWith(".app")) {
        // Tauri reports the app directory and creates the archive next to it.
        source += ".tar.gz";
        name = `TrguiNG_${gitVersion}_${arch}.app.tar.gz`;
    } else if (file.endsWith(".rpm")) {
        name = `TrguiNG_${gitVersion}_${arch}.rpm`;
    }
    await copyFile(source, join(output, name));
}
