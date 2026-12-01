import { createFileRoute, redirect } from "@tanstack/react-router";

// PharmaTrack has no public pages: the home address opens the app, and the sign-in gate
// sends signed-out visitors to /auth.
export const Route = createFileRoute("/")({
  beforeLoad: () => {
    throw redirect({ to: "/medicines" });
  },
});
