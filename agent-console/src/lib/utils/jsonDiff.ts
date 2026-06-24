export type DiffType = "added" | "removed" | "modified" | "unchanged";

export interface DiffNode {
  type: DiffType;
  value?: unknown;
  oldValue?: unknown; // For modified nodes
  children?: Record<string, DiffNode>;
  isArray?: boolean;
}

// Helper to recursively mark all children as added/removed
export function markAll(val: unknown, type: "added" | "removed"): DiffNode {
  if (val === null || val === undefined) {
    return { type, value: val };
  }

  if (Array.isArray(val)) {
    const children: Record<string, DiffNode> = {};
    val.forEach((item, index) => {
      children[index.toString()] = markAll(item, type);
    });
    return { type, children, isArray: true };
  }

  if (typeof val === "object") {
    const children: Record<string, DiffNode> = {};
    const obj = val as Record<string, unknown>;
    for (const key in obj) {
      if (Object.prototype.hasOwnProperty.call(obj, key)) {
        children[key] = markAll(obj[key], type);
      }
    }
    return { type, children };
  }

  return { type, value: val };
}

export function computeDiff(prev: unknown, curr: unknown): DiffNode {
  // If both are equal primitives
  if (prev === curr) {
    return { type: "unchanged", value: curr };
  }

  // If one is null/undefined or types don't match, or they are primitives
  if (
    prev === null ||
    curr === null ||
    prev === undefined ||
    curr === undefined ||
    typeof prev !== typeof curr ||
    Array.isArray(prev) !== Array.isArray(curr)
  ) {
    return { type: "modified", oldValue: prev, value: curr };
  }

  // If both are arrays
  if (Array.isArray(prev) && Array.isArray(curr)) {
    const children: Record<string, DiffNode> = {};
    const maxLen = Math.max(prev.length, curr.length);
    let allUnchanged = true;

    for (let i = 0; i < maxLen; i++) {
      if (i >= prev.length) {
        children[i.toString()] = markAll(curr[i], "added");
        allUnchanged = false;
      } else if (i >= curr.length) {
        children[i.toString()] = markAll(prev[i], "removed");
        allUnchanged = false;
      } else {
        const itemDiff = computeDiff(prev[i], curr[i]);
        children[i.toString()] = itemDiff;
        if (itemDiff.type !== "unchanged") allUnchanged = false;
      }
    }

    return {
      type: allUnchanged ? "unchanged" : "modified",
      children,
      isArray: true,
    };
  }

  // If both are objects
  if (typeof prev === "object" && typeof curr === "object") {
    const children: Record<string, DiffNode> = {};
    const prevObj = prev as Record<string, unknown>;
    const currObj = curr as Record<string, unknown>;
    
    const prevKeys = Object.keys(prevObj);
    const currKeys = Object.keys(currObj);
    const allKeys = Array.from(new Set([...prevKeys, ...currKeys]));
    let allUnchanged = true;

    for (const key of allKeys) {
      const hasPrev = Object.prototype.hasOwnProperty.call(prevObj, key);
      const hasCurr = Object.prototype.hasOwnProperty.call(currObj, key);

      if (hasPrev && !hasCurr) {
        children[key] = markAll(prevObj[key], "removed");
        allUnchanged = false;
      } else if (!hasPrev && hasCurr) {
        children[key] = markAll(currObj[key], "added");
        allUnchanged = false;
      } else {
        const valDiff = computeDiff(prevObj[key], currObj[key]);
        children[key] = valDiff;
        if (valDiff.type !== "unchanged") allUnchanged = false;
      }
    }

    return {
      type: allUnchanged ? "unchanged" : "modified",
      children,
    };
  }

  // Fallback (different primitives)
  return { type: "modified", oldValue: prev, value: curr };
}
export default computeDiff;
