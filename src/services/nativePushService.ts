import { Capacitor } from '@capacitor/core';
import { PushNotifications } from '@capacitor/push-notifications';

export type NativePushStatus =
  | 'web'
  | 'registering'
  | 'registered'
  | 'permission_denied'
  | 'error';

export function isNativeAndroidApp(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

export async function initializeNativeAndroidPush(handlers: {
  onToken: (token: string) => Promise<boolean>;
  onGoalPushReceived?: (data: Record<string, unknown>) => void;
  onPushTap?: (data: Record<string, unknown>) => void;
  onStatusChange?: (status: NativePushStatus, detail?: string) => void;
}): Promise<() => void> {
  if (!isNativeAndroidApp()) {
    handlers.onStatusChange?.('web');
    return () => {};
  }

  handlers.onStatusChange?.('registering');

  try {
    await PushNotifications.removeAllListeners();

    const regListener = await PushNotifications.addListener('registration', (token) => {
      if (token?.value) {
        void handlers.onToken(token.value).then((ok) => {
          handlers.onStatusChange?.(
            ok ? 'registered' : 'error',
            ok
              ? 'Native Android FCM token registered for instant goal alerts.'
              : 'Device token received, but backend registration failed.',
          );
        });
      }
    });

    const errListener = await PushNotifications.addListener('registrationError', (err) => {
      handlers.onStatusChange?.(
        'error',
        err?.error || 'FCM registration failed — check google-services.json in the Android build.',
      );
    });

    const recvListener = await PushNotifications.addListener(
      'pushNotificationReceived',
      (notification) => {
        const data = (notification?.data ?? {}) as Record<string, unknown>;
        handlers.onGoalPushReceived?.(data);
      },
    );

    const actionListener = await PushNotifications.addListener(
      'pushNotificationActionPerformed',
      (action) => {
        const data = (action?.notification?.data ?? {}) as Record<string, unknown>;
        handlers.onPushTap?.(data);
      },
    );

    // Ensure high-importance notification channel exists on Android 8+
    try {
      await PushNotifications.createChannel({
        id: 'goal-alerts',
        name: 'Real-Time Goal Alerts',
        description: 'Instant confirmed goals, own goals, penalties, and VAR updates.',
        importance: 5,
        visibility: 1,
        vibration: true,
        lights: true,
        lightColor: '#DDAA18',
      });
    } catch {
      // Channel creation may fail on older Android versions; safe to ignore
    }

    let perm = await PushNotifications.checkPermissions();
    if (perm.receive === 'prompt') {
      perm = await PushNotifications.requestPermissions();
    }

    if (perm.receive !== 'granted') {
      handlers.onStatusChange?.(
        'permission_denied',
        'Allow notifications in Android App Settings to receive instant goal alerts.',
      );
    } else {
      await PushNotifications.register();
    }

    return () => {
      void regListener.remove();
      void errListener.remove();
      void recvListener.remove();
      void actionListener.remove();
    };
  } catch (err: any) {
    handlers.onStatusChange?.(
      'error',
      err?.message || 'Android native push plugin unavailable.',
    );
    return () => {};
  }
}

export async function retryNativeAndroidPushRegistration(): Promise<'granted' | 'denied' | 'web'> {
  if (!isNativeAndroidApp()) return 'web';
  try {
    let perm = await PushNotifications.checkPermissions();
    if (perm.receive !== 'granted') {
      perm = await PushNotifications.requestPermissions();
    }
    if (perm.receive !== 'granted') return 'denied';
    await PushNotifications.register();
    return 'granted';
  } catch {
    return 'denied';
  }
}
