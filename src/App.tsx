import React, { useRef, useEffect, useState } from "react"
import { Container, Sidebar, Main, Inspector, BottomPanel, CommandPalette } from "./main.css"

export default function App() {
  const editorRef = useRef(null)
  const [code, setCode] = useState(`// Welcome to FOXCODE
// Your AI-powered development environment

// Start by selecting a project or creating a new task
const foxcode = {
  providers: [],
  currentProvider: null,
  autonomyMode: "manual" as const,
  
  // Execute a development task
  async executeTask(task: string) {
    // TODO: Agent runtime execution
    return "Task execution framework ready"
  }
`)
  
  const [output, setOutput] = useState<string>("")
  
  useEffect(() => {
    // Initialize Monaco Editor after mount
    const setupMonaco = () => {
      if (window.monaco) {
        const editor = window.monaco.editor.create(editorRef.current, {
          value: code,
          language: "typescript",
          theme: "vs-dark",
          automaticLayout: true,
          fontSize: 14,
          glyphMarginHoverColor: "#ffffff",
          overviewRulerBorder: false,
          scrollBeyondLastLine: false,
          parameterHints: {
            enabled: true,
            typeParameterHints: true,
            parameterHints: {
              enabled: true,
              align: "right",
            },
          },
          sneakernames: {
            left: true,
            right: true,
          },
        })
        
        // Fit to container
        setTimeout(() => editor.layout(), 100)
        
        // Handle model changes
        editor.onDidChangeModelContent((e) => {
          setCode(editor.getValue())
        })
      }
    }
    
    if (window.monaco) {
      setupMonaco()
    } else {
      // Load monaco editor
      const script = document.createElement("script")
      script.src = "https://cdn.jsdelivr.net/npm/monaco-editor@0.50.0/min/monaco.min.js"
      script.onload = () => {
        // Load languages
        import("monaco-editor/min/esm/vs/language/json/json.worker.web").then(() => {
          import("monaco-editor/min/esm/vs/language/html/html.worker.web").then(() => {
            import("monaco-editor/min/esm/vs/language/css/css.worker.web").then(() => {
              import("monaco-editor/min/esm/vs/language/javascript/javascript.worker.web").then(() => {
                import("monaco-editor/min/esm/vs/language/typescript/typescript.worker.web").then(() => {
                  setupMonaco()
                })
              })
            })
          })
        })
      }
      document.head.appendChild(script)
    }
    
    return () => {
      // Cleanup
      if (editorRef.current) {
        window.monaco.editor.dispose(editorRef.current as any)
      }
    }
  }, [code])
  
  const handleExecute = async () => {
    setOutput("Executing task...")
    // TODO: Send to agent runtime
    setOutput("Task analysis complete")
  }
  
  return (
    <Container>
      <Sidebar>
        <div className="Sidebar-item active" data-section="editor">Editor</div>
        <div className="Sidebar-item" data-section="agent">Agent</div>
        <div className="Sidebar-item" data-section="extensions">Extensions</div>
        <div className="Sidebar-item" data-section="settings">Settings</div>
      </Sidebar>
      <Main>
        <Inspector>
          <h3>Task Status</h3>
          <div id="task-status">Ready</div>
          <div id="output-panel">{output}</div>
        </Inspector>
        <div className="MainContent">
          <div className="CommandPalette">
            <input 
              type="text" 
              className="CommandPalette-input" 
              placeholder="Ctrl+K • Enter task or command" 
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  handleExecute()
                }
              }}
            />
          </div>
          <div ref={editorRef} style={{ height: 'calc(100vh - 200px)' }}></div>
        </div>
        <BottomPanel>
          <div className="BottomPanel-tab active">Output</div>
          <div className="BottomPanel-tab">Errors</div>
          <div className="BottomPanel-tab">Debug</div>
        </BottomPanel>
      </Main>
    </Container>
  )
}