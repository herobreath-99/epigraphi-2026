import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import type { EpigraphiAiContextType } from "@/lib/phase7Store";

export interface RegisteredAssistantContext {
  contextType: EpigraphiAiContextType;
  refId?: string | null;
  title?: string | null;
  site?: string | null;
  scriptType?: string | null;
  transcription?: string | null;
  translation?: string | null;
  extra?: Record<string, unknown> | null;
}

interface AssistantContextValue {
  pageContext: RegisteredAssistantContext | null;
  setPageContext: (ctx: RegisteredAssistantContext | null) => void;
}

const AssistantCtx = createContext<AssistantContextValue>({
  pageContext: null,
  setPageContext: () => undefined,
});

export function AssistantProvider({ children }: { children: ReactNode }) {
  const [pageContext, setPageContextState] = useState<RegisteredAssistantContext | null>(null);
  const setPageContext = useCallback((ctx: RegisteredAssistantContext | null) => {
    setPageContextState(ctx);
  }, []);
  return (
    <AssistantCtx.Provider value={{ pageContext, setPageContext }}>
      {children}
    </AssistantCtx.Provider>
  );
}

export function useAssistantContext() {
  return useContext(AssistantCtx);
}

export function useRegisterAssistantContext(ctx: RegisteredAssistantContext | null) {
  const { setPageContext } = useAssistantContext();
  useEffect(() => {
    setPageContext(ctx);
    return () => setPageContext(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx?.contextType, ctx?.refId, ctx?.title, ctx?.site, ctx?.transcription]);
}

export function detectRouteContextType(pathname: string): EpigraphiAiContextType {
  if (pathname.startsWith("/scanner") || pathname.startsWith("/enhance")) return "lab";
  if (pathname.startsWith("/results")) return "results";
  if (pathname.startsWith("/compare")) return "compare";
  if (pathname.startsWith("/map") || pathname.startsWith("/sites")) return "atlas";
  if (pathname.startsWith("/field-explorer")) return "field";
  if (pathname.startsWith("/passport")) return "passport";
  if (pathname.startsWith("/research")) return "research";
  if (pathname.startsWith("/community")) return "community";
  return "general";
}
