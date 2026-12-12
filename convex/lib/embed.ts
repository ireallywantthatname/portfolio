const EMBEDDING_DIMS = 768;
const EMBEDDING_MODEL = "gemini-embedding-001";
const MAX_BATCH_SIZE = 100;

type EmbedResponse = {
  embedding?: { values?: number[] };
  error?: { message?: string };
};

type BatchEmbedResponse = {
  embeddings?: Array<{ values?: number[] }>;
  error?: { message?: string };
};

function getApiKey(): string {
  const key = process.env.GEMINI_API_KEY;
  if (!key) {
    throw new Error("GEMINI_API_KEY is not set");
  }
  return key;
}

function normalizeDims(values: number[]): number[] {
  if (values.length < EMBEDDING_DIMS) {
    throw new Error(
      `Embedding dimension mismatch: got ${values.length}, expected ${EMBEDDING_DIMS}`,
    );
  }

  const sliced =
    values.length === EMBEDDING_DIMS ? values : values.slice(0, EMBEDDING_DIMS);

  let sumSq = 0;
  for (const value of sliced) {
    sumSq += value * value;
  }

  const norm = Math.sqrt(sumSq);
  if (norm === 0) {
    throw new Error("Embedding vector has zero magnitude");
  }

  return sliced.map((value) => value / norm);
}

async function embedOne(
  text: string,
  taskType: "RETRIEVAL_DOCUMENT" | "RETRIEVAL_QUERY",
): Promise<number[]> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${EMBEDDING_MODEL}:embedContent?key=${getApiKey()}`;
  const body = {
    model: `models/${EMBEDDING_MODEL}`,
    content: { parts: [{ text }] },
    taskType,
    outputDimensionality: EMBEDDING_DIMS,
  };

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = (await res.json()) as EmbedResponse;
  if (!res.ok) {
    throw new Error(json.error?.message ?? `Embedding failed (${res.status})`);
  }
  const values = json.embedding?.values;
  if (!values || values.length === 0) {
    throw new Error("Embedding response missing values");
  }
  return normalizeDims(values);
}

async function embedDocumentBatch(texts: string[]): Promise<number[][]> {
  const [first] = texts;
  if (texts.length === 1 && first !== undefined) {
    return [await embedOne(first, "RETRIEVAL_DOCUMENT")];
  }

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${EMBEDDING_MODEL}:batchEmbedContents?key=${getApiKey()}`;
  const requests = texts.map((text) => ({
    model: `models/${EMBEDDING_MODEL}`,
    content: { parts: [{ text }] },
    taskType: "RETRIEVAL_DOCUMENT",
    outputDimensionality: EMBEDDING_DIMS,
  }));

  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ requests }),
  });
  const json = (await res.json()) as BatchEmbedResponse;
  if (!res.ok) {
    throw new Error(
      json.error?.message ?? `Batch embedding failed (${res.status})`,
    );
  }
  const embeddings = json.embeddings ?? [];
  if (embeddings.length !== texts.length) {
    throw new Error(
      `Batch embedding count mismatch: ${embeddings.length} vs ${texts.length}`,
    );
  }
  return embeddings.map((e, i) => {
    const values = e.values;
    if (!values || values.length === 0) {
      throw new Error(`Missing embedding for chunk ${i}`);
    }
    return normalizeDims(values);
  });
}

export async function embedQuery(text: string): Promise<number[]> {
  return embedOne(text, "RETRIEVAL_QUERY");
}

export async function embedDocuments(texts: string[]): Promise<number[][]> {
  if (texts.length === 0) return [];

  const results: number[][] = [];
  for (let i = 0; i < texts.length; i += MAX_BATCH_SIZE) {
    const batch = texts.slice(i, i + MAX_BATCH_SIZE);
    const embeddings = await embedDocumentBatch(batch);
    results.push(...embeddings);
  }
  return results;
}
