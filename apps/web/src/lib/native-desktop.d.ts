import type {
  ComputerAction,
  NativeDesktopStatus,
  NativeScreenFrame,
  NativeScreenSource,
} from "@opencrew/contracts";

declare global {
  interface Window {
    openCrewDesktop?: {
      status(): Promise<NativeDesktopStatus>;
      listScreens(): Promise<NativeScreenSource[]>;
      capture(sourceId?: string): Promise<NativeScreenFrame>;
      performAction(
        action: ComputerAction,
        sourceId: string,
        frameSize: { width: number; height: number },
      ): Promise<{ dispatched: true; verified: false }>;
      toggleCopilotOverlay(): Promise<void>;
    };
  }
}

export {};
