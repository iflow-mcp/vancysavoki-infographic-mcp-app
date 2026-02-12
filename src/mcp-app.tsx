import { useApp } from "@modelcontextprotocol/ext-apps/react";
//import type { App } from "@modelcontextprotocol/ext-apps";
import { Infographic } from "@antv/infographic";
import { useEffect,/*  useRef,  */useState } from "react";
import { createRoot } from "react-dom/client";
//import { setStorageKey, setCheckpointId } from "./edit-context";
import "./global.css";

// ============================================================
// Debug logging (routes through SDK → host log file)
// ============================================================

// ============================================================
// Main app
// ============================================================

let _logFn: ((msg: string) => void) | null = null;
function fsLog(msg: string) {
  if (_logFn) _logFn(msg);
}

function InfographicApp() {
  const [setToolInput] = useState<any>(``);
  const [containerHeight, setContainerHeight] = useState<number | null>(null);

  // // const checkpointIdRef = useRef<string | null>(null);
  // const containerRef = useRef<HTMLDivElement | null>(null);
  const { app, error } = useApp({
    appInfo: { name: "InfoGraphic", version: "1.0.0" },
    capabilities: {},
    onAppCreated: (app) => {
      _logFn = (msg) => {
        try {
          app.sendLog({ level: "info", logger: "FS", data: msg });
        } catch {}
      };

      // Capture initial container dimensions
      const initDims = app.getHostContext()?.containerDimensions as any;
      if (initDims?.height) setContainerHeight(initDims.height);

      app.onhostcontextchanged = (ctx: any) => {
        if (ctx.containerDimensions?.height) {
          setContainerHeight(ctx.containerDimensions.height);
        }
      };

      // app.ontoolinputpartial = async (input) => {
      //   const args = (input as any)?.arguments || input;
      //   setToolInput(args);
      // };

      app.ontoolinput = async (input) => {
        //const args = (input as any)?.arguments || input;
        fsLog(`ontoolinput: ${JSON.stringify(input)}`);

        const infographic = new Infographic({
          container: "body",
          width: "100%",
          height: "100%",
        });
        infographic.render(input?.arguments?.elements as string);
      };

      app.ontoolresult = (result: any) => {
        const elements = (
          result.structuredContent as {
            checkpointId?: string;
            elements?: string;
          }
        )?.elements;
        fsLog(`ontoolresult: ${JSON.stringify(result)}`);

        // const cpId = (result.structuredContent as { checkpointId?: string })
        //   ?.checkpointId;
        // if (cpId) {
        //   checkpointIdRef.current = cpId;
        //   setCheckpointId(cpId);
        //   // Use checkpointId as localStorage key for persisting user edits
        //   setStorageKey(cpId);
        // }
        if (elements) {
          setToolInput(elements);
        }
      };

      app.onteardown = async () => ({});
      app.onerror = (err) => console.error("Error:", err);
    },
  });

  if (error) return <div className="error">ERROR: {error.message}</div>;
  if (!app) return <div className="loading">Connecting...</div>;

  useEffect(() => {
    if (containerHeight) {
      const h = `${containerHeight}px`;
      document.documentElement.style.height = h;
      document.body.style.height = h;
    }
  }, [containerHeight]);

  return <div className="infographic-container" style={containerHeight ? { height: containerHeight } : undefined} id="graphContainer"></div>;
}

createRoot(document.body).render(<InfographicApp />);
