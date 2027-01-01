import { useEffect, useRef } from "react";
import { Platform } from "react-native";

// The only DOM this plugin touches. The bundle also runs on iOS and Android,
// so tsconfig leaves out the DOM lib and every export is a no-op off the web.
export interface WebFile {
  readonly name: string;
  readonly type: string;
  readonly size: number;
  text(): Promise<string>;
}
type KeyEvent = { key: string; isComposing: boolean; defaultPrevented: boolean; preventDefault(): void; stopPropagation(): void };
type PasteEvent = { clipboardData: { files: Iterable<WebFile> } | null; preventDefault(): void };
declare const document: {
  createElement(tag: "input"): {
    type: string;
    accept: string;
    multiple: boolean;
    files: Iterable<WebFile> | null;
    onchange: (() => void) | null;
    click(): void;
  };
  addEventListener(type: "paste", listener: (event: PasteEvent) => void): void;
  removeEventListener(type: "paste", listener: (event: PasteEvent) => void): void;
  addEventListener(type: "keydown", listener: (event: KeyEvent) => void, capture: true): void;
  removeEventListener(type: "keydown", listener: (event: KeyEvent) => void, capture: true): void;
  addEventListener(type: "dragenter" | "dragover" | "dragleave" | "drop", listener: (event: DragEvent) => void, capture: true): void;
  removeEventListener(type: "dragenter" | "dragover" | "dragleave" | "drop", listener: (event: DragEvent) => void, capture: true): void;
  querySelector(selector: string): unknown;
};
declare const FileReader: new () => {
  result: unknown;
  error: unknown;
  onload: (() => void) | null;
  onerror: (() => void) | null;
  readAsDataURL(file: WebFile): void;
};

export const isWeb = Platform.OS === "web";

export function readAsBase64(file: WebFile): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] ?? "");
    reader.onerror = () => reject(reader.error ?? new Error(`Couldn't read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

export function pickFiles(accept: string, onPick: (files: WebFile[]) => void) {
  if (!isWeb) return;
  const input = document.createElement("input");
  input.type = "file";
  input.accept = accept;
  input.multiple = true;
  input.onchange = () => onPick([...(input.files ?? [])]);
  input.click();
}

// Files pasted anywhere in the window; the handler returns true to take over the paste.
export function onPasteFiles(handler: (files: WebFile[]) => boolean): () => void {
  if (!isWeb) return () => {};
  const listener = (event: PasteEvent) => {
    if (handler([...(event.clipboardData?.files ?? [])])) event.preventDefault();
  };
  document.addEventListener("paste", listener);
  return () => document.removeEventListener("paste", listener);
}

type DragEvent = {
  dataTransfer: { types: Iterable<string>; files: Iterable<WebFile>; dropEffect: string } | null;
  // What the pointer goes to; null when it leaves the window.
  relatedTarget: unknown;
  preventDefault(): void;
  stopPropagation(): void;
};

// Files dragged over the window. Takes every drop, because a browser opens a
// file that lands beside the target, and Paseo's own composer would take it too.
export function onDropFiles(onOver: (over: boolean) => void, onDrop: (files: WebFile[]) => void): () => void {
  if (!isWeb) return () => {};
  const handler = (run: (event: DragEvent) => void) => (event: DragEvent) => {
    if (![...(event.dataTransfer?.types ?? [])].includes("Files")) return;
    event.preventDefault();
    event.stopPropagation();
    run(event);
  };
  const listeners = {
    dragenter: handler(() => onOver(true)),
    dragover: handler((event) => {
      event.dataTransfer!.dropEffect = "copy";
      onOver(true);
    }),
    dragleave: handler((event) => event.relatedTarget === null && onOver(false)),
    drop: handler((event) => {
      onOver(false);
      onDrop([...event.dataTransfer!.files]);
    }),
  };
  const all = Object.entries(listeners) as [keyof typeof listeners, (event: DragEvent) => void][];
  for (const [type, listener] of all) document.addEventListener(type, listener, true);
  return () => {
    for (const [type, listener] of all) document.removeEventListener(type, listener, true);
  };
}

// Escape closes the newest listener only: a menu before the card behind it.
// An open dialog of Paseo's own handles Escape itself. Listens in the capture
// phase, because a focused text field keeps its keys from reaching the document.
const escapes: (() => void)[] = [];
function handleEscape(event: KeyEvent) {
  if (event.key !== "Escape" || event.isComposing || event.defaultPrevented || document.querySelector('[role="dialog"], [aria-modal="true"]')) return;
  event.preventDefault();
  event.stopPropagation();
  escapes.at(-1)?.();
}

export function useEscape(handler: () => void, active = true) {
  const latest = useRef(handler);
  latest.current = handler;
  useEffect(() => {
    if (!isWeb || !active) return;
    const listener = () => latest.current();
    if (escapes.length === 0) document.addEventListener("keydown", handleEscape, true);
    escapes.push(listener);
    return () => {
      escapes.splice(escapes.indexOf(listener), 1);
      if (escapes.length === 0) document.removeEventListener("keydown", handleEscape, true);
    };
  }, [active]);
}

declare const performance: { now(): number; getEntriesByType(type: "navigation"): { name: string }[] };
declare const URL: new (url: string) => { pathname: string };

// Whether Paseo was just opened at its start page, rather than at a link to a
// chat. True once per page load: a plugin update runs this code again, and must
// not take you away from what you're doing.
export function openedAtHome(): boolean {
  const page = globalThis as { kanbanStarted?: boolean };
  if (!isWeb || page.kanbanStarted) return false;
  page.kanbanStarted = true;
  const opened = performance.getEntriesByType("navigation")[0];
  return !!opened && new URL(opened.name).pathname === "/" && performance.now() < 20_000;
}
