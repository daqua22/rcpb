import type { MarkdownInstance } from "astro";
export interface GuideMeta {
  title: string;
  description: string;
  group: string;
  order: number;
}
const modules = import.meta.glob<MarkdownInstance<GuideMeta>>(
  "../content/guides/*.md",
  { eager: true },
);
export const guides = Object.entries(modules)
  .map(([file, module]) => ({
    slug: file.split("/").pop()!.replace(/\.md$/, ""),
    ...module.frontmatter,
    Content: module.Content,
  }))
  .sort((a, b) => a.order - b.order || a.title.localeCompare(b.title));
export const docGroups = ["Start", "Specification", "Developers", "Project"];
