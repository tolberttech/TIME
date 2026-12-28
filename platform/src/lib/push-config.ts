// Reads the two files Firebase gives, as pasted into the host's settings.
export const APP_PACKAGE = "org.timeliberia.learn";
export type AppConfig = { projectId: string; senderId: string; appId: string; apiKey: string };
export type ServiceAccount = { projectId: string; email: string; key: string; tokenUrl: string };

const parse = (text: string | undefined) => { try { return text ? JSON.parse(text) : null; } catch { return null; } };
const all = <T extends Record<string, unknown>>(o: T): T | null => (Object.values(o).every((v) => typeof v === "string" && v) ? o : null);

// google-services.json, for this app only.
export function appConfig(text: string | undefined): AppConfig | null {
  const file = parse(text);
  const client = file?.client?.find?.((c: { client_info?: { android_client_info?: { package_name?: string } } }) => c?.client_info?.android_client_info?.package_name === APP_PACKAGE);
  return client ? all({ projectId: file.project_info?.project_id, senderId: file.project_info?.project_number, appId: client.client_info.mobilesdk_app_id, apiKey: client.api_key?.[0]?.current_key }) : null;
}

export function serviceAccount(text: string | undefined): ServiceAccount | null {
  const file = parse(text);
  return file ? all({ projectId: file.project_id, email: file.client_email, key: file.private_key, tokenUrl: file.token_uri }) : null;
}

// Whether this is the TIME app, of this version or newer.
export function appVersion(userAgent: string | null, major: number, minor: number): boolean {
  const [, a, b] = /TIMELearningApp\/(\d+)\.(\d+)/.exec(userAgent ?? "") ?? [];
  return Number(a) > major || (Number(a) === major && Number(b) >= minor);
}
// Version 1.1.0 of the app knows only calls; 1.2.0 also shows new messages, 1.3.0 reminds of classes, and
// 1.4.0 shows the platform's other notifications.
export const showsMessages = (userAgent: string | null) => appVersion(userAgent, 1, 2);
export const keepsClassTimes = (userAgent: string | null) => appVersion(userAgent, 1, 3);
export const showsNotices = (userAgent: string | null) => appVersion(userAgent, 1, 4);
