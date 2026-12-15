import { createFileRoute } from "@tanstack/react-router";
import { SpaShell } from "./-spa";

// Every path that isn't a server route belongs to the FormJoe app (react-router decides).
export const Route = createFileRoute("/$")({
  ssr: false,
  component: SpaShell,
});
