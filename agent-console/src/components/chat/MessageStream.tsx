"use client";

import React, { useEffect, useRef, useState } from "react";
import { useAppStore } from "../../lib/store/appStore";
import { agentClient } from "../../lib/protocol/AgentClient";
import { ToolCallCard } from "./ToolCallCard";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { ScrollArea } from "../ui/scroll-area";
import { Badge } from "../ui/badge";
import { Play, Send, Cpu, MessageSquare, Loader2 } from "lucide-react";

export function MessageStream() {
  const { chatStreams, chatOrder, connectionState, selectedTraceId, setSelectedTraceId, isStreaming } = useAppStore();
  const [input, setInput] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);
  const [autoScroll, setAutoScroll] = useState(true);

  // scroll down automatically
  useEffect(() => {
    if (autoScroll && scrollRef.current) {
      const scrollContainer = scrollRef.current.querySelector('[data-slot="scroll-area-viewport"]');
      if (scrollContainer) {
        requestAnimationFrame(() => {
          scrollContainer.scrollTop = scrollContainer.scrollHeight;
        });
      }
    }
  }, [chatStreams, chatOrder, autoScroll]);

  const handleSend = (e: React.FormEvent) => {
    e.preventDefault();
    if (!input.trim() || connectionState !== "connected") return;
    agentClient.sendUserMessage(input.trim());
    setInput("");
  };

  const handleConnect = () => {
    agentClient.connect();
  };

  const handleDisconnect = () => {
    agentClient.disconnect();
  };

  return (
    <div className="flex flex-col h-full overflow-hidden bg-background text-foreground">
      {/* header bar */}
      <div className="flex items-center justify-between p-4 border-b border-border bg-card shrink-0">
        <div className="flex items-center gap-2">
          <MessageSquare className="w-5 h-5 text-primary" />
          <h2 className="font-semibold text-sm tracking-wider uppercase">Agent Chat</h2>
        </div>
        <div className="flex items-center gap-3">
          <Badge
            variant={
              connectionState === "connected"
                ? "default"
                : connectionState === "reconnecting" || connectionState === "connecting"
                ? "outline"
                : "destructive"
            }
            className={`
              text-[10px] font-semibold tracking-wider uppercase
              ${connectionState === "connected" ? "bg-emerald-600 hover:bg-emerald-700 text-white" : ""}
              ${connectionState === "reconnecting" ? "border-amber-500 text-amber-500 animate-pulse" : ""}
              ${connectionState === "connecting" ? "border-sky-500 text-sky-500 animate-pulse" : ""}
            `}
          >
            {connectionState}
          </Badge>
          {connectionState === "disconnected" ? (
            <Button onClick={handleConnect} size="sm" className="h-8 bg-primary hover:bg-primary/95 text-primary-foreground gap-1.5 text-xs font-semibold">
              <Play className="w-3.5 h-3.5" /> Connect
            </Button>
          ) : (
            <Button onClick={handleDisconnect} size="sm" variant="destructive" className="h-8 text-xs font-semibold">
              Disconnect
            </Button>
          )}
        </div>
      </div>

      {/* messages container */}
      <ScrollArea ref={scrollRef} className="flex-1 min-h-0 p-4 bg-background">
        <div className="space-y-6 max-w-2xl mx-auto pb-4">
          {chatOrder.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-64 text-muted-foreground gap-2 select-none">
              <Cpu className="w-8 h-8 opacity-25 animate-pulse" />
              <p className="text-xs">No active agent sessions. Send a message to boot context.</p>
            </div>
          ) : (
            chatOrder.map((streamId) => {
              const stream = chatStreams[streamId];
              if (!stream) return null;

              return (
                <div
                  key={streamId}
                  className={`flex flex-col ${stream.role === "user" ? "items-end" : "items-start"}`}
                >
                  <div className="text-[9px] text-muted-foreground font-bold tracking-wider uppercase mb-1 px-1">
                    {stream.role} {stream.role === "agent" && `(${stream.id.substring(0, 8)})`}
                  </div>

                  <div className="space-y-2 w-full flex flex-col items-stretch">
                    {stream.blocks.map((block, idx) => {
                      const isHighlighted =
                        (block.type === "tool" && selectedTraceId === block.callId) ||
                        (block.type === "text" && selectedTraceId === streamId);

                      return (
                        <div
                          key={idx}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (block.type === "tool") {
                              setSelectedTraceId(block.callId);
                            } else {
                              setSelectedTraceId(streamId);
                            }
                          }}
                          className={`cursor-pointer transition-all duration-200 rounded-xl p-0.5 ${
                            stream.role === "user" ? "self-end" : "self-start"
                          } ${
                            isHighlighted
                              ? "ring-2 ring-ring ring-offset-2 ring-offset-background"
                              : "hover:bg-muted"
                          }`}
                        >
                          {block.type === "text" ? (
                            <div className="flex flex-col gap-1 items-end">
                              <div
                                className={`px-4 py-2.5 rounded-2xl break-words whitespace-pre-wrap leading-relaxed text-sm select-text shadow-sm border ${
                                  stream.role === "user"
                                    ? "bg-primary text-primary-foreground border-primary"
                                    : "bg-card text-foreground border-border"
                                } ${block.status === "pending" ? "opacity-60 border-dashed" : ""}`}
                              >
                                {block.content}
                              </div>
                              {block.status === "pending" && (
                                <span className="text-[10px] text-muted-foreground italic pr-1">
                                  Queued...
                                </span>
                              )}
                            </div>
                          ) : (
                            <ToolCallCard
                              toolName={block.toolName}
                              args={block.args}
                              result={block.result}
                              status={block.status}
                              callId={block.callId}
                            />
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </ScrollArea>

      {/* user input form */}
      <form onSubmit={handleSend} className="p-4 border-t border-border bg-card shrink-0 flex gap-2" autoComplete="off">
        <Input
          name="alchemyst-chat-input"
          id="alchemyst-chat-input"
          autoComplete="off"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={connectionState === "connected" ? "Ask the agent..." : "Establish a connection first..."}
          disabled={connectionState !== "connected"}
          className="flex-1 bg-background border-border text-foreground placeholder-muted-foreground focus-visible:ring-ring text-sm"
        />
        <Button
          type="submit"
          disabled={connectionState !== "connected" || !input.trim()}
          className="bg-primary hover:bg-primary/95 text-primary-foreground font-semibold text-xs px-4"
        >
          {isStreaming ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <Send className="w-3.5 h-3.5" />
          )}
        </Button>
      </form>
    </div>
  );
}
