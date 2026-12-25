import React, { useEffect, useRef } from "react"
import * as monaco from "monaco-editor"

// Configure local Vite-bundled Monaco workers (zero external CDN needed!)
import editorWorker from "monaco-editor/esm/vs/editor/editor.worker?worker"
import jsonWorker from "monaco-editor/esm/vs/language/json/json.worker?worker"
import cssWorker from "monaco-editor/esm/vs/language/css/css.worker?worker"
import htmlWorker from "monaco-editor/esm/vs/language/html/html.worker?worker"
import tsWorker from "monaco-editor/esm/vs/language/typescript/ts.worker?worker"

if (!(self as unknown as { MonacoEnvironment?: unknown }).MonacoEnvironment) {
  ;(self as unknown as { MonacoEnvironment: monaco.Environment }).MonacoEnvironment = {
    getWorker(_: unknown, label: string) {
      if (label === "json") return new jsonWorker()
      if (label === "css" || label === "scss" || label === "less") return new cssWorker()
      if (label === "html" || label === "handlebars" || label === "razor") return new htmlWorker()
      if (label === "typescript" || label === "javascript") return new tsWorker()
      return new editorWorker()
    },
  }
}

function detectLanguage(filePath: string): string {
  const ext = filePath.split(".").pop()?.toLowerCase() || ""
  const map: Record<string, string> = {
    ts: "typescript",
    tsx: "typescript",
    js: "javascript",
    jsx: "javascript",
    mjs: "javascript",
    cjs: "javascript",
    json: "json",
    html: "html",
    htm: "html",
    css: "css",
    scss: "scss",
    less: "less",
    md: "markdown",
    py: "python",
    rs: "rust",
    go: "go",
    sql: "sql",
    yml: "yaml",
    yaml: "yaml",
    xml: "xml",
    svg: "xml",
    sh: "shell",
    ps1: "powershell",
    java: "java",
    c: "c",
    cpp: "cpp",
    h: "cpp",
  }
  return map[ext] || "plaintext"
}

interface MonacoCodeEditorProps {
  filePath: string
  value: string
  theme: "dark" | "light"
  fontSize?: number
  onChange: (value: string) => void
  onSave?: () => void
  onCursorChange?: (line: number, column: number) => void
}

export function MonacoCodeEditor({
  filePath,
  value,
  theme,
  fontSize = 13,
  onChange,
  onSave,
  onCursorChange,
}: MonacoCodeEditorProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const editorRef = useRef<monaco.editor.IStandaloneCodeEditor | null>(null)
  const suppressChange = useRef(false)
  const onSaveRef = useRef(onSave)
  onSaveRef.current = onSave

  useEffect(() => {
    if (!containerRef.current) return

    const editor = monaco.editor.create(containerRef.current, {
      value,
      language: detectLanguage(filePath),
      theme: theme === "dark" ? "vs-dark" : "vs",
      automaticLayout: true,
      fontSize,
      fontFamily: "'JetBrains Mono', 'Cascadia Code', Consolas, monospace",
      minimap: { enabled: false },
      scrollBeyondLastLine: false,
      smoothScrolling: true,
      cursorBlinking: "smooth",
      bracketPairColorization: { enabled: true },
      formatOnPaste: true,
      tabSize: 2,
      lineNumbersMinChars: 3,
      padding: { top: 10, bottom: 10 },
    })

    editorRef.current = editor

    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyS, () => {
      onSaveRef.current?.()
    })

    editor.onDidChangeModelContent(() => {
      if (suppressChange.current) return
      onChange(editor.getValue())
    })

    editor.onDidChangeCursorPosition((e) => {
      onCursorChange?.(e.position.lineNumber, e.position.column)
    })

    return () => {
      editor.dispose()
      editorRef.current = null
    }
    // Recreate only when mounting container; model updates happen below
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Sync theme & fontSize
  useEffect(() => {
    monaco.editor.setTheme(theme === "dark" ? "vs-dark" : "vs")
    editorRef.current?.updateOptions({ fontSize })
  }, [theme, fontSize])

  // Sync language & external file switches without resetting undo unnecessarily
  useEffect(() => {
    const editor = editorRef.current
    if (!editor) return
    const model = editor.getModel()
    if (!model) return
    const lang = detectLanguage(filePath)
    if (model.getLanguageId() !== lang) {
      monaco.editor.setModelLanguage(model, lang)
    }
    if (model.getValue() !== value) {
      suppressChange.current = true
      editor.setValue(value)
      suppressChange.current = false
    }
  }, [filePath, value])

  return <div ref={containerRef} className="fc-monaco-host" />
}

export default MonacoCodeEditor
