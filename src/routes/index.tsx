import { useEffect } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Home } from "../formjoe/site/Home";

const title = "FormJoe: sell events without the endless emails";
const description =
  "Your clients see the halls, choose the menus, get the price and confirm the event on one link. For hotels and event venues. Free for 30 days.";
const url = "https://formjoe.com/";

// The public homepage. The app itself starts at /app; every other path is handled by $.tsx.
export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:url", content: url },
      { property: "og:image", content: `${url}og.jpg` },
      { name: "twitter:card", content: "summary_large_image" },
    ],
    links: [{ rel: "canonical", href: url }],
  }),
  component: HomeRoute,
});

function HomeRoute() {
  // A sign-in or email link that falls back to the site's root still has to reach the app.
  useEffect(() => {
    const { search, hash } = window.location;
    if (/(^|[#&])(access_token|error_description|type)=/.test(hash) || /[?&](code|error_description|token_hash)=/.test(search)) {
      window.location.replace(`/app${search}${hash}`);
    }
  }, []);
  return <Home />;
}
