import { execFile as execFileCallback } from "node:child_process";
import { existsSync } from "node:fs";
import { delimiter, isAbsolute, join } from "node:path";
import { promisify } from "node:util";
import type {
  ComputerAction,
  NativeDesktopStatus,
  NativeScreenFrame,
  NativeScreenSource,
} from "@opencrew/contracts";
import { parseComputerAction } from "@opencrew/core/copilot/actions";

const execFile = promisify(execFileCallback);
const MAX_CAPTURE_EDGE = 1_280;

type PermissionStatus = "not-determined" | "granted" | "denied" | "restricted" | "unknown" | "not-required";

interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface DisplayLike {
  id: number;
  bounds: Bounds;
  scaleFactor: number;
}

interface NativeImageLike {
  toJPEG(quality: number): Buffer;
  getSize(): { width: number; height: number };
}

interface ScreenSourceLike {
  id: string;
  display_id: string;
  name: string;
  thumbnail: NativeImageLike;
}

export interface DesktopCaptureHost {
  getSources(options: { types: ["screen"]; thumbnailSize: { width: number; height: number }; fetchWindowIcons: false }): Promise<ScreenSourceLike[]>;
  getAllDisplays(): DisplayLike[];
  getPrimaryDisplay(): DisplayLike;
  getScreenPermission(): PermissionStatus;
}

export interface MappedDesktopPoint {
  x: number;
  y: number;
}

export function mapFramePoint(
  point: { x: number; y: number },
  frame: { width: number; height: number },
  display: Bounds,
): MappedDesktopPoint {
  if (!Number.isFinite(frame.width) || !Number.isFinite(frame.height) || frame.width < 1 || frame.height < 1) {
    throw new Error("Screen frame dimensions are invalid");
  }
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y) || point.x < 0 || point.y < 0 || point.x >= frame.width || point.y >= frame.height) {
    throw new Error("Screen action is outside the captured frame");
  }
  return {
    x: Math.round(display.x + point.x * display.width / frame.width),
    y: Math.round(display.y + point.y * display.height / frame.height),
  };
}

export function linuxInputCommand(action: ComputerAction, point?: MappedDesktopPoint): { command: string; args: string[] } {
  if (action.type === "click" || action.type === "doubleClick") {
    if (!point) throw new Error("Click requires a mapped screen position");
    const args = ["mousemove", "--sync", String(point.x), String(point.y), "click"];
    if (action.type === "doubleClick") args.push("--repeat", "2", "--delay", "100");
    args.push("1");
    return { command: "xdotool", args };
  }
  if (action.type === "scroll") {
    if (!point) throw new Error("Scroll requires a mapped screen position");
    const button = action.deltaY < 0 ? "4" : "5";
    const repeat = Math.max(1, Math.min(10, Math.round(Math.abs(action.deltaY) / 120)));
    return { command: "xdotool", args: ["mousemove", "--sync", String(point.x), String(point.y), "click", "--repeat", String(repeat), "--delay", "35", button] };
  }
  if (action.type === "typeText") return { command: "xdotool", args: ["type", "--clearmodifiers", "--delay", "1", "--", action.text] };
  return { command: "xdotool", args: ["key", "--clearmodifiers", xdotoolKey(action.key)] };
}

export function findExecutable(command: string, pathValue = process.env.PATH ?? ""): string | undefined {
  const extensions = process.platform === "win32" ? ["", ".exe", ".cmd", ".bat"] : [""];
  for (const segment of pathValue.split(delimiter)) {
    if (!segment) continue;
    for (const extension of extensions) {
      const candidate = join(segment, `${command}${extension}`);
      if (isAbsolute(candidate) && existsSync(candidate)) return candidate;
    }
  }
  return undefined;
}

export class NativeDesktopController {
  constructor(
    private readonly host: DesktopCaptureHost,
    private readonly platform = process.platform,
    private readonly env: NodeJS.ProcessEnv = process.env,
    private readonly runInput = runNativeInput,
  ) {}

  async status(): Promise<NativeDesktopStatus> {
    const permission = this.host.getScreenPermission();
    const capture = permission === "denied" || permission === "restricted"
      ? "permission-required"
      : "available";
    const input = this.#inputBackend();
    const details: string[] = [];
    if (permission === "denied" || permission === "restricted") {
      details.push("Grant Screen Recording permission to OpenCrew in your operating-system privacy settings.");
    }
    if (this.platform === "darwin") {
      details.push("macOS may also require Accessibility permission before it accepts input events.");
    }
    if (!input.available && input.detail) details.push(input.detail);
    return {
      platform: this.platform,
      capture,
      screenPermission: permission,
      inputAvailable: input.available,
      inputBackend: input.label,
      detail: details.length ? details.join(" ") : undefined,
    };
  }

