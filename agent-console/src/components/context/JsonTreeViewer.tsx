"use client";

import React, { useState } from "react";
import { DiffNode, DiffType } from "../../lib/utils/jsonDiff";
import { ChevronDown, ChevronRight } from "lucide-react";

interface TreeNodeProps {
  name: string;
  node: DiffNode;
  depth: number;
}

const TreeNode: React.FC<TreeNodeProps> = ({ name, node, depth }) => {
  // Collapse by default nodes deeper than 2 levels to prevent main thread freezing on huge payloads
  const [isOpen, setIsOpen] = useState(depth < 2);

  const hasChildren = node.children && Object.keys(node.children).length > 0;

  const colorMap: Record<DiffType, string> = {
    added: "bg-emerald-50 text-emerald-700 border border-emerald-200 px-1 rounded font-bold",
    removed: "bg-rose-50 text-rose-700 line-through border border-rose-200 px-1 rounded",
    modified: "bg-amber-50 text-amber-700 border border-amber-200 px-1 rounded",
    unchanged: "text-foreground",
  };

  const renderValue = () => {
    if (node.type === "modified") {
      return (
        <span className="text-muted-foreground font-mono text-[10px] ml-1 flex flex-wrap gap-1 items-center">
          <span className="text-rose-700 line-through bg-rose-50 px-1 py-0.5 rounded border border-rose-200">
            {JSON.stringify(node.oldValue)}
          </span>
          <span className="text-muted-foreground font-bold">→</span>
          <span className="text-emerald-700 font-bold bg-emerald-50 px-1 py-0.5 rounded border border-emerald-200">
            {JSON.stringify(node.value)}
          </span>
        </span>
      );
    }

    if (node.children) {
      return (
        <span className="text-muted-foreground text-[9px] ml-1 font-semibold uppercase tracking-wider font-sans">
          {node.isArray ? `Array[${Object.keys(node.children).length}]` : `Object`}
        </span>
      );
    }

    return (
      <span className="text-foreground font-mono text-[10px] ml-1 bg-muted px-1 py-0.5 rounded border border-border">
        {JSON.stringify(node.value)}
      </span>
    );
  };

  return (
    <div className="pl-3 py-0.5 border-l border-border select-text">
      <div
        className={`flex items-center gap-1 cursor-pointer hover:bg-muted py-0.5 rounded px-1 -ml-3 transition-colors ${
          node.type !== "unchanged" ? "bg-muted/30" : ""
        }`}
        onClick={() => hasChildren && setIsOpen(!isOpen)}
      >
        {hasChildren ? (
          isOpen ? (
            <ChevronDown className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
          ) : (
            <ChevronRight className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
          )
        ) : (
          <div className="w-3.5 h-3.5 shrink-0" />
        )}

        <span className={`font-mono text-xs ${colorMap[node.type]}`}>
          {name}
        </span>
        <span className="text-muted-foreground font-mono text-xs">:</span>
        {renderValue()}
      </div>

      {hasChildren && isOpen && node.children && (
        <div className="mt-0.5 space-y-0.5">
          {Object.entries(node.children).map(([childKey, childNode]) => (
            <TreeNode
              key={childKey}
              name={childKey}
              node={childNode}
              depth={depth + 1}
            />
          ))}
        </div>
      )}
    </div>
  );
};

interface JsonTreeViewerProps {
  diffTree: DiffNode;
}

export function JsonTreeViewer({ diffTree }: JsonTreeViewerProps) {
  if (!diffTree.children) {
    return <div className="text-muted-foreground italic text-xs p-2">Empty context object.</div>;
  }

  return (
    <div className="space-y-1">
      {Object.entries(diffTree.children).map(([key, node]) => (
        <TreeNode key={key} name={key} node={node} depth={0} />
      ))}
    </div>
  );
}
export default JsonTreeViewer;
