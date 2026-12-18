import { open } from '@tauri-apps/plugin-shell';
import { FitAddon } from '@xterm/addon-fit';
import { WebLinksAddon } from '@xterm/addon-web-links';
import { Terminal, type ITheme } from '@xterm/xterm';
import '@xterm/xterm/css/xterm.css';
import { RotateCcw, Square, X } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui';
import {
  filterTerminalSuggestions,
  readTerminalHistory,
  rememberTerminalCommand,
  type TerminalSuggestion,
} from '@/lib/terminal-suggest';
import { projectScripts } from '@/services/cmds';
import {
  isTauriRuntime,
  ptyKill,
  ptyResize,
  ptySpawn,
  ptyWrite,
  type PtySession,
} from '@/services/pty';

const MONO_FONT =
  "'Maple Mono', 'Maple Mono NF', 'JetBrains Mono Variable', ui-monospace, SFMono-Regular, Menlo, monospace";

/** xterm 用 canvas 着色，必须拿到具体色值；直接读当前主题的 CSS 变量。 */
/** 终端统一使用深色配色，和 VS Code 内置终端风格一致。 */
const TERMINAL_THEME: ITheme = {
  background: '#0b1017',
  foreground: '#d7e0ea',
  cursor: '#34d399',
  cursorAccent: '#0b1017',
  selectionBackground: 'rgba(52, 211, 153, 0.26)',
  black: '#3b4048',
  red: '#e06c75',
  green: '#98c379',
  yellow: '#e5c07b',
  blue: '#61afef',
  magenta: '#c678dd',
  cyan: '#56b6c2',
  white: '#abb2bf',
  brightBlack: '#5c6370',
  brightRed: '#ff8b94',
  brightGreen: '#b5e890',
  brightYellow: '#ffd68a',
  brightBlue: '#82c4ff',
  brightMagenta: '#de9bf0',
  brightCyan: '#7fd4df',
  brightWhite: '#f2f4f8',
};

/** 浏览器模式新标签打开外链；桌面端交给系统默认浏览器。 */
function openExternalLink(uri: string) {
  if (isTauriRuntime()) {
    void open(uri).catch(() => {});
    return;
  }
  window.open(uri, '_blank', 'noopener,noreferrer');
}

/** 终端启动时展示的品牌横幅，替代 shell 自带的版权信息，各部分用颜色区分。 */
const TERMINAL_BANNER =
  [
    '\x1b[1;38;2;52;211;153m◆ NVM\x1b[0m \x1b[1;38;2;125;211;252mDesktop\x1b[0m',
    '\x1b[38;2;125;140;160m版权所有 (C) NVM Desktop。保留所有权利。\x1b[0m',
    '\x1b[38;2;45;58;78m────────────────────────────────────────\x1b[0m',
    '\x1b[38;2;160;174;192m尝试新的浏览器首页\x1b[0m \x1b[1;38;2;125;211;252mGitHub\x1b[0m \x1b[4;38;2;103;232;249mhttps://github.com/Lew14310/nvm-desktop-modded\x1b[0m',
  ].join('\r\n') + '\r\n\r\n';

function decodeBase64(value: string) {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}

/** 浏览器模式的提示符：只显示项目目录名，避免长路径挤占行宽。 */
function shellPrompt(cwd: string) {
  const parts = cwd.split(/[\\/]+/).filter(Boolean);
  const base = parts.at(-1) ?? cwd;
  return `\x1b[1m${base}\x1b[0m \x1b[36m$\x1b[0m `;
}

