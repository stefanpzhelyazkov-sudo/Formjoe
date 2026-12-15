import { lazy, Suspense } from "react";

// FormJoe's UI is a client-side app (react-router inside). It renders in the browser only:
// the conversation, the staff app and the offer page all depend on browser state.
const App = lazy(() => import("../formjoe/App"));

export function SpaShell() {
  return (
    <Suspense fallback={<div className="min-h-screen" />}>
      <App />
    </Suspense>
  );
}
