"use client";

import React, { useMemo, useState, useEffect } from "react";
import { useAppStore } from "../../lib/store/appStore";
import { computeDiff } from "../../lib/utils/jsonDiff";
import { JsonTreeViewer } from "./JsonTreeViewer";
import { ScrollArea } from "../ui/scroll-area";
import { Button } from "../ui/button";
import { History, Layers, Info, Layers3 } from "lucide-react";

export function ContextInspector() {
  const { contextSnapshots } = useAppStore();
  const [activeContextId, setActiveContextId] = useState<string | null>(null);
  const [scrubberIndex, setScrubberIndex] = useState<number>(0);

  const contextIds = useMemo(() => Object.keys(contextSnapshots), [contextSnapshots]);

  // Automatically select the latest context ID when snapshots arrive
  useEffect(() => {
    if (contextIds.length > 0) {
      if (!activeContextId || !contextSnapshots[activeContextId]) {
        const latestId = contextIds[contextIds.length - 1];
        setActiveContextId(latestId);
        setScrubberIndex(contextSnapshots[latestId].length - 1);
      }
    }
  }, [contextIds, activeContextId, contextSnapshots]);

  const handleContextChange = (id: string) => {
    setActiveContextId(id);
    setScrubberIndex(contextSnapshots[id].length - 1);
  };

  const activeSnapshots = activeContextId ? contextSnapshots[activeContextId] : [];
  const currentSnapshot = activeSnapshots[scrubberIndex];
  const previousSnapshot = scrubberIndex > 0 ? activeSnapshots[scrubberIndex - 1] : null;

  // Compute the diff tree
  const diffTree = useMemo(() => {
    if (!currentSnapshot) return null;
    if (!previousSnapshot) {
      // First snapshot, everything is "added" compared to empty object
      return computeDiff({}, currentSnapshot);
    }
    return computeDiff(previousSnapshot, currentSnapshot);
  }, [currentSnapshot, previousSnapshot]);

  return (
    <div className="flex flex-col h-full overflow-hidden bg-card text-foreground w-80 min-w-80 shrink-0 border-r border-border">
      {/* Header */}
      <div className="p-4 border-b border-border flex items-center gap-2 bg-card shrink-0">
        <Layers className="w-5 h-5 text-primary" />
        <h2 className="font-semibold text-sm tracking-wider uppercase">Context Inspector</h2>
      </div>

      {contextIds.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center text-muted-foreground gap-2 select-none">
          <Info className="w-8 h-8 opacity-25" />
          <p className="text-xs">No context snapshots loaded yet.</p>
        </div>
      ) : (
        <div className="flex-1 flex flex-col overflow-hidden">
          {/* Context ID List */}
          <div className="p-3 border-b border-border space-y-2 shrink-0 bg-muted/20">
            <div className="text-[9px] text-muted-foreground font-bold uppercase tracking-wider flex items-center gap-1 select-none">
              <Layers3 className="w-3.5 h-3.5" /> Working Contexts
            </div>
            <div className="flex flex-wrap gap-1">
              {contextIds.map((id) => (
                <button
                  key={id}
                  onClick={() => handleContextChange(id)}
                  className={`px-2 py-0.5 rounded text-[10px] font-mono font-medium border transition-colors cursor-pointer ${
                    activeContextId === id
                      ? "bg-primary border-primary text-primary-foreground shadow-sm"
                      : "bg-background border-border text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {id.substring(0, 10)}...
                </button>
              ))}
            </div>
          </div>

          {/* History Scrubber Slider */}
          {activeSnapshots.length > 1 && (
            <div className="p-3 border-b border-border bg-card shrink-0 space-y-2">
              <div className="flex justify-between items-center text-[10px] text-muted-foreground select-none">
                <span className="flex items-center gap-1 font-bold uppercase tracking-wider">
                  <History className="w-3.5 h-3.5 text-primary" /> Memory Scrubber
                </span>
                <span className="font-mono bg-background border border-border px-1.5 py-0.5 rounded text-primary font-bold">
                  {scrubberIndex + 1} / {activeSnapshots.length}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="icon"
                  className="h-7 w-7 border-border hover:bg-muted text-foreground bg-card cursor-pointer"
                  onClick={() => setScrubberIndex(Math.max(0, scrubberIndex - 1))}
                  disabled={scrubberIndex === 0}
                >
                  &lt;
                </Button>
                <input
                  type="range"
                  min="0"
                  max={activeSnapshots.length - 1}
                  value={scrubberIndex}
                  onChange={(e) => setScrubberIndex(parseInt(e.target.value))}
                  className="flex-1 accent-primary cursor-pointer h-1 bg-muted rounded"
                />
                <Button
                  variant="outline"
                  size="icon"
                  className="h-7 w-7 border-border hover:bg-muted text-foreground bg-card cursor-pointer"
                  onClick={() => setScrubberIndex(Math.min(activeSnapshots.length - 1, scrubberIndex + 1))}
                  disabled={scrubberIndex === activeSnapshots.length - 1}
                >
                  &gt;
                </Button>
              </div>
            </div>
          )}

          {/* Diff Tree View Scroll */}
          <ScrollArea className="flex-1 min-h-0 p-4 bg-background">
            {diffTree ? (
              <div className="pb-6">
                <JsonTreeViewer diffTree={diffTree} />
              </div>
            ) : (
              <div className="text-center py-8 text-xs text-muted-foreground italic select-none">
                Diff tree loading...
              </div>
            )}
          </ScrollArea>
        </div>
      )}
    </div>
  );
}
export default ContextInspector;
