"use client";

import React from "react";
import { MessageStream } from "../components/chat/MessageStream";
import { TraceTimeline } from "../components/timeline/TraceTimeline";
import { ContextInspector } from "../components/context/ContextInspector";
import { useAgentClient } from "../hooks/useAgentClient";
import { TooltipProvider } from "../components/ui/tooltip";

export default function Home() {
  // Mount client lifecycle
  useAgentClient();

  return (
    <TooltipProvider>
      <main className="flex h-screen w-screen bg-background overflow-hidden text-foreground select-none">
        {/* Left Column: Context Inspector (Phase 7.1 Layout) */}
        <ContextInspector />

        {/* Center Column: Chat interface */}
        <div className="flex-1 h-full min-w-0">
          <MessageStream />
        </div>

        {/* Right Column: Trace Timeline */}
        <TraceTimeline />
      </main>
    </TooltipProvider>
  );
}
