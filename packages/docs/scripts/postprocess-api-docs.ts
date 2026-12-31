import { resolve, relative, join, dirname, basename } from "path";
import { readdirSync, readFileSync, writeFileSync, renameSync } from "fs";

const SCRIPTS_DIR = import.meta.dirname;
const DOCS_DIR = resolve(SCRIPTS_DIR, "..");
const API_DIR = resolve(DOCS_DIR, "content", "docs", "api");

const PACKAGE_TITLES: Record<string, string> = {
  common: "@streamflow/common",
  stream: "@streamflow/stream",
  staking: "@streamflow/staking",
  distributor: "@streamflow/distributor",
  launchpad: "@streamflow/launchpad",
};

const DIR_ICONS: Record<string, string> = {
  classes: "Box",
  interfaces: "Box",
  "type-aliases": "Type",
  enumerations: "List",
  functions: "Function",
  variables: "Variable",
  rpc: "Server",
};

function getAllMdFiles(dir: string): string[] {
  const files: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...getAllMdFiles(full));
    } else if (entry.isFile() && entry.name.endsWith(".md")) {
      files.push(full);
    }
  }
  return files;
}

function getSubdirs(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort();
}

function getMdFileNamesInDir(dir: string): string[] {
  return readdirSync(dir)
    .filter((f) => f.endsWith(".md"))
    .sort()
    .map((f) => f.replace(/\.md$/, ""));
}

