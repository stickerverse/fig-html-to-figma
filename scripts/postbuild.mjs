import { mkdir, copyFile } from "fs/promises";
import { dirname, join } from "path";

const src = join("dist", "plugin", "main.js");
const dest = join("plugin", "main.js");

await mkdir(dirname(dest), { recursive: true });
await copyFile(src, dest);
console.log(`Copied ${src} → ${dest}`);
