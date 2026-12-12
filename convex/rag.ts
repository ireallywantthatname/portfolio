import { v } from "convex/values";

import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import {
  type ActionCtx,
  action,
  internalAction,
  internalMutation,
  internalQuery,
} from "./_generated/server";
import { chunkMarkdown } from "./lib/chunk";
import { embedDocuments, embedQuery } from "./lib/embed";
import { fetchContextMd, listPinnedRepos } from "./lib/github";

const DEFAULT_OWNER = "ireallywantthatname";
const MAX_PRUNE_BATCH = 400;

export const replaceRepoChunks = internalMutation({
  args: {
    owner: v.string(),
    repo: v.string(),
    sourceSha: v.optional(v.string()),
    chunks: v.array(
      v.object({
        chunkIndex: v.number(),
        content: v.string(),
        embedding: v.array(v.float64()),
      }),
    ),
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("projectChunks")
      .withIndex("by_repo", (q) =>
        q.eq("owner", args.owner).eq("repo", args.repo),
      )
      .take(500);

    for (const row of existing) {
      await ctx.db.delete("projectChunks", row._id);
    }

    const now = Date.now();
    for (const chunk of args.chunks) {
      await ctx.db.insert("projectChunks", {
        owner: args.owner,
        repo: args.repo,
        chunkIndex: chunk.chunkIndex,
        content: chunk.content,
        embedding: chunk.embedding,
        sourceSha: args.sourceSha,
        updatedAt: now,
      });
    }

    return { deleted: existing.length, inserted: args.chunks.length };
  },
});

export const pruneStaleRepos = internalMutation({
  args: {
    keepRepos: v.array(
      v.object({
        owner: v.string(),
        repo: v.string(),
      }),
    ),
  },
  handler: async (ctx, args) => {
    const keep = new Set(
      args.keepRepos.map((item) => `${item.owner}/${item.repo}`),
    );
    let deleted = 0;

    for await (const row of ctx.db.query("projectChunks")) {
      if (keep.has(`${row.owner}/${row.repo}`)) {
        continue;
      }
      await ctx.db.delete("projectChunks", row._id);
      deleted += 1;
      if (deleted >= MAX_PRUNE_BATCH) {
        await ctx.scheduler.runAfter(0, internal.rag.pruneStaleRepos, args);
        return { deleted, hasMore: true };
      }
    }

    return { deleted, hasMore: false };
  },
});

export const fetchChunksByIds = internalQuery({
  args: { ids: v.array(v.id("projectChunks")) },
  handler: async (ctx, args) => {
    const docs: Doc<"projectChunks">[] = [];
    for (const id of args.ids) {
      const doc = await ctx.db.get("projectChunks", id);
      if (doc) docs.push(doc);
    }
    return docs;
  },
});

async function reindexRepoImpl(ctx: ActionCtx, owner: string, repo: string) {
  const file = await fetchContextMd(owner, repo);
  if (!file) {
    await ctx.runMutation(internal.rag.replaceRepoChunks, {
      owner,
      repo,
      chunks: [],
    });
    return { status: "cleared" as const, chunks: 0 };
  }

  const pieces = chunkMarkdown(file.content);
  if (pieces.length === 0) {
    await ctx.runMutation(internal.rag.replaceRepoChunks, {
      owner,
      repo,
      sourceSha: file.sha,
      chunks: [],
    });
    return { status: "empty" as const, chunks: 0 };
  }

  const embeddings = await embedDocuments(pieces);
  const chunks = pieces.map((content, chunkIndex) => {
    const embedding = embeddings[chunkIndex];
    if (!embedding) {
      throw new Error("embedding count mismatch");
    }
    return {
      chunkIndex,
      content,
      embedding,
    };
  });

  await ctx.runMutation(internal.rag.replaceRepoChunks, {
    owner,
    repo,
    sourceSha: file.sha,
    chunks,
  });

  return { status: "indexed" as const, chunks: chunks.length };
}

export const reindexRepo = internalAction({
  args: {
    owner: v.string(),
    repo: v.string(),
  },
  handler: async (ctx, args) => {
    return reindexRepoImpl(ctx, args.owner, args.repo);
  },
});

export const reindexPinned = internalAction({
  args: {
    owner: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const owner = args.owner ?? process.env.GITHUB_OWNER ?? DEFAULT_OWNER;
    const repos = await listPinnedRepos(owner);
    const results: Array<{
      owner: string;
      repo: string;
      status: string;
      chunks: number;
    }> = [];

    for (const item of repos) {
      const result = await reindexRepoImpl(ctx, item.owner, item.repo);
      results.push({
        owner: item.owner,
        repo: item.repo,
        status: result.status,
        chunks: result.chunks,
      });
    }

    const pruned: { deleted: number; hasMore: boolean } = await ctx.runMutation(
      internal.rag.pruneStaleRepos,
      {
        keepRepos: repos,
      },
    );

    return {
      owner,
      count: results.length,
      pruned: pruned.deleted,
      results,
    };
  },
});

export const search = action({
  args: {
    query: v.string(),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const query = args.query.trim();
    if (!query) {
      return [] as Array<{
        repo: string;
        owner: string;
        content: string;
        score: number;
      }>;
    }

    const limit = Math.min(Math.max(args.limit ?? 8, 1), 16);
    const embedding = await embedQuery(query);
    const hits = await ctx.vectorSearch("projectChunks", "by_embedding", {
      vector: embedding,
      limit,
    });

    const docs: Doc<"projectChunks">[] = await ctx.runQuery(
      internal.rag.fetchChunksByIds,
      { ids: hits.map((h) => h._id) },
    );
    const byId = new Map(docs.map((d) => [d._id, d]));

    return hits
      .map((hit) => {
        const doc = byId.get(hit._id);
        if (!doc) return null;
        return {
          repo: doc.repo,
          owner: doc.owner,
          content: doc.content,
          score: hit._score,
        };
      })
      .filter((row): row is NonNullable<typeof row> => row !== null);
  },
});