function describeError(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

/** 去掉 ANSI 控制序列，只用来判断命令是否已经回到提示符。 */
function stripTerminalControl(text: string) {
  let out = '';
  for (let index = 0; index < text.length; index += 1) {
    const code = text.charCodeAt(index);
    if (code === 27) {
      const next = text[index + 1];
      if (next === '[') {
        index += 2;
        while (index < text.length) {
          const token = text.charCodeAt(index);
          if ((token >= 65 && token <= 90) || (token >= 97 && token <= 122)) {
            break;
          }
          index += 1;
        }
      } else if (next === ']') {
        index += 2;
        while (
          index < text.length &&
          text.charCodeAt(index) !== 7 &&
          text.charCodeAt(index) !== 27
        ) {
          index += 1;
        }
      } else {
        index += 1;
      }
      continue;
    }
    if (code >= 32 || code === 10 || code === 13) out += text[index];
  }
  return out;
}

function endsAtPrompt(text: string) {
  const clean = stripTerminalControl(text).trimEnd();
  const lastLine =
    clean
      .split(/[\r\n]+/)
      .filter(Boolean)
      .at(-1) ?? '';
  if (!lastLine) return false;
  return (
    /(?:^|\s)PS [^\r\n]*>\s*$/.test(lastLine) || /[>#$%]\s*$/.test(lastLine)
  );
}

type TerminalPanelProps = {
  path: string;
  name: string;
  script?: string;
  active?: boolean;
  focused?: boolean;
  closable?: boolean;
  onClose: () => void;
  /** 把「往当前终端敲脚本命令」的能力交给终端坞，供复用已有终端时调用 */
  onRunnerChange?: (run: ((script: string) => void) | null) => void;
  /** 当前是否正在运行脚本（上层运行控件据此切换 运行 / 重新运行 + 停止） */
  onRunningChange?: (running: boolean) => void;
  /** 把停止当前运行的能力交给终端坞，供上层运行控件停止脚本 */
  onStopChange?: (stop: (() => void) | null) => void;
};

export function TerminalPanel({
  path,
  name,
  script,
  active = true,
  focused = active,
  closable = true,
  onClose,
  onRunnerChange,
  onRunningChange,
  onStopChange,
}: TerminalPanelProps) {
  const { t } = useTranslation();
  const tRef = useRef(t);
  tRef.current = t;
  const onRunnerChangeRef = useRef<
    (run: ((script: string) => void) | null) => void
  >(() => {});
  onRunnerChangeRef.current = onRunnerChange ?? (() => {});
  const onRunningChangeRef = useRef<(running: boolean) => void>(() => {});
  onRunningChangeRef.current = onRunningChange ?? (() => {});
  const onStopChangeRef = useRef<(stop: (() => void) | null) => void>(() => {});
  onStopChangeRef.current = onStopChange ?? (() => {});
  const containerRef = useRef<HTMLDivElement>(null);
  const suggestRef = useRef<HTMLDivElement>(null);
  const positionSuggestRef = useRef<() => void>(() => {});
  const applySuggestionRef = useRef<(suggestion: TerminalSuggestion) => void>(
    () => {},
  );
  const focusRef = useRef<() => void>(() => {});
  const stopRef = useRef<() => void>(() => {});
  // 每次重启递增，effect 随之重建终端与 PTY 会话
  const [generation, setGeneration] = useState(0);
  const [suggestions, setSuggestions] = useState<TerminalSuggestion[]>([]);
  const [activeSuggestion, setActiveSuggestion] = useState(0);
  const [running, setRunning] = useState(Boolean(script));

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const desktop = isTauriRuntime();

    const term = new Terminal({
      fontFamily: MONO_FONT,
      fontSize: 13,
      lineHeight: 1.25,
      cursorBlink: true,
      scrollback: 5000,
      theme: TERMINAL_THEME,
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.loadAddon(
      new WebLinksAddon((event, uri) => {
        event.preventDefault();
        openExternalLink(uri);
      }),
    );
    term.open(container);
    term.write(TERMINAL_BANNER);

    // 补全浮层贴着光标行放置：优先落在输入行下方，底部空间不够时浮到上方，始终不遮挡输入行、不占用正文布局
    const positionSuggest = () => {
      const el = suggestRef.current;
      const section = el?.parentElement;
      const screen = container.querySelector<HTMLElement>('.xterm-screen');
      if (!el || !section || !screen) return;
      const rows = term.rows;
      const screenRect = screen.getBoundingClientRect();
      const cellHeight = rows > 0 ? screenRect.height / rows : 0;
      if (!cellHeight) return;
      const sectionRect = section.getBoundingClientRect();
      const cursorTop =
        screenRect.top -
        sectionRect.top +
        term.buffer.active.cursorY * cellHeight;
      const cursorBottom = cursorTop + cellHeight;
      const spaceAbove = Math.max(0, cursorTop - 40);
      const spaceBelow = Math.max(0, sectionRect.height - cursorBottom - 14);
      const placeBelow = spaceBelow >= 104 || spaceBelow >= spaceAbove;
      if (placeBelow) {
        el.style.top = `${cursorBottom + 4}px`;
        el.style.bottom = 'auto';
        el.style.maxHeight = `${Math.min(180, spaceBelow)}px`;
      } else {
        el.style.top = 'auto';
        el.style.bottom = `${Math.max(0, sectionRect.height - cursorTop + 4)}px`;
        el.style.maxHeight = `${Math.min(180, spaceAbove)}px`;
      }
    };
    positionSuggestRef.current = positionSuggest;
    const renderSubscription =
      typeof term.onRender === 'function'
        ? term.onRender(() => positionSuggest())
        : null;

    let disposed = false;
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

    // ---- 输入行与提示状态 ----
    let line = '';
    let cursor = 0;
    let dirty = false;
    let busy = !desktop && Boolean(script);
    let history = readTerminalHistory(path);
    let historyPos = -1;
    let historyDraft = '';
    let scriptCommands: string[] = [];
    let cwd = path;
    let prompted = false;
    let atLineStart = true;
    let suggestionList: TerminalSuggestion[] = [];
    let suggestionActive = 0;
    let runningNow = Boolean(script);
    let scriptRunning = Boolean(script);
    let initialScriptPending = desktop && Boolean(script);
    let interrupting = false;
    let pendingScript: string | null = null;
    let manager = 'npm';
    let shellReady = false;
    let outputTail = '';
    let atPromptNotified = false;
    let awaitingCommandOutput = false;
    const setRunningState = (next: boolean) => {
      if (runningNow === next) return;
      runningNow = next;
      if (!disposed) setRunning(next);
    };

    const updateSuggestions = (next: TerminalSuggestion[], active = 0) => {
      suggestionList = next;
      suggestionActive = active;
      setSuggestions(next);
      setActiveSuggestion(active);
    };

    const computeSuggestions = (value: string) => {
      if (!value.trim()) return [] as TerminalSuggestion[];
      const historyItems: TerminalSuggestion[] = history
        .slice(0, 20)
        .map((entry) => ({ value: entry, kind: 'history' }));
      const scriptItems: TerminalSuggestion[] = scriptCommands.map((entry) => ({
        value: entry,
        kind: 'script',
      }));
      return filterTerminalSuggestions(value, [
        ...historyItems,
        ...scriptItems,
      ]);
    };

    const remember = (command: string) => {
      history = rememberTerminalCommand(path, command, history);
      historyPos = -1;
      historyDraft = '';
    };

    const send = (data: string) => {
      void ptyWrite(id, data).catch(() => {});
    };

    // ---- 桌面端：xterm 直连 PTY，本地仅跟踪当前输入行用于提示 ----
    const refreshDesktopSuggestions = () => {
      if (dirty) {
        if (suggestionList.length) updateSuggestions([]);
        return;
      }
      updateSuggestions(computeSuggestions(line));
    };

    const acceptDesktopSuggestion = (suggestion: TerminalSuggestion) => {
      if (disposed) return;
      const value = suggestion.value;
      const patch =
        !dirty && value.startsWith(line)
          ? value.slice(line.length)
          : `\x15${value}`;
      line = value;
      dirty = false;
      historyPos = -1;
      updateSuggestions([]);
      if (patch) send(patch);
    };

    const handleDesktopInput = (raw: string) => {
      if (raw.startsWith('\x1b')) {
        if (raw === '\x1b[A' || raw === '\x1b[B') {
          if (!dirty && suggestionList.length > 0) {
            const delta = raw === '\x1b[A' ? -1 : 1;
            const next =
              (suggestionActive + delta + suggestionList.length) %
              suggestionList.length;
            suggestionActive = next;
            setActiveSuggestion(next);
            return;
          }
          dirty = true;
          updateSuggestions([]);
          send(raw);
          return;
        }
        // 方向键、Home/End、Delete 等会改变光标位置，当前行不再可靠
        dirty = true;
        updateSuggestions([]);
        send(raw);
        return;
      }

      if (raw === '\t') {
        const picked = suggestionList[suggestionActive] ?? suggestionList[0];
        if (!dirty && picked) {
          acceptDesktopSuggestion(picked);
          return;
        }
        // 交给 shell 自身补全；补全结果前端不可知，先停止跟踪
        dirty = true;
        updateSuggestions([]);
        send(raw);
        return;
      }

      if (raw === '\r' || raw === '\n') {
        const submitted = dirty || line.trim().length > 0;
        if (!dirty && line.trim()) remember(line);
        line = '';
        dirty = false;
        historyPos = -1;
        updateSuggestions([]);
        if (submitted) {
          awaitingCommandOutput = true;
          setRunningState(true);
        }
        send(raw);
        return;
      }

      if (raw === '\x03' || raw === '\x15') {
        line = '';
        dirty = false;
        historyPos = -1;
        updateSuggestions([]);
        send(raw);
        return;
      }

      if (raw === '\x7f' || raw === '\b') {
        if (!dirty) {
          line = line.slice(0, -1);
          refreshDesktopSuggestions();
        }
        send(raw);
        return;
      }

      if (raw === '\x17') {
        if (!dirty) {
          line = line.replace(/\S*\s*$/, '');
          refreshDesktopSuggestions();
        }
        send(raw);
        return;
      }

      let hasControl = false;
      for (let index = 0; index < raw.length; index += 1) {
        const code = raw.charCodeAt(index);
        if (code < 0x20 || code === 0x7f) {
          hasControl = true;
          break;
        }
      }
      if (hasControl) {
        dirty = true;
        updateSuggestions([]);
        send(raw);
        return;
      }

      if (!dirty) {
        line += raw;
        refreshDesktopSuggestions();
      }
      send(raw);
    };

    // ---- 浏览器：没有 PTY，输入行由前端编辑，整行交给本机服务执行 ----
    const decoder = new TextDecoder('utf-8');
    let carryCR = false;

    const writeNormalized = (text: string) => {
      let out = '';
      for (let index = 0; index < text.length; index += 1) {
        const ch = text[index]!;
        if (ch === '\r') {
          if (carryCR) out += '\r';
          carryCR = true;
        } else if (ch === '\n') {
          out += '\r\n';
          carryCR = false;
        } else {
          if (carryCR) {
            out += '\r';
            carryCR = false;
          }
          out += ch;
        }
      }
      if (out) {
        term.write(out);
        const last = out[out.length - 1];
        atLineStart = last === '\n' || last === '\r';
      }
    };

    const flushCarryCR = () => {
      if (carryCR) {
        term.write('\r');
        carryCR = false;
      }
    };

    const promptText = () => shellPrompt(cwd);

    const redrawLine = () => {
      term.write(`\r\x1b[K${promptText()}${line}`);
      const back = line.length - cursor;
      if (back > 0) term.write(`\x1b[${back}D`);
      atLineStart = false;
    };

    const printPrompt = () => {
      term.write(promptText());
      atLineStart = false;
    };

    const refreshBrowserSuggestions = () => {
      if (busy) {
        if (suggestionList.length) updateSuggestions([]);
        return;
      }
      updateSuggestions(computeSuggestions(line));
    };

    const acceptBrowserSuggestion = (suggestion: TerminalSuggestion) => {
      if (disposed) return;
      line = suggestion.value;
      cursor = line.length;
      historyPos = -1;
      updateSuggestions([]);
      redrawLine();
    };

    const submitBrowserLine = () => {
      const command = line;
      term.write('\r\n');
      atLineStart = true;
      line = '';
      cursor = 0;
      historyPos = -1;
      updateSuggestions([]);
      if (!command.trim()) {
        printPrompt();
        return;
      }
      remember(command);
      busy = true;
      setRunningState(true);
      void ptyWrite(id, `${command}\r`).catch((error: unknown) => {
        if (disposed) return;
        busy = false;
        setRunningState(false);
        term.write(`\r\n\x1b[31m${describeError(error)}\x1b[0m\r\n`);
        printPrompt();
      });
    };

    const interruptBrowser = () => {
      pendingScript = null;
      interrupting = false;
      if (busy) {
        term.write('^C\r\n');
        atLineStart = true;
        void ptyWrite(id, '\x03').catch(() => {});
        setRunningState(false);
        return;
      }
      term.write('^C\r\n');
      atLineStart = true;
      line = '';
      cursor = 0;
      historyPos = -1;
      updateSuggestions([]);
      printPrompt();
    };

    const handleBrowserInput = (raw: string) => {
      if (raw === '\x1b[A') {
        if (suggestionList.length > 0) {
          const next =
            (suggestionActive - 1 + suggestionList.length) %
            suggestionList.length;
          suggestionActive = next;
          setActiveSuggestion(next);
          return;
        }
        if (busy || !history.length) return;
        if (historyPos === -1) historyDraft = line;
        historyPos = Math.min(historyPos + 1, history.length - 1);
        line = history[historyPos] ?? '';
        cursor = line.length;
        redrawLine();
        updateSuggestions([]);
        return;
      }

      if (raw === '\x1b[B') {
        if (suggestionList.length > 0) {
          const next = (suggestionActive + 1) % suggestionList.length;
          suggestionActive = next;
          setActiveSuggestion(next);
          return;
        }
        if (busy || historyPos === -1) return;
        historyPos -= 1;
        line = historyPos === -1 ? historyDraft : (history[historyPos] ?? '');
        cursor = line.length;
        redrawLine();
        return;
      }

      if (raw === '\x1b[C') {
        if (!busy && cursor < line.length) {
          cursor += 1;
          redrawLine();
        }
        return;
      }

      if (raw === '\x1b[D') {
        if (!busy && cursor > 0) {
          cursor -= 1;
          redrawLine();
        }
        return;
      }

      if (raw.startsWith('\x1b')) return;

      if (raw === '\x03') {
        interruptBrowser();
        return;
      }

      if (raw === '\t') {
        const picked = suggestionList[suggestionActive] ?? suggestionList[0];
        if (!busy && picked) acceptBrowserSuggestion(picked);
        return;
      }

      if (busy) return;

      for (let index = 0; index < raw.length; index += 1) {
        const ch = raw[index]!;
        if (ch === '\r' || ch === '\n') {
          submitBrowserLine();
          return;
        }
        if (ch === '\x7f' || ch === '\b') {
          if (cursor > 0) {
            line = line.slice(0, cursor - 1) + line.slice(cursor);
            cursor -= 1;
            redrawLine();
            refreshBrowserSuggestions();
          }
          continue;
        }
        if (ch === '\x15') {
          if (cursor > 0) {
            line = line.slice(cursor);
            cursor = 0;
            redrawLine();
            refreshBrowserSuggestions();
          }
          continue;
        }
        if (ch === '\x17') {
          const before = line.slice(0, cursor).replace(/\S*\s*$/, '');
          if (before.length !== cursor) {
            line = before + line.slice(cursor);
            cursor = before.length;
            redrawLine();
            refreshBrowserSuggestions();
          }
          continue;
        }
        if (ch === '\x0c') {
          term.clear();
          redrawLine();
          continue;
        }
        if (ch < ' ') continue;
        line = line.slice(0, cursor) + ch + line.slice(cursor);
        cursor += 1;
        redrawLine();
        refreshBrowserSuggestions();
      }
    };

    const handleDesktopPrompt = () => {
      if (!shellReady) {
        shellReady = true;
        if (initialScriptPending) {
          initialScriptPending = false;
          // Rust 端会在首个提示符后敲入初始脚本；若这期间又点了别的脚本，先中断再执行最新
          if (pendingScript) {
            interrupting = true;
            send('\x03');
          }
          return;
        }
        if (pendingScript) {
          runLatestScript();
        } else {
          setRunningState(false);
        }
        return;
      }
      if (interrupting || scriptRunning || runningNow) {
        interrupting = false;
        scriptRunning = false;
        if (pendingScript) {
          runLatestScript();
        } else {
          setRunningState(false);
        }
      }
    };

    // ---- 复用已有终端：像用户一样敲入命令并回车 ----
    const submitBrowserCommand = (command: string) => {
      line = command;
      cursor = command.length;
      redrawLine();
      submitBrowserLine();
    };

    const runLatestScript = () => {
      const name = pendingScript;
      if (!name) return;
      pendingScript = null;
      const command = `${manager} run ${name}`;
      if (desktop) {
        scriptRunning = true;
        interrupting = false;
        awaitingCommandOutput = true;
        atPromptNotified = false;
        send(`${command}\r`);
        setRunningState(true);
        return;
      }
      submitBrowserCommand(command);
    };

    const runScript = (next: string) => {
      if (disposed) return;
      if (desktop) {
        // 连续点脚本时只保留最后一次：先 Ctrl+C 停掉当前运行，等提示符回来再执行最新
        pendingScript = next;
        if (!shellReady) return;
        if (runningNow || scriptRunning || interrupting) {
          if (!interrupting) {
            interrupting = true;
            send('\x03');
            line = '';
            dirty = false;
            historyPos = -1;
            updateSuggestions([]);
          }
          setRunningState(true);
          return;
        }
        runLatestScript();
        return;
      }
      if (busy) {
        // 浏览器模式同样先中断当前命令，Exit 事件到达后只执行最后一次请求
        pendingScript = next;
        if (!interrupting) {
          interrupting = true;
          void ptyWrite(id, '\x03').catch(() => {});
        }
        setRunningState(true);
        return;
      }
      pendingScript = next;
      runLatestScript();
    };
    onRunnerChangeRef.current(runScript);

    applySuggestionRef.current = desktop
      ? acceptDesktopSuggestion
      : acceptBrowserSuggestion;

    const stopRunning = () => {
      if (disposed) return;
      pendingScript = null;
      interrupting = false;
      scriptRunning = false;
      if (desktop) {
        send('\x03');
        line = '';
        dirty = false;
        historyPos = -1;
        updateSuggestions([]);
      } else {
        interruptBrowser();
      }
      setRunningState(false);
    };
    stopRef.current = stopRunning;
    onStopChangeRef.current(stopRunning);

    const onEvent = (event: { type: string; data: string | number }) => {
      if (disposed) return;
      if (event.type === 'Data') {
        const bytes = decodeBase64(String(event.data));
        if (desktop) {
          if (bytes.length) {
            const text = new TextDecoder().decode(bytes);
            term.write(bytes);
            outputTail = (outputTail + text).slice(-2000);
            const visible = stripTerminalControl(text).trim();
            if (visible) {
              awaitingCommandOutput = false;
              if (endsAtPrompt(outputTail)) {
                if (!atPromptNotified) {
                  atPromptNotified = true;
                  handleDesktopPrompt();
                }
              } else {
                atPromptNotified = false;
              }
            } else if (!awaitingCommandOutput && endsAtPrompt(outputTail)) {
              if (!atPromptNotified) {
                atPromptNotified = true;
                handleDesktopPrompt();
              }
            }
          }
          return;
        }
        const text = decoder.decode(bytes, { stream: true });
        if (text) writeNormalized(text);
        return;
      }
      if (event.type === 'Cwd') {
        cwd = String(event.data);
        if (!desktop && !prompted) {
          prompted = true;
          printPrompt();
        }
        return;
      }
      if (desktop) {
        pendingScript = null;
        interrupting = false;
        scriptRunning = false;
        setRunningState(false);
        term.write(
          `\r\n\x1b[90m${tRef.current('Project-Terminal-Exited', { code: Number(event.data) })}\x1b[0m\r\n`,
        );
        return;
      }
      busy = false;
      interrupting = false;
      setRunningState(false);
      const tail = decoder.decode();
      if (tail) writeNormalized(tail);
      flushCarryCR();
      if (!atLineStart) term.write('\r\n');
      printPrompt();
      const next = pendingScript;
      pendingScript = null;
      if (next) {
        submitBrowserCommand(`${manager} run ${next}`);
      }
    };

    const fitNow = () => {
      // 面板隐藏或尺寸为 0 时 fit 会抛错，等下一次 ResizeObserver 再算
      try {
        fit.fit();
      } catch {
        // ignore
      }
    };
    fitNow();
    focusRef.current = () => {
      if (disposed) return;
      fitNow();
      term.focus();
    };

    term.onData((data) => {
      if (disposed) return;
      if (desktop) handleDesktopInput(data);
      else handleBrowserInput(data);
    });
    term.onResize(({ cols, rows }) => {
      void ptyResize(id, cols, rows).catch(() => {});
    });
    term.attachCustomKeyEventHandler((event) => {
      if (event.type !== 'keydown' || !(event.ctrlKey || event.metaKey)) {
        return true;
      }
      const copy = event.code === 'KeyC' && (event.metaKey || event.shiftKey);
      if (copy) {
        const selection = term.getSelection();
        if (selection) {
          void navigator.clipboard.writeText(selection).catch(() => {});
        }
        return false;
      }
      const paste =
        event.code === 'KeyV' && (event.metaKey || event.shiftKey || !desktop);
      if (paste) {
        void navigator.clipboard
          .readText()
          .then((text) => {
            if (!text || disposed) return;
            if (desktop) send(text);
            else handleBrowserInput(text);
          })
          .catch(() => {});
        return false;
      }
      return true;
    });

    const resizeObserver = new ResizeObserver(() => fitNow());
    resizeObserver.observe(container);

    let session: PtySession | null = null;
    void ptySpawn({
      id,
      cwd: path,
      cols: term.cols,
      rows: term.rows,
      script,
      onEvent,
    })
      .then((created) => {
        session = created;
        if (disposed) {
          created.close();
          void ptyKill(id);
          return;
        }
        if (created.manager && created.manager !== manager) {
          manager = created.manager;
          refreshScriptCommands();
        }
        if (!desktop && !prompted) {
          prompted = true;
          printPrompt();
        }
      })
      .catch((error: unknown) => {
        if (!disposed) {
          setRunningState(false);
          term.write(`\r\n\x1b[31m${describeError(error)}\x1b[0m\r\n`);
        }
      });

    let scriptNames: string[] = [];
    const refreshScriptCommands = () => {
      scriptCommands = scriptNames.map((name) => `${manager} run ${name}`);
      if (line.trim() && (desktop ? !dirty : !busy)) {
        updateSuggestions(computeSuggestions(line));
      }
    };
    void projectScripts(path)
      .then((list) => {
        if (disposed) return;
        scriptNames = list.flatMap((item) => (item?.name ? [item.name] : []));
        scriptCommands = scriptNames.map((name) => `${manager} run ${name}`);
        if (line.trim() && (desktop ? !dirty : !busy)) {
          updateSuggestions(computeSuggestions(line));
        }
      })
      .catch(() => {});

    requestAnimationFrame(() => {
      if (disposed) return;
      fitNow();
      term.focus();
    });

    return () => {
      disposed = true;
      onRunnerChangeRef.current(null);
      onStopChangeRef.current(null);
      applySuggestionRef.current = () => {};
      focusRef.current = () => {};
      stopRef.current = () => {};
      positionSuggestRef.current = () => {};
      renderSubscription?.dispose();
      resizeObserver.disconnect();
      session?.close();
      void ptyKill(id);
      term.dispose();
    };
  }, [generation, path, script]);

  useEffect(() => {
    if (focused) focusRef.current();
  }, [focused]);

  // 运行状态同步给上层（IDE 顶部运行控件）
  useEffect(() => {
    onRunningChangeRef.current(running);
  }, [running]);
  useEffect(() => () => onRunningChangeRef.current(false), []);

  useLayoutEffect(() => {
    if (!suggestions.length) return;
    const frame = requestAnimationFrame(() => positionSuggestRef.current());
    return () => cancelAnimationFrame(frame);
  }, [suggestions, activeSuggestion]);

  const kindLabel = (kind: TerminalSuggestion['kind']) =>
    t(
      kind === 'history'
        ? 'Project-Terminal-Suggest-History'
        : kind === 'script'
          ? 'Project-Terminal-Suggest-Script'
          : 'Project-Terminal-Suggest-Command',
    );

  return (
    <section
      className='nvmd-terminal'
      aria-label={`${t('Project-Terminal')} · ${name}`}
      data-active={active}
    >
      <header className='nvmd-terminal-head'>
        <span
          className='nvmd-terminal-head-dot'
          data-running={running}
          aria-hidden='true'
        />
        <span
          className='nvmd-terminal-path min-w-0 flex-1 truncate font-mono text-[0.625rem]'
          title={path}
        >
          {path}
        </span>
        {running && (
          <Button
            variant='ghost'
            size='xs'
            className='nvmd-terminal-stop'
            title={t('Project-Terminal-Stop')}
            aria-label={t('Project-Terminal-Stop')}
            onClick={() => stopRef.current()}
          >
            <Square className='size-3' />
            {t('Project-Terminal-Stop')}
          </Button>
        )}
        <Button
          variant='ghost'
          size='icon-xs'
          className='nvmd-terminal-icon-btn size-6 shrink-0'
          title={t('Project-Terminal-Restart')}
          aria-label={t('Project-Terminal-Restart')}
          onClick={() => {
            setRunning(Boolean(script));
            setGeneration((value) => value + 1);
          }}
        >
          <RotateCcw className='size-3' />
        </Button>
        {closable && (
          <Button
            variant='ghost'
            size='icon-xs'
            className='nvmd-terminal-icon-btn size-6 shrink-0'
            title={t('Project-Terminal-Close')}
            aria-label={t('Project-Terminal-Close')}
            onClick={onClose}
          >
            <X className='size-3.5' />
          </Button>
        )}
      </header>
      <div ref={containerRef} className='nvmd-terminal-body' />
      {suggestions.length > 0 && (
        <div
          ref={suggestRef}
          className='nvmd-terminal-suggest'
          role='listbox'
          aria-label={t('Project-Terminal-Suggest')}
        >
          <div className='nvmd-terminal-suggest-list'>
            {suggestions.map((item, index) => (
              <button
                key={`${item.kind}:${item.value}`}
                type='button'
                role='option'
                aria-selected={index === activeSuggestion}
                data-active={index === activeSuggestion}
                className='nvmd-terminal-suggest-item'
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => applySuggestionRef.current(item)}
              >
                <span className='min-w-0 flex-1 truncate font-mono text-xs'>
                  {item.value}
                </span>
                <span
                  className='nvmd-terminal-suggest-kind'
                  data-kind={item.kind}
                >
                  {kindLabel(item.kind)}
                </span>
              </button>
            ))}
          </div>
          <p className='nvmd-terminal-suggest-hint'>
            {t('Project-Terminal-Suggest-Hint')}
          </p>
        </div>
      )}
    </section>
  );
}
