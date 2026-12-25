import React, { useState } from "react"
import type { FileTreeNode } from "../types"
import { IconFile, IconFolder } from "./Icons"

interface FileTreeProps {
  nodes: FileTreeNode[]
  activePath: string | null
  onSelectFile: (relPath: string) => void
  depth?: number
}

export function FileTree({ nodes, activePath, onSelectFile, depth = 0 }: FileTreeProps) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({ src: true, assets: true })

  return (
    <div>
      {nodes.map((node) => {
        if (node.type === "dir") {
          const isOpen = Boolean(expanded[node.relativePath])
          return (
            <div key={node.relativePath}>
              <button
                type="button"
                className="fc-tree-item"
                style={{ paddingLeft: 8 + depth * 12 }}
                onClick={() =>
                  setExpanded((prev) => ({ ...prev, [node.relativePath]: !prev[node.relativePath] }))
                }
              >
                <span style={{ width: 10, fontSize: 10 }}>{isOpen ? "▾" : "▸"}</span>
                <IconFolder size={14} />
                <span>{node.name}</span>
              </button>
              {isOpen && node.children && (
                <FileTree
                  nodes={node.children}
                  activePath={activePath}
                  onSelectFile={onSelectFile}
                  depth={depth + 1}
                />
              )}
            </div>
          )
        }
        return (
          <button
            key={node.relativePath}
            type="button"
            className={`fc-tree-item ${activePath === node.relativePath ? "fc-tree-item--active" : ""}`}
            style={{ paddingLeft: 20 + depth * 12 }}
            onClick={() => onSelectFile(node.relativePath)}
            title={node.relativePath}
          >
            <IconFile size={13} />
            <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{node.name}</span>
          </button>
        )
      })}
    </div>
  )
}