  async listScreens(): Promise<NativeScreenSource[]> {
    const sources = await this.#sources();
    return sources.map(({ id, display_id, name }) => ({
      id,
      displayId: display_id,
      name: name || `Display ${display_id || "screen"}`,
    }));
  }

  async capture(sourceId?: string): Promise<NativeScreenFrame> {
    const sources = await this.#sources();
    const primaryId = String(this.host.getPrimaryDisplay().id);
    const selected = (sourceId ? sources.find((source) => source.id === sourceId) : undefined)
      ?? sources.find((source) => source.display_id === primaryId)
      ?? sources[0];
    if (!selected) throw new Error("No native screen source is available. Check the desktop capture permission and display session.");
    const size = selected.thumbnail.getSize();
    const jpeg = selected.thumbnail.toJPEG(72);
    if (jpeg.length === 0) throw new Error("Electron returned an empty screen frame");
    return {
      id: selected.id,
      displayId: selected.display_id,
      name: selected.name || "Desktop screen",
      dataUrl: `data:image/jpeg;base64,${jpeg.toString("base64")}`,
      width: size.width,
      height: size.height,
      capturedAt: new Date().toISOString(),
    };
  }

  async performAction(
    rawAction: unknown,
    targetId: string,
    frameSize: { width: number; height: number },
  ): Promise<{ dispatched: true; verified: false }> {
    const action = parseComputerAction(rawAction, frameSize);
    const sources = await this.#sources();
    const source = sources.find((candidate) => candidate.id === targetId);
    if (!source) throw new Error("The target screen is no longer available; capture a fresh frame first.");
    const display = this.host.getAllDisplays().find((candidate) => String(candidate.id) === source.display_id);
    if (!display) throw new Error("Could not map the captured screen to a desktop display");
    const input = this.#inputBackend();
    if (!input.available) throw new Error(input.detail ?? `${input.label} is unavailable`);

    const point = "x" in action
      ? mapFramePoint(action, frameSize, display.bounds)
      : undefined;
    const scale = this.platform === "darwin" ? 1 : display.scaleFactor || 1;
    const physicalPoint = point ? { x: Math.round(point.x * scale), y: Math.round(point.y * scale) } : undefined;
    await this.runInput(action, physicalPoint, this.platform, input.command);
    // Dispatch acknowledgement is not semantic verification; the user may share a new frame.
    return { dispatched: true, verified: false };
  }

  async #sources(): Promise<ScreenSourceLike[]> {
    const sources = await this.host.getSources({
      types: ["screen"],
      thumbnailSize: { width: MAX_CAPTURE_EDGE, height: 720 },
      fetchWindowIcons: false,
    });
    return sources.filter((source) => source.id && source.thumbnail);
  }

  #inputBackend(): { available: boolean; label: string; command?: string; detail?: string } {
    if (this.platform === "win32") {
      const command = findExecutable("powershell.exe", this.env.PATH) ?? findExecutable("pwsh.exe", this.env.PATH) ?? findExecutable("pwsh", this.env.PATH);
      return command
        ? { available: true, label: "Windows SendInput (PowerShell)", command }
        : { available: false, label: "Windows input unavailable", detail: "PowerShell was not found on PATH." };
    }
    if (this.platform === "darwin") {
      const command = findExecutable("swift", this.env.PATH) ?? "/usr/bin/swift";
      return existsSync(command)
        ? { available: true, label: "macOS CoreGraphics (Accessibility permission may be required)", command }
        : { available: false, label: "macOS input unavailable", detail: "Swift is unavailable; install the Xcode Command Line Tools to enable the CoreGraphics input helper." };
    }
    if (this.platform === "linux") {
      if (this.env.WAYLAND_DISPLAY || this.env.XDG_SESSION_TYPE === "wayland") {
        return { available: false, label: "Wayland capture only", detail: "Native input is not enabled on Wayland; use an X11 desktop session for xdotool input." };
      }
      const command = findExecutable("xdotool", this.env.PATH);
      if (!this.env.DISPLAY) {
        return { available: false, label: "X11 input unavailable", detail: "No X11 DISPLAY is available in this process." };
      }
      return command
        ? { available: true, label: "X11 input (xdotool)", command }
        : { available: false, label: "X11 input unavailable", detail: "Install xdotool and make sure this app is running in an X11 session." };
    }
    return { available: false, label: "Unsupported platform", detail: `Native input is not implemented for ${this.platform}.` };
  }
}

