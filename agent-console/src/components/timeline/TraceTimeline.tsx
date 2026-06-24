"use client";

import React, { useMemo, useState, useRef, useEffect } from "react";
import { useAppStore, TraceEvent } from "../../lib/store/appStore";
import { useVirtualizer } from "@tanstack/react-virtual";
import { Badge } from "../ui/badge";
import { Input } from "../ui/input";
import { Card } from "../ui/card";
import { ChevronDown, ChevronRight, Search, Activity, Eye } from "lucide-react";
import { format } from "date-fns";

export function TraceTimeline() {
  const { traceEvents, selectedTraceId, setSelectedTraceId } = useAppStore();
  console.log("TraceEvents in UI:", traceEvents);
  const [filterType, setFilterType] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedRows, setExpandedRows] = useState<Record<string, boolean>>({});

  const parentRef = useRef<HTMLDivElement>(null);

  const toggleExpand = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setExpandedRows((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  // Filter events based on type and search query
  const filteredTraceEvents = useMemo(() => {
    return traceEvents.filter((trace) => {
      // 1. Filter by event type
      if (filterType !== "ALL") {
        if ("type" in trace.message) {
          if (trace.message.type !== filterType) return false;
        } else {
          return false;
        }
      }

      // 2. Filter by search query
      if (searchQuery.trim() !== "") {
        const query = searchQuery.toLowerCase();
        const msgStr = JSON.stringify(trace.message).toLowerCase();
        return msgStr.includes(query);
      }

      return true;
    });
  }, [traceEvents, filterType, searchQuery]);

  console.log("filteredTraceEvents in UI:", filteredTraceEvents);

  // Virtualizer setup
  const rowVirtualizer = useVirtualizer({
    count: filteredTraceEvents.length,
    getScrollElement: () => parentRef.current,
    estimateSize: () => 75,
    overscan: 10,
  });

  // Auto-scroll virtual list to bottom when new events arrive
  const prevCountRef = useRef(filteredTraceEvents.length);
  useEffect(() => {
    const currentCount = filteredTraceEvents.length;
    if (currentCount > prevCountRef.current && parentRef.current) {
      parentRef.current.scrollTop = parentRef.current.scrollHeight;
    }
    prevCountRef.current = currentCount;
  }, [filteredTraceEvents.length]);

  // Force re-measure when expanded state changes
  useEffect(() => {
    rowVirtualizer.measure();
  }, [expandedRows, rowVirtualizer]);

  const getEventBadge = (event: TraceEvent["message"]) => {
    if (!("type" in event)) return <Badge variant="outline">SYSTEM</Badge>;

    switch (event.type) {
      case "TOKEN":
        return <Badge className="bg-sky-50 text-sky-700 border-sky-200 text-[9px] h-4 hover:bg-sky-50">TOKEN</Badge>;
      case "TOOL_CALL":
        return <Badge className="bg-purple-50 text-purple-700 border-purple-200 text-[9px] h-4 hover:bg-purple-50">TOOL_CALL</Badge>;
      case "TOOL_RESULT":
        return <Badge className="bg-emerald-50 text-emerald-700 border-emerald-200 text-[9px] h-4 hover:bg-emerald-50">TOOL_RESULT</Badge>;
      case "CONTEXT_SNAPSHOT":
        return <Badge className="bg-amber-50 text-amber-700 border-amber-200 text-[9px] h-4 hover:bg-amber-50">CONTEXT</Badge>;
      case "PING":
        return <Badge className="bg-secondary text-secondary-foreground border-border text-[9px] h-4 hover:bg-secondary">PING</Badge>;
      case "PONG":
        return <Badge className="bg-primary/10 text-primary border-primary/20 text-[9px] h-4 hover:bg-primary/10">PONG</Badge>;
      case "RESUME":
        return <Badge className="bg-pink-50 text-pink-700 border-pink-200 text-[9px] h-4 hover:bg-pink-50">RESUME</Badge>;
      case "TOOL_ACK":
        return <Badge className="bg-teal-50 text-teal-700 border-teal-200 text-[9px] h-4 hover:bg-teal-50">TOOL_ACK</Badge>;
      case "USER_MESSAGE":
        return <Badge className="bg-blue-50 text-blue-700 border-blue-200 text-[9px] h-4 hover:bg-blue-50">USER_MSG</Badge>;
      case "ERROR":
        return <Badge variant="destructive" className="text-[9px] h-4">ERROR</Badge>;
      default:
        return <Badge variant="outline" className="text-[9px] h-4">EVENT</Badge>;
    }
  };

  const handleRowClick = (trace: TraceEvent) => {
    const { message } = trace;
    if (!("type" in message)) return;

    if (message.type === "TOKEN" && message.stream_id) {
      setSelectedTraceId(message.stream_id);
    } else if ((message.type === "TOOL_CALL" || message.type === "TOOL_RESULT") && message.call_id) {
      setSelectedTraceId(message.call_id);
    }
  };

  return (
    <div className="flex flex-col h-full overflow-hidden bg-card border-l border-border text-foreground w-80 min-w-80 shrink-0">
      {/* Header */}
      <div className="p-4 border-b border-border flex items-center gap-2 bg-card shrink-0">
        <Activity className="w-5 h-5 text-primary" />
        <h2 className="font-semibold text-sm tracking-wider uppercase">Protocol Trace</h2>
      </div>

      {/* Filters */}
      <div className="p-3 border-b border-border bg-card space-y-2 shrink-0">
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search payload..."
            className="pl-9 h-8 bg-background border-border text-xs text-foreground placeholder-muted-foreground focus-visible:ring-ring"
          />
        </div>
        <div className="flex flex-wrap gap-1">
          {["ALL", "TOKEN", "TOOL_CALL", "TOOL_RESULT", "CONTEXT_SNAPSHOT", "PING", "PONG"].map((type) => (
            <button
              key={type}
              onClick={() => setFilterType(type)}
              className={`px-2 py-0.5 rounded text-[9px] font-semibold border transition-all cursor-pointer ${
                filterType === type
                  ? "bg-primary border-primary text-primary-foreground shadow-sm"
                  : "bg-background border-border text-muted-foreground hover:text-foreground hover:bg-muted"
              }`}
            >
              {type === "CONTEXT_SNAPSHOT" ? "CONTEXT" : type}
            </button>
          ))}
        </div>
      </div>

      {/* Timeline List Container */}
      <div ref={parentRef} className="flex-1 min-h-0 overflow-auto bg-background relative">
        {filteredTraceEvents.length === 0 ? (
          <div className="text-center py-8 text-xs text-muted-foreground">No events match filter</div>
        ) : (
          <div
            style={{
              height: `${rowVirtualizer.getTotalSize()}px`,
              width: "100%",
              position: "relative",
            }}
          >
            {rowVirtualizer.getVirtualItems().map((virtualItem) => {
              const trace = filteredTraceEvents[virtualItem.index];
              const { message, id, timestamp, direction, isGrouped, groupedCount } = trace;
              const isToken = "type" in message && message.type === "TOKEN";
              const isTool = "type" in message && (message.type === "TOOL_CALL" || message.type === "TOOL_RESULT");
              const isHighlighted =
                "type" in message &&
                ((message.type === "TOKEN" && selectedTraceId === message.stream_id) ||
                  (isTool && selectedTraceId === (message as any).call_id));

              const isExpanded = expandedRows[id];
              const timeFormatted = format(timestamp, "HH:mm:ss.SSS");

              // Tool linkages - Indent TOOL_RESULT
              const isToolResult = "type" in message && message.type === "TOOL_RESULT";

              return (
                <div
                  key={virtualItem.key}
                  ref={rowVirtualizer.measureElement}
                  data-index={virtualItem.index}
                  style={{
                    position: "absolute",
                    top: 0,
                    left: 0,
                    width: "100%",
                    transform: `translateY(${virtualItem.start}px)`,
                  }}
                  className="p-1 px-3 select-text"
                >
                  <Card
                    onClick={() => handleRowClick(trace)}
                    className={`p-2 bg-card border-border cursor-pointer transition-all hover:bg-muted/30 text-xs shadow-sm ${
                      isHighlighted ? "border-primary bg-muted/20 ring-1 ring-ring/20" : ""
                    } ${isToolResult ? "ml-4 border-l-2 border-l-primary" : ""}`}
                  >
                    <div className="flex items-start gap-1 justify-between">
                      <div className="flex items-center gap-1.5 flex-1 min-w-0">
                        {isToken && isGrouped ? (
                          <button
                            onClick={(e) => toggleExpand(id, e)}
                            className="text-muted-foreground hover:text-foreground focus:outline-none shrink-0"
                          >
                            {isExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                          </button>
                        ) : (
                          <div className="w-3.5 shrink-0" />
                        )}
                        <div className="flex flex-col min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className={`text-[10px] font-bold shrink-0 ${
                              direction === "in" ? "text-emerald-600" : direction === "out" ? "text-sky-600" : "text-muted-foreground"
                            }`}>
                              {direction === "in" ? "←" : direction === "out" ? "→" : "•"}
                            </span>
                            {getEventBadge(message)}
                            {isToken && isGrouped && (
                              <Badge className="bg-sky-50 text-sky-700 border-sky-200 text-[9px] h-4 hover:bg-sky-50">
                                x{groupedCount}
                              </Badge>
                            )}
                          </div>
                          <span className="text-[8px] text-muted-foreground font-mono mt-0.5">
                            {timeFormatted}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Payload content */}
                    {"type" in message ? (
                      <div className="mt-1 pl-5 font-mono text-[9px] text-foreground overflow-y-auto max-h-40">
                        {message.type === "TOKEN" ? (
                          isGrouped && !isExpanded ? (
                            <div className="italic text-muted-foreground flex items-center gap-1 select-none">
                              <Eye className="w-3 h-3" /> Expand grouped tokens
                            </div>
                          ) : (
                            <div className="whitespace-pre-wrap bg-muted p-1.5 rounded border border-border text-foreground">
                              {message.text}
                            </div>
                          )
                        ) : (
                          <pre className="whitespace-pre-wrap bg-muted p-1.5 rounded border border-border overflow-x-auto text-[8px] text-foreground">
                            {JSON.stringify(
                              (() => {
                                const { type, seq, ...rest } = message as any;
                                return rest;
                              })(),
                              null,
                              2
                            )}
                          </pre>
                        )}
                      </div>
                    ) : (
                      <div className="mt-0.5 pl-5 text-[9px] text-muted-foreground italic font-medium">
                        {(message as any).info}
                      </div>
                    )}
                  </Card>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
export default TraceTimeline;
