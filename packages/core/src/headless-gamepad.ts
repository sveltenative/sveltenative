type Emit = (event: string, detail: unknown) => void;

export type HeadlessGamepad = {
  id?: string;
  isStandard?: boolean;
  axes?: Array<number>;
  buttons?: number;
  vibration?: "none" | "dual-rumble" | "trigger-rumble";
};

type Pad = {
  id: string;
  isStandard: boolean;
  axes: Array<number>;
  buttons: Array<{ value: number; pressed: boolean }>;
  vibration: "none" | "dual-rumble" | "trigger-rumble";
};

export class HeadlessGamepads {
  private readonly emit: Emit;
  private readonly pads: Array<Pad | null> = [
    null,
    null,
    null,
    null,
    null,
    null,
    null,
    null,
  ];

  isActive = false;

  readonly vibrations: Array<{
    index: number;
    strong: number;
    weak: number;
    leftTrigger: number;
    rightTrigger: number;
  }> = [];

  constructor(emit: Emit) {
    this.emit = emit;
  }

  private pad(index: number): Pad {
    const found = this.pads[index];
    if (found == null) throw new Error(`no gamepad is connected at ${index}`);
    return found;
  }

  connect(gamepad: HeadlessGamepad = {}): number {
    const index = this.pads.indexOf(null);
    if (index === -1) throw new Error("every gamepad slot is taken");
    this.pads[index] = {
      id: gamepad.id ?? "Headless Gamepad (STANDARD GAMEPAD)",
      isStandard: gamepad.isStandard ?? true,
      axes: gamepad.axes ?? [0, 0, 0, 0],
      buttons: Array.from({ length: gamepad.buttons ?? 17 }, () => ({
        value: 0,
        pressed: false,
      })),
      vibration: gamepad.vibration ?? "dual-rumble",
    };
    this.emit("changed", 0);
    return index;
  }

  disconnect(index: number): void {
    this.pad(index);
    this.pads[index] = null;
    this.emit("changed", 0);
  }

  press(index: number, button: number, value = 1): void {
    const pad = this.pad(index);
    pad.buttons[button] = { value, pressed: value > 30 / 255 };
    this.emit("changed", 0);
  }

  move(index: number, axis: number, value: number): void {
    this.pad(index).axes[axis] = value;
    this.emit("changed", 0);
  }

  stubs(): Record<string, (...args: Array<never>) => unknown> {
    return {
      activate: (isActive: boolean) => {
        this.isActive = isActive;
      },
      sample: () => {
        const samples: Array<Pad & { index: number }> = [];
        for (const [index, pad] of this.pads.entries())
          if (pad != null)
            samples.push({
              index,
              ...pad,
              axes: [...pad.axes],
              buttons: pad.buttons.map((button) => ({ ...button })),
            });
        return samples;
      },
      vibrate: (
        index: number,
        strong: number,
        weak: number,
        leftTrigger: number,
        rightTrigger: number,
      ) => {
        this.vibrations.push({
          index,
          strong,
          weak,
          leftTrigger,
          rightTrigger,
        });
      },
    };
  }
}