async function runNativeInput(
  action: ComputerAction,
  point: MappedDesktopPoint | undefined,
  platform: string,
  command?: string,
): Promise<void> {
  if (!command) throw new Error("No native input backend is available");
  if (platform === "linux") {
    const invocation = linuxInputCommand(action, point);
    await execFile(command, invocation.args, { timeout: 8_000, windowsHide: true, maxBuffer: 128_000 });
    return;
  }
  const payload = JSON.stringify({
    action,
    point,
  });
  if (platform === "win32") {
    await execFile(command, ["-NoLogo", "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", WINDOWS_INPUT_SCRIPT], {
      timeout: 10_000,
      windowsHide: true,
      maxBuffer: 128_000,
      env: { ...process.env, OPENCREW_DESKTOP_ACTION: payload },
    });
    return;
  }
  if (platform === "darwin") {
    await execFile(command, ["-e", MACOS_INPUT_SCRIPT], {
      timeout: 25_000,
      windowsHide: true,
      maxBuffer: 128_000,
      env: { ...process.env, OPENCREW_DESKTOP_ACTION: payload },
    });
    return;
  }
  throw new Error(`Native input is not implemented for ${platform}`);
}

function xdotoolKey(chord: string): string {
  return chord.split("+").map((part) => {
    const lower = part.toLowerCase();
    if (lower === "control") return "ctrl";
    if (lower === "meta") return "super";
    if (part === "Enter") return "Return";
    if (part === "Escape") return "Escape";
    if (part === "ArrowUp") return "Up";
    if (part === "ArrowDown") return "Down";
    if (part === "ArrowLeft") return "Left";
    if (part === "ArrowRight") return "Right";
    if (part === "PageUp") return "Page_Up";
    if (part === "PageDown") return "Page_Down";
    return lower;
  }).join("+");
}

