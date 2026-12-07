import { APP_NAME } from "../../lib/brand";

export type NotificationState = NotificationPermission | "unsupported";

export function isNotificationsSupported(): boolean {
  return typeof window !== "undefined" && "Notification" in window;
}

export function getNotificationPermission(): NotificationState {
  if (!isNotificationsSupported()) return "unsupported";
  return Notification.permission;
}

export async function requestNotificationPermission(): Promise<NotificationState> {
  if (!isNotificationsSupported()) return "unsupported";
  try {
    return await Notification.requestPermission();
  } catch {
    return Notification.permission;
  }
}

export function notifyPhaseComplete(title: string, body: string): void {
  if (!isNotificationsSupported() || Notification.permission !== "granted") {
    return;
  }
  try {
    new Notification(`${title} · ${APP_NAME}`, {
      body,
      tag: "myterm-pomo",
      icon: "/favicon.svg",
    });
  } catch {
    // Some mobile browsers require ServiceWorkerRegistration.showNotification.
  }
}
