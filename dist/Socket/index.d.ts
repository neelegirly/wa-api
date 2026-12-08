import { WASocket } from "@neelegirly/baileys/lib";
import type { LoadSessionsOptions, MessageReceived, MessageUpdated, SessionInfo, StartSessionParams, UpdateStatusSnapshot } from "../Types";
export declare const checkForUpdates: (options?: {
    force?: boolean;
}) => Promise<UpdateStatusSnapshot>;
export declare const getUpdateStatus: () => UpdateStatusSnapshot | null;
export declare const startSession: (sessionId?: string, options?: StartSessionParams) => Promise<WASocket>;
/**
 * @deprecated Use startSession method instead
 */
export declare const startWhatsapp: (sessionId?: string, options?: StartSessionParams) => Promise<WASocket>;
export declare const startSessionWithPairingCode: (sessionId?: string, options?: StartSessionParams) => Promise<WASocket>;
export declare const pauseSession: (sessionId: string) => Promise<SessionInfo | null>;
export declare const stopSession: (sessionId: string) => Promise<SessionInfo | null>;
export declare const resumeSession: (sessionId: string, options?: StartSessionParams) => Promise<WASocket>;
export declare const deleteSession: (sessionId: string) => Promise<void>;
export declare const getAllSession: () => string[];
export declare const getSession: (key: string) => WASocket | undefined;
export declare const getSessionInfo: (sessionId: string) => SessionInfo | null;
export declare const getSessionStatus: (sessionId: string) => SessionInfo["status"] | undefined;
export declare const getAllManagedSessions: () => SessionInfo[];
export declare const getAllSessionData: () => Record<string, WASocket | undefined>;
/**
 * Startet alle gespeicherten Sitzungen mit `desiredState: "running"` und `autoStart !== false`.
 * Eine Sitzung, die nicht startet, wird als `error` markiert; die übrigen starten trotzdem.
 */
export declare const loadSessionsFromStorage: (options?: LoadSessionsOptions) => Promise<string[]>;
export declare const onMessageReceived: (listener: (msg: MessageReceived) => any) => void;
export declare const onQRUpdated: (listener: ({ sessionId, qr }: {
    sessionId: string;
    qr: string;
}) => any) => void;
export declare const onConnected: (listener: (sessionId: string) => any) => void;
export declare const onDisconnected: (listener: (sessionId: string) => any) => void;
export declare const onConnecting: (listener: (sessionId: string) => any) => void;
export declare const onMessageUpdate: (listener: (sessionId: string, data: MessageUpdated) => any) => void;
export declare const onPairingCode: (listener: (sessionId: string, code: string) => any) => void;
/**
 * Start-Banner „NEELEGIRLY ULTRA“ als Text: installierte Versionen (baileys, libsignal, wa-api), Upstream-Grundlage,
 * WhatsApp-Web-Version und Registry-Stand. Enthält nie Zugangsdaten oder Kontodaten. `color` nur für TTY ohne NO_COLOR.
 */
export declare const formatUltraBanner: (snapshot: {
    waApi?: { current?: string; latest?: string; hasUpdate?: boolean } | null;
    baileys?: { current?: string; latest?: string; hasUpdate?: boolean } | null;
} | null, options?: { color?: boolean; connection?: string | null }) => string;