const WINDOWS_INPUT_SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
$a = ConvertFrom-Json -InputObject $env:OPENCREW_DESKTOP_ACTION
Add-Type -TypeDefinition @'
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public static class OpenCrewInput {
  [StructLayout(LayoutKind.Sequential)] public struct INPUT { public uint type; public U u; }
  [StructLayout(LayoutKind.Explicit)] public struct U { [FieldOffset(0)] public MOUSEINPUT mi; [FieldOffset(0)] public KEYBDINPUT ki; }
  [StructLayout(LayoutKind.Sequential)] public struct MOUSEINPUT { public int dx; public int dy; public uint mouseData; public uint dwFlags; public uint time; public IntPtr extra; }
  [StructLayout(LayoutKind.Sequential)] public struct KEYBDINPUT { public ushort vk; public ushort scan; public uint flags; public uint time; public IntPtr extra; }
  [DllImport("user32.dll", SetLastError=true)] static extern uint SendInput(uint count, INPUT[] inputs, int size);
  [DllImport("user32.dll", SetLastError=true)] static extern bool SetCursorPos(int x, int y);
  static void Send(INPUT input) { if (SendInput(1, new INPUT[]{ input }, Marshal.SizeOf(typeof(INPUT))) != 1) throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error()); }
  static INPUT KeyInput(ushort vk, ushort scan, uint flags) { INPUT i = new INPUT(); i.type = 1; i.u.ki = new KEYBDINPUT{vk=vk, scan=scan, flags=flags}; return i; }
  static void Key(ushort vk, bool down) { Send(KeyInput(vk, 0, down ? 0u : 2u)); }
  static ushort Code(string key) {
    string k = key.ToLowerInvariant();
    if (k.Length == 1 && k[0] >= 'a' && k[0] <= 'z') return (ushort)char.ToUpperInvariant(k[0]);
    if (k.Length == 1 && k[0] >= '0' && k[0] <= '9') return (ushort)k[0];
    switch(k) {
      case "enter": return 0x0D; case "escape": return 0x1B; case "tab": return 0x09;
      case "space": return 0x20; case "backspace": return 0x08; case "delete": return 0x2E;
      case "home": return 0x24; case "end": return 0x23; case "pageup": return 0x21; case "pagedown": return 0x22;
      case "arrowup": return 0x26; case "arrowdown": return 0x28; case "arrowleft": return 0x25; case "arrowright": return 0x27;
      case "f1": return 0x70; case "f2": return 0x71; case "f3": return 0x72; case "f4": return 0x73;
      case "f5": return 0x74; case "f6": return 0x75; case "f7": return 0x76; case "f8": return 0x77;
      case "f9": return 0x78; case "f10": return 0x79; case "f11": return 0x7A; case "f12": return 0x7B;
      default: throw new ArgumentException("Unsupported key: " + key);
    }
  }
  public static void Run(string kind, string text, string chord, int x, int y, int delta, bool twice) {
    if (kind == "typeText") {
      foreach (char c in text) { Send(KeyInput(0, c, 4)); Send(KeyInput(0, c, 6)); }
      return;
    }
    if (kind == "pressKey") {
      string[] parts = chord.Split('+'); var modifiers = new List<ushort>(); string last = "";
      foreach (string p in parts) { string m=p.ToLowerInvariant(); if(m=="control") modifiers.Add(0x11); else if(m=="alt") modifiers.Add(0x12); else if(m=="shift") modifiers.Add(0x10); else if(m=="meta") modifiers.Add(0x5B); else last=p; }
      foreach (ushort m in modifiers) Key(m,true); ushort k=Code(last); Key(k,true); Key(k,false);
      for(int i=modifiers.Count-1;i>=0;i--) Key(modifiers[i],false); return;
    }
    SetCursorPos(x,y);
    if (kind == "scroll") { INPUT i=new INPUT(); i.type=0; i.u.mi=new MOUSEINPUT{mouseData=(uint)(delta*120),dwFlags=0x0800}; Send(i); return; }
    int count = twice ? 2 : 1;
    for(int i=0;i<count;i++) { INPUT down=new INPUT(); down.type=0; down.u.mi=new MOUSEINPUT{dwFlags=0x0002}; Send(down); INPUT up=new INPUT(); up.type=0; up.u.mi=new MOUSEINPUT{dwFlags=0x0004}; Send(up); }
  }
}
'@
$kind = [string]$a.action.type
$text = [string]$a.action.text
$chord = [string]$a.action.key
$x = 0; $y = 0; $delta = 0; $twice = $false
if ($null -ne $a.point) { $x = [int]$a.point.x; $y = [int]$a.point.y }
if ($null -ne $a.action.deltaY) { $delta = [Math]::Max(-10, [Math]::Min(10, [int][Math]::Round([double]$a.action.deltaY / 120))) }
if ($kind -eq 'doubleClick') { $twice = $true }
[OpenCrewInput]::Run($kind,$text,$chord,$x,$y,$delta,$twice)
`;

const MACOS_INPUT_SCRIPT = String.raw`
import ApplicationServices
import CoreGraphics
import Foundation

