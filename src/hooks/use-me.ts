import { useSuspenseQuery } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";
import { meQuery } from "@/lib/queries";

const authenticated = getRouteApi("/_authenticated");

/** The signed-in staff member, for screens under the sign-in gate. */
export function useMe() {
  const { user } = authenticated.useRouteContext();
  return useSuspenseQuery(meQuery(user.id, user.email)).data;
}
