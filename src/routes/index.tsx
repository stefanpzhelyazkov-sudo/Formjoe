import { createFileRoute } from "@tanstack/react-router";
import { SpaShell } from "./-spa";

export const Route = createFileRoute("/")({
  ssr: false,
  component: SpaShell,
});
