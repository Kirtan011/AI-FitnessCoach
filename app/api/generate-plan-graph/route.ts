import { NextResponse } from "next/server";
import { fitnessAgent } from "@/lib/agent/graph";
import { fixAndParseJSON } from "@/lib/json-fixer";
import type { UserProfile } from "@/lib/types";

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { profile, exerciseCount, pastWorkouts } = body as { 
      profile: UserProfile; 
      exerciseCount: number;
      pastWorkouts?: string;
    };

    if (!profile) {
      return NextResponse.json({ error: "Profile is required" }, { status: 400 });
    }

    // 1. Invoke the LangGraph Agent
    console.log("[API] Starting LangGraph Fitness Agent...");
    const initialState = {
      profile,
      exerciseCount: exerciseCount || 5,
      pastWorkouts: pastWorkouts || "",
      retrievedContext: "", // Will be filled by the agent
      finalPlanJson: "",    // Will be filled by the agent
    };

    // We pass the initial state into the graph and await the final state
    const finalState = await fitnessAgent.invoke(initialState);

    console.log("[API] Agent completed successfully.");

    // 2. The LLM output is a JSON string. Parse it to return as an actual JSON object.
    let parsedPlan;
    try {
      parsedPlan = fixAndParseJSON(finalState.finalPlanJson);
    } catch (parseError) {
      console.warn("Could not parse LLM output as strict JSON. Returning raw string.");
      // In a production app, you might loop the graph back to a 'Critique' node to fix formatting!
      return NextResponse.json({ rawText: finalState.finalPlanJson });
    }

    return NextResponse.json(parsedPlan);
  } catch (error: any) {
    console.error("[API] Error in generate-plan-graph:", error);
    return NextResponse.json(
      { error: "Failed to generate plan via graph", details: error.message },
      { status: 500 }
    );
  }
}
