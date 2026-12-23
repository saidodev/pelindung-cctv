import { cpSync, mkdirSync, rmSync } from "node:fs";

const DIST = new URL("./dist", import.meta.url).pathname;
rmSync(DIST, { recursive: true, force: true });
mkdirSync(DIST + "/assets", { recursive: true });

const js = await Bun.build({
  entrypoints: ["./web/src/main.ts"],
  outdir: DIST + "/assets",
  minify: true,
  target: "browser",
});
if (!js.success) {
  console.error(js.logs.join("\n"));
  process.exit(1);
}

cpSync("./web/src/style.css", DIST + "/assets/style.css");
cpSync("./web/public", DIST, { recursive: true });
cpSync("./web/index.html", DIST + "/index.html");

console.log("built → dist/");
