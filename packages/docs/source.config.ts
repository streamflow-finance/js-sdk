import { defineConfig, defineDocs } from "fumadocs-mdx/config";

export const { docs, meta } = defineDocs({
  dir: "content/docs",
  docs: {
    postprocess: {
      includeProcessedMarkdown: true,
    },
  },
});

export default defineConfig({
  mdxOptions: {
    remarkStructureOptions: {
      // Search index (remarkStructure). Without it, client-rendered pages keep every MDX component as a
      // record of its own tag, and the landing pages' childless `<Card …>` tiles surface as raw JSX in
      // search results. This is fumadocs' default list (File, TypeTable, Callout, Card) minus Card.
      filterElement: (node) => node.name !== "Card" && /^(File|TypeTable|Callout)$/.test(node.name ?? ""),
    },
  },
});
