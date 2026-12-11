type Emit = (event: string, detail: unknown) => void;

export type HeadlessPosition = {
  latitude: number;
  longitude: number;
  altitude?: number | null;
  accuracy?: number;
  altitudeAccuracy?: number | null;
  heading?: number | null;
  speed?: number | null;
  timestamp?: number;
};

export class HeadlessGeolocation {
  private readonly emit: Emit;

  position: HeadlessPosition | null = null;

  isRunning = false;

  isHighAccuracy = false;

  constructor(emit: Emit) {
    this.emit = emit;
  }

  private report(): void {
    if (this.position == null) return;
    this.emit("positioned", {
      altitude: null,
      accuracy: 20,
      altitudeAccuracy: null,
      heading: null,
      speed: null,
      timestamp: Date.now(),
      ...this.position,
    });
  }

  move(position: HeadlessPosition): void {
    this.position = position;
    if (this.isRunning) this.report();
  }

  fail(message: string, isDenied = false): void {
    if (this.isRunning) this.emit("failed", { isDenied, message });
  }

  stubs(): Record<string, (...args: Array<never>) => unknown> {
    return {
      start: (isHighAccuracy: boolean) => {
        const wasRunning = this.isRunning;
        this.isRunning = true;
        this.isHighAccuracy = isHighAccuracy;
        if (!wasRunning)
          setTimeout(() => {
            if (this.isRunning) this.report();
          }, 0);
      },
      stop: () => {
        this.isRunning = false;
      },
    };
  }
}
