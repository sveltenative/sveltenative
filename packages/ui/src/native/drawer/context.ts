import { createContext } from "svelte";

export type DrawerState = {
  readonly snapPoints: Array<number | string> | undefined;
  activeSnapPoint: number | string | null;
  readonly dismissible: boolean;
  readonly modal: boolean;
  readonly fadeFromIndex: number | undefined;
  overlay: HTMLElement | null;
};

export const [getDrawer, setDrawer] = createContext<DrawerState>();
