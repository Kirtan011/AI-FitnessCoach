import { MemoryVectorStore } from "@langchain/classic/vectorstores/memory";
import { GoogleGenerativeAIEmbeddings } from "@langchain/google-genai";
import { Document } from "@langchain/core/documents";
import knowledgeBase from "./knowledge-base.json";

// We keep a singleton instance of the vector store in memory
let vectorStoreInstance: MemoryVectorStore | null = null;

/**
 * Initializes the vector store with our fitness knowledge base.
 */
export async function getVectorStore(): Promise<MemoryVectorStore> {
  if (vectorStoreInstance) return vectorStoreInstance;

  // Make sure GOOGLE_API_KEY (or whatever provider you use) is set in .env
  const embeddings = new GoogleGenerativeAIEmbeddings({
    apiKey: process.env.GOOGLE_API_KEY || "dummy-key", // Fallback for local testing if needed
    modelName: "gemini-embedding-001", // Standard Gemini embedding model
  });

  const docs = knowledgeBase.map(
    (item) =>
      new Document({
        pageContent: `${item.topic}: ${item.content}`,
        metadata: { topic: item.topic },
      })
  );

  try {
    vectorStoreInstance = await MemoryVectorStore.fromDocuments(docs, embeddings);
    console.log("Vector store initialized with", docs.length, "documents.");
  } catch (error) {
    console.warn("Failed to initialize vector embeddings. Make sure you have a valid GOOGLE_API_KEY in your .env file.", error);
    // Return an empty vector store if initialization fails to prevent server crashes
    vectorStoreInstance = new MemoryVectorStore(embeddings);
  }

  return vectorStoreInstance;
}

/**
 * Retrieves the top k most relevant documents for a given query.
 */
export async function retrieveContext(query: string, k: number = 2): Promise<string> {
  const store = await getVectorStore();
  
  try {
    const results = await store.similaritySearch(query, k);
    return results.map((r) => r.pageContent).join("\n\n");
  } catch (error) {
    console.warn("Similarity search failed:", error);
    return "No additional context available.";
  }
}