func actionData() throws -> [String: Any] {
  guard let raw = ProcessInfo.processInfo.environment["OPENCREW_DESKTOP_ACTION"],
        let data = raw.data(using: .utf8),
        let value = try JSONSerialization.jsonObject(with: data) as? [String: Any] else {
    throw NSError(domain: "OpenCrew", code: 1, userInfo: [NSLocalizedDescriptionKey: "Invalid action"])
  }
  return value
}
func postKey(_ code: CGKeyCode, down: Bool, flags: CGEventFlags = []) {
  guard let event = CGEvent(keyboardEventSource: nil, virtualKey: code, keyDown: down) else { return }
  event.flags = flags
  event.post(tap: .cghidEventTap)
}
func postText(_ text: String) {
  let units = Array(text.utf16)
  var offset = 0
  while offset < units.count {
    let end = min(offset + 16, units.count)
    let chunk = Array(units[offset..<end])
    guard let down = CGEvent(keyboardEventSource: nil, virtualKey: 0, keyDown: true),
          let up = CGEvent(keyboardEventSource: nil, virtualKey: 0, keyDown: false) else { return }
    down.keyboardSetUnicodeString(stringLength: chunk.count, unicodeString: chunk)
    up.keyboardSetUnicodeString(stringLength: chunk.count, unicodeString: chunk)
    down.post(tap: .cghidEventTap); up.post(tap: .cghidEventTap)
    offset = end
  }
}
func keyCode(_ name: String) -> CGKeyCode? {
  let map: [String: CGKeyCode] = [
    "ENTER":36,"ESCAPE":53,"TAB":48,"SPACE":49,"BACKSPACE":51,"DELETE":117,
    "HOME":115,"END":119,"PAGEUP":116,"PAGEDOWN":121,"ARROWUP":126,"ARROWDOWN":125,"ARROWLEFT":123,"ARROWRIGHT":124,
    "A":0,"S":1,"D":2,"F":3,"H":4,"G":5,"Z":6,"X":7,"C":8,"V":9,"B":11,"Q":12,"W":13,"E":14,"R":15,"Y":16,"T":17,
    "1":18,"2":19,"3":20,"4":21,"6":22,"5":23,"=":24,"9":25,"7":26,"-":27,"8":28,"0":29,
    "O":31,"U":32,"[":33,"I":34,"P":35,"L":37,"J":38,"'":39,"K":40,";":41,"\\":42,",":43,"/":44,"N":45,"M":46,".":47,
    "F1":122,"F2":120,"F3":99,"F4":118,"F5":96,"F6":97,"F7":98,"F8":100,"F9":101,"F10":109,"F11":103,"F12":111
  ]
  return map[name.uppercased()]
}
do {
  let root = try actionData()
  guard let action = root["action"] as? [String: Any], let kind = action["type"] as? String else { throw NSError(domain: "OpenCrew", code: 2) }
  if kind == "typeText" { postText(action["text"] as? String ?? ""); exit(0) }
  if kind == "pressKey" {
    let chord = (action["key"] as? String ?? "").components(separatedBy: "+")
    var flags = CGEventFlags()
    var modifierCodes: [CGKeyCode] = []
    var finalName = ""
    for part in chord {
      switch part.lowercased() {
        case "control": flags.insert(.maskControl); modifierCodes.append(59)
        case "alt": flags.insert(.maskAlternate); modifierCodes.append(58)
        case "shift": flags.insert(.maskShift); modifierCodes.append(56)
        case "meta": flags.insert(.maskCommand); modifierCodes.append(55)
        default: finalName = part
      }
    }
    guard let code = keyCode(finalName) else { throw NSError(domain: "OpenCrew", code: 3, userInfo: [NSLocalizedDescriptionKey: "Unsupported key"] ) }
    for code in modifierCodes { postKey(code, down: true, flags: flags) }
    postKey(code, down: true, flags: flags); postKey(code, down: false, flags: flags)
    for code in modifierCodes.reversed() { postKey(code, down: false, flags: flags) }
    exit(0)
  }
  let point = root["point"] as? [String: Any] ?? [:]
  let x = point["x"] as? Double ?? 0; let y = point["y"] as? Double ?? 0
  if kind == "scroll" {
    let delta = Int32(action["deltaY"] as? Int ?? 0)
    CGEvent(mouseEventSource: nil, mouseType: .mouseMoved, mouseCursorPosition: CGPoint(x: x, y: y), mouseButton: .left)?.post(tap: .cghidEventTap)
    CGEvent(scrollWheelEvent2Source: nil, units: .pixel, wheelCount: 1, wheel1: delta, wheel2: 0, wheel3: 0)?.post(tap: .cghidEventTap)
    exit(0)
  }
  let count = kind == "doubleClick" ? 2 : 1
  for clickIndex in 0..<count {
    let move = CGEvent(mouseEventSource: nil, mouseType: .mouseMoved, mouseCursorPosition: CGPoint(x: x, y: y), mouseButton: .left)
    let down = CGEvent(mouseEventSource: nil, mouseType: .leftMouseDown, mouseCursorPosition: CGPoint(x: x, y: y), mouseButton: .left)
    let up = CGEvent(mouseEventSource: nil, mouseType: .leftMouseUp, mouseCursorPosition: CGPoint(x: x, y: y), mouseButton: .left)
    let clickState = Int64(clickIndex + 1)
    down?.setIntegerValueField(.mouseEventClickState, value: clickState)
    up?.setIntegerValueField(.mouseEventClickState, value: clickState)
    move?.post(tap: .cghidEventTap); down?.post(tap: .cghidEventTap); up?.post(tap: .cghidEventTap)
  }
} catch {
  fputs(error.localizedDescription, stderr)
  exit(1)
}
`;
