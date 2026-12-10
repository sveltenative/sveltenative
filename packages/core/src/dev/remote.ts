import { listen, state } from "./device.ts";
import { drive } from "./driver.ts";

state.drive = drive;
listen(() => {});
