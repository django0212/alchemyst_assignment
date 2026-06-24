"use client";

import React from "react";
import { Card, CardContent, CardHeader, CardTitle } from "../ui/card";
import { Badge } from "../ui/badge";
import { Cpu, RefreshCw, CheckCircle2 } from "lucide-react";

interface ToolCallCardProps {
  toolName: string;
  args: unknown;
  result?: unknown;
  status: "pending" | "resolved";
  callId: string;
}

export function ToolCallCard({ toolName, args, result, status }: ToolCallCardProps) {
  return (
    <Card className="w-full max-w-xl bg-card border-border text-foreground overflow-hidden shadow-sm my-2 select-text">
      <CardHeader className="bg-muted/30 p-3 flex flex-row items-center justify-between border-b border-border">
        <div className="flex items-center gap-2">
          <Cpu className="w-4 h-4 text-primary" />
          <CardTitle className="text-xs font-semibold text-primary font-mono">
            {toolName}()
          </CardTitle>
        </div>
        {status === "pending" ? (
          <Badge className="bg-amber-50 text-amber-700 border-amber-200 animate-pulse flex gap-1 items-center text-[10px] hover:bg-amber-50">
            <RefreshCw className="w-3 h-3 animate-spin" /> Pending execution
          </Badge>
        ) : (
          <Badge className="bg-emerald-50 text-emerald-700 border-emerald-200 flex gap-1 items-center text-[10px] hover:bg-emerald-50">
            <CheckCircle2 className="w-3 h-3" /> Resolved
          </Badge>
        )}
      </CardHeader>
      <CardContent className="p-3 space-y-3 font-mono text-[10px]">
        <div>
          <div className="text-muted-foreground mb-1 font-sans text-[10px] font-semibold uppercase tracking-wider">
            Arguments
          </div>
          <pre className="p-2 bg-muted rounded border border-border overflow-x-auto text-foreground max-h-40">
            {JSON.stringify(args, null, 2)}
          </pre>
        </div>
        {result !== undefined && (
          <div>
            <div className="text-muted-foreground mb-1 font-sans text-[10px] font-semibold uppercase tracking-wider">
              Result
            </div>
            <pre className="p-2 bg-muted rounded border border-border overflow-x-auto text-foreground max-h-40">
              {JSON.stringify(result, null, 2)}
            </pre>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
