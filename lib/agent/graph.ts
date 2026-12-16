import { StateGraph, START, END, Annotation } from "@langchain/langgraph";
import { ChatGoogleGenerativeAI } from "@langchain/google-genai";
import { retrieveContext } from "../rag/vector-store";
import type { UserProfile } from "@/lib/types";
import { StringOutputParser } from "@langchain/core/output_parsers";
import { PromptTemplate } from "@langchain/core/prompts";

// 1. Define the state for our LangGraph Agent
export const AgentState = Annotation.Root({
  profile: Annotation<UserProfile>(),
  exerciseCount: Annotation<number>(),
  pastWorkouts: Annotation<string>({ default: () => "" }),
  // Data generated during the graph execution
  retrievedContext: Annotation<string>({ default: () => "" }),
  finalPlanJson: Annotation<string>({ default: () => "" }),
});

// 2. Define the Nodes (functions that do the work)

/**
 * Node 1: Retrieve Knowledge
 * Uses RAG to find fitness knowledge relevant to the user's goals or injuries.
 */
async function retrieveKnowledge(state: typeof AgentState.State) {
  const { profile } = state;
  // Construct a search query based on the user's profile
  const query = `${profile.fitnessGoal} ${profile.injuries || ""} ${profile.workoutLocation}`;
  
  console.log(`[Agent] Retrieving knowledge for query: "${query}"`);
  const context = await retrieveContext(query, 2);
  
  return { retrievedContext: context };
}

/**
 * Node 2: Generate Plan
 * Uses the ChatGroq model combined with the RAG context to generate a JSON plan.
 */
async function generatePlan(state: typeof AgentState.State) {
  const { profile, exerciseCount, pastWorkouts, retrievedContext } = state;

  console.log("[Agent] Generating plan with Google Gemini...");
  
  // Initialize the LLM
  // Ensure GOOGLE_API_KEY is in your .env
  const llm = new ChatGoogleGenerativeAI({
    model: "gemini-3.5-flash-lite",
    temperature: 0.2,
    maxOutputTokens: 8192,
  });

  const eq = profile.equipment?.length ? `Equipment available: ${profile.equipment.join(", ")}.` : (profile.workoutLocation === "gym" ? "Assume fully equipped gym." : "Bodyweight only.");
  const mus = profile.targetMuscles?.length ? `Target Muscles: ${profile.targetMuscles.join(", ")}.` : "";
  
  const promptTemplate = PromptTemplate.fromTemplate(`
Generate a premium fitness plan JSON.
Profile: Name: {name}, Goal: {goal}, Level: {level}, Location: {location}
{equipment}
{muscles}
Injuries: {injuries}

[EXPERT KNOWLEDGE BASE GUIDELINES]
{context}

[PAST WORKOUT FEEDBACK]
{history}

Rules for JSON generation:
1. "warmup" and "cooldown" should be arrays of 2-3 exercises.
2. For each exercise provide: "name", "sets" (int), "reps" (string), "restTime", "instructions" (numbered list separated by \\n), "targetMuscles", "difficulty", "calories", "videoUrl", "substitutions" (array of 2), "notes".
3. Return ONLY valid JSON matching this exact structure:
{{"warmup":[],"workoutPlan":[{{"day":"Day 1","focus":"Full Body","duration":"45 min","caloriesBurned":"300","exercises":[]}}],"cooldown":[],"dietPlan":{{"breakfast":{{"name":"","description":"","calories":"","protein":"","carbs":"","fats":"","ingredients":[],"instructions":[],"servingSize":"","prepTime":""}},"totalCalories":""}},"tips":[],"motivation":""}}

Create 7 days with {exerciseCount} exercises each. Output ONLY valid JSON, do not include markdown blocks.
`);

  const chain = promptTemplate.pipe(llm).pipe(new StringOutputParser());
  
  const response = await chain.invoke({
    name: profile.name || "User",
    goal: profile.fitnessGoal,
    level: profile.fitnessLevel,
    location: profile.workoutLocation,
    equipment: eq,
    muscles: mus,
    injuries: profile.injuries || "None",
    context: retrievedContext || "No additional context.",
    history: pastWorkouts || "No past history.",
    exerciseCount: exerciseCount.toString()
  });

  return { finalPlanJson: response };
}

// 3. Compile the Graph
const workflow = new StateGraph(AgentState)
  .addNode("retrieveKnowledge", retrieveKnowledge)
  .addNode("generatePlan", generatePlan)
  // Define the flow
  .addEdge(START, "retrieveKnowledge")
  .addEdge("retrieveKnowledge", "generatePlan")
  .addEdge("generatePlan", END);

export const fitnessAgent = workflow.compile();
