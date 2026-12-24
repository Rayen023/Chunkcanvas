import { useSyncExternalStore } from "react";
import { isLocalHost } from "./hosts";

const subscribe = () => () => {};

export function useIsLocalMode(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => isLocalHost(window.location.hostname),
    () => true,
  );
}