function extractTitleAndDescription(content: string, filePath: string): { title: string; description: string } {
  const headingMatch = content.match(/^#\s+(.+)$/m);
  // Strip backslash-escaped underscores that TypeDoc generates (e.g. SOME\_VAR → SOME_VAR)
  const rawTitle = headingMatch ? headingMatch[1].trim() : basename(filePath, ".md");
  const title = rawTitle.replace(/\\_/g, "_");

  let description = "";
  if (headingMatch) {
    const afterHeading = content.slice(headingMatch.index! + headingMatch[0].length);
    let inCodeBlock = false;
    for (const line of afterHeading.split("\n")) {
      const trimmed = line.trim();
      if (trimmed.startsWith("```")) {
        inCodeBlock = !inCodeBlock;
        continue;
      }
      if (inCodeBlock) continue;
      if (
        trimmed &&
        !trimmed.startsWith("#") &&
        !trimmed.startsWith("---") &&
        !trimmed.startsWith("-") &&
        !trimmed.startsWith("*") &&
        !trimmed.startsWith("[") &&
        !trimmed.startsWith("|") &&
        !trimmed.startsWith("Defined in:")
      ) {
        description = trimmed;
        break;
      }
    }
  }

  return { title, description };
}

function rewriteLinks(content: string, filePath: string, apiDir: string): string {
  const relFromApi = relative(apiDir, filePath);
  const packageName = relFromApi.split(/[/\\]/)[0];
  const packageApiDir = join(apiDir, packageName);
  const fileDir = dirname(filePath);

  // Matches [text](target.md) and [text](target.md#fragment)
  return content.replace(/\[([^\]]+)\]\(([^)]+\.md(?:#[^)]*)?)\)/g, (_match, linkText: string, linkTarget: string) => {
    if (linkTarget.startsWith("http://") || linkTarget.startsWith("https://") || linkTarget.includes("://")) {
      return `[${linkText}](${linkTarget})`;
    }

    let fragment = "";
    let target = linkTarget;
    if (target.includes("#")) {
      const idx = target.indexOf("#");
      fragment = target.slice(idx);
      target = target.slice(0, idx);
    }

    target = target.replace(/\.md$/, "");
    const absoluteLink = resolve(fileDir, target);

    if (!absoluteLink.startsWith(packageApiDir)) {
      return `[${linkText}](${linkTarget})`;
    }

    // fumadocs serves `<dir>/index.mdx` at `<dir>` (and the package root `index.mdx` at the package
    // route), so a typedoc target of `.../index.md` must drop its trailing `index` segment.
    const relFromPackage = relative(packageApiDir, absoluteLink)
      .split("\\")
      .join("/")
      .replace(/\/?index$/, "");
    return `[${linkText}](/docs/api/${[packageName, relFromPackage].filter(Boolean).join("/")}${fragment})`;
  });
}

function escapeYamlString(s: string): string {
  // Strip HTML-like backslash escapes that TypeDoc generates (e.g. \<T\> → <T>)
  let cleaned = s.replace(/\\</g, "<").replace(/\\>/g, ">");
  cleaned = cleaned.replace(/\\/g, "\\\\");
  cleaned = cleaned.replace(/"/g, '\\"');
  return cleaned;
}

function addFrontmatter(content: string, filePath: string): string {
  if (content.startsWith("---")) return content;

  const { title, description } = extractTitleAndDescription(content, filePath);
  return `---\ntitle: "${escapeYamlString(title)}"\ndescription: "${escapeYamlString(description)}"\n---\n\n${content}`;
}

function generateMetaJson(apiDir: string): void {
  const packageDirs = getSubdirs(apiDir);
  writeFileSync(
    join(apiDir, "meta.json"),
    JSON.stringify({ title: "API Reference", icon: "BookOpen", pages: packageDirs }, null, 2) + "\n",
  );
  console.log("  Generated root meta.json for API Reference");

  for (const pkgDir of packageDirs) {
    const packagePath = join(apiDir, pkgDir);
    const packageTitle = PACKAGE_TITLES[pkgDir] ?? pkgDir;

    const pages: string[] = ["index", ...getSubdirs(packagePath)];

    writeFileSync(
      join(packagePath, "meta.json"),
      JSON.stringify({ title: packageTitle, icon: "Library", pages }, null, 2) + "\n",
    );
    console.log(`  Generated meta.json for ${packageTitle}`);

    generateSubdirMeta(packagePath);
  }
}

function generateSubdirMeta(dirPath: string): void {
  for (const subdir of getSubdirs(dirPath)) {
    const subdirPath = join(dirPath, subdir);
    const mdFiles = getMdFileNamesInDir(subdirPath);
    const subdirs = getSubdirs(subdirPath);

    if (mdFiles.length === 0 && subdirs.length === 0) {
      continue;
    }

    const hasIndex = mdFiles.includes("index");
    const otherMdFiles = mdFiles.filter((p) => p !== "index");
    const pages = [...(hasIndex ? ["index"] : []), ...subdirs, ...otherMdFiles];

    const title = subdir
      .split(/[-_]/)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(" ");

    writeFileSync(
      join(subdirPath, "meta.json"),
      JSON.stringify({ title, icon: DIR_ICONS[subdir] ?? "Box", pages }, null, 2) + "\n",
    );

    generateSubdirMeta(subdirPath);
  }
}

function escapeMdxBraces(content: string): string {
  const lines = content.split("\n");
  const result: string[] = [];
  let inCodeBlock = false;
  let inFrontmatter = false;
  let frontmatterCount = 0;

  for (const line of lines) {
    if (frontmatterCount < 2 && line.trim() === "---") {
      frontmatterCount++;
      inFrontmatter = frontmatterCount === 1;
      result.push(line);
      continue;
    }
    if (inFrontmatter) {
      result.push(line);
      continue;
    }
    if (line.trimStart().startsWith("```")) {
      inCodeBlock = !inCodeBlock;
      result.push(line);
      continue;
    }
    if (inCodeBlock) {
      result.push(line);
      continue;
    }
    result.push(line.replace(/(?<!\\)\{(?![{])/g, "\\{").replace(/(?<!\\)\}(?![}])/g, "\\}"));
  }
  return result.join("\n");
}

function unescapeHeadingUnderscores(content: string): string {
  // TypeDoc escapes underscores in headings as \_ — strip in heading lines only.
  return content.replace(/^(#{1,6}\s+.*)$/gm, (line) => line.replace(/\\_/g, "_"));
}

// TypeDoc prefixes headings with the kind ("# Function: foo") — strip since the sidebar section already communicates it.
const TYPE_PREFIX_RE =
  /^(#{1,6})\s+(Function|Variable|Class|Interface|Type Alias|Enumeration|Accessor|Constructor|Namespace):\s+/gm;

function stripTypePrefix(content: string): string {
  return content.replace(TYPE_PREFIX_RE, "$1 ");
}

function cleanDefinedInPaths(content: string): string {
  // "Defined in: [packages/foo/bar/baz.ts:42](...)" → "Defined in: [baz.ts:42](...)"
  return content.replace(/Defined in: \[packages\/[^\]]+\/([^/:]+\.ts:\d+)\]/g, "Defined in: [$1]");
}

async function main() {
  console.log("Post-processing API docs...\n");

  console.log("1. Adding frontmatter, rewriting links, escaping MDX...");
  const mdFiles = getAllMdFiles(API_DIR);
  for (const file of mdFiles) {
    let content = readFileSync(file, "utf-8");
    content = unescapeHeadingUnderscores(content);
    content = stripTypePrefix(content);
    content = cleanDefinedInPaths(content);
    content = addFrontmatter(content, file);
    content = rewriteLinks(content, file, API_DIR);
    content = escapeMdxBraces(content);
    writeFileSync(file, content);
  }
  console.log(`  Processed ${mdFiles.length} files\n`);

  console.log("2. Generating meta.json files...");
  generateMetaJson(API_DIR);
  console.log();

  console.log("3. Renaming .md files to .mdx...");
  const allMd = getAllMdFiles(API_DIR);
  for (const file of allMd) {
    renameSync(file, file.replace(/\.md$/, ".mdx"));
  }
  console.log(`  Renamed ${allMd.length} files\n`);

  console.log("Post-processing complete!");
}

main();
