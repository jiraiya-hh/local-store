package mm.localstore;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;
import android.util.Log;
import java.io.File;
import java.io.IOException;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.StandardCopyOption;
import java.util.Collections;
import java.util.Locale;
import java.util.TimeZone;

/** Keeps the store program running, also with the screen off. */
public class StoreService extends Service {
	static final int PORT = 8090;
	/** Why the program last stopped; shown when the page cannot be opened. */
	static volatile String trouble = "";
	private static final String TAG = "LocalStore", STOP = "stop";

	private volatile boolean wanted;
	private Process program;
	private PowerManager.WakeLock awake;
	private WifiManager.WifiLock wifi;

	static void start(Context context) {
		context.startForegroundService(new Intent(context, StoreService.class));
	}

	@Override
	public IBinder onBind(Intent intent) {
		return null;
	}

	@Override
	public int onStartCommand(Intent intent, int flags, int id) {
		if (intent != null && STOP.equals(intent.getAction())) {
			stopSelf();
			return START_NOT_STICKY;
		}
		if (Build.VERSION.SDK_INT >= 29) {
			startForeground(1, notification(),
				ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE);
		} else {
			startForeground(1, notification());
		}
		if (!wanted) begin();
		return START_STICKY;
	}

	private Notification notification() {
		NotificationManager manager = getSystemService(NotificationManager.class);
		manager.createNotificationChannel(
			new NotificationChannel("store", getString(R.string.open),
				NotificationManager.IMPORTANCE_LOW));
		PendingIntent open = PendingIntent.getActivity(this, 0,
			new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
		PendingIntent stop = PendingIntent.getService(this, 1,
			new Intent(this, StoreService.class).setAction(STOP),
			PendingIntent.FLAG_IMMUTABLE);
		Notification.Action end =
			new Notification.Action.Builder(null, getString(R.string.stop), stop).build();
		return new Notification.Builder(this, "store")
			.setSmallIcon(R.drawable.note)
			.setContentTitle(getString(R.string.running))
			.setContentText(getString(R.string.can_send))
			.setContentIntent(open)
			.setOngoing(true)
			.addAction(end)
			.build();
	}

	@SuppressWarnings("deprecation")
	private void begin() {
		wanted = true;
		awake = getSystemService(PowerManager.class)
			.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "localstore:server");
		awake.acquire();
		wifi = ((WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE))
			.createWifiLock(WifiManager.WIFI_MODE_FULL_HIGH_PERF, "localstore:wifi");
		wifi.acquire();
		new Thread(this::keepAddress, "address").start();
		new Thread(this::keepRunning, "program").start();
	}

	/** Starts the program again whenever it ends. */
	private void keepRunning() {
		File log = new File(getFilesDir(), "program.log");
		while (wanted) {
			try {
				ProcessBuilder builder = new ProcessBuilder(
					getApplicationInfo().nativeLibraryDir + "/libstore.so",
					"--folder", getFilesDir().getPath(),
					"--port", String.valueOf(PORT), "--with-parent");
				builder.environment().put("TZ", zone());
				builder.redirectErrorStream(true).redirectOutput(log);
				Process started = builder.start();
				synchronized (this) {
					program = started;
					if (!wanted) started.destroy();
				}
				int code = started.waitFor();
				byte[] said = Files.readAllBytes(log.toPath());
				trouble = "It ended with code " + code + ".\n"
					+ new String(said, StandardCharsets.UTF_8);
			} catch (IOException | InterruptedException e) {
				trouble = String.valueOf(e);
			}
			Log.w(TAG, trouble);
			pause(2000);
		}
	}

	/** Local time in the form the program understands; Yangon becomes "LOC-06:30". */
	private static String zone() {
		int minutes = TimeZone.getDefault().getOffset(System.currentTimeMillis()) / 60000;
		int size = Math.abs(minutes);
		String sign = minutes >= 0 ? "-" : "+";
		return String.format(Locale.ROOT, "LOC%s%02d:%02d", sign, size / 60, size % 60);
	}

	/** Writes this device's Wi-Fi address where the program reads it. */
	private void keepAddress() {
		File file = new File(getFilesDir(), "address");
		File fresh = new File(getFilesDir(), "address.new");
		String last = null;
		while (wanted) {
			try {
				String now = address();
				if (!now.equals(last)) {
					Files.write(fresh.toPath(), now.getBytes(StandardCharsets.UTF_8));
					Files.move(fresh.toPath(), file.toPath(),
						StandardCopyOption.REPLACE_EXISTING);
					last = now;
				}
			} catch (IOException e) {
				Log.w(TAG, e);
			}
			pause(5000);
		}
	}

	/** The address on Wi-Fi or on this device's own hotspot; empty without either. */
	private static String address() throws IOException {
		String other = "";
		for (NetworkInterface net : Collections.list(NetworkInterface.getNetworkInterfaces())) {
			String name = net.getName();
			// Mobile data and VPN addresses cannot be reached by the order phone.
			if (!net.isUp() || net.isLoopback()) continue;
			if (name.matches("(rmnet|ccmni|tun|ppp|dummy|v4-).*")) continue;
			for (InetAddress a : Collections.list(net.getInetAddresses())) {
				if (!(a instanceof Inet4Address) || !a.isSiteLocalAddress()) continue;
				if (name.matches("(wlan|swlan|ap|softap).*")) return a.getHostAddress();
				other = a.getHostAddress();
			}
		}
		return other;
	}

	private static void pause(long ms) {
		try {
			Thread.sleep(ms);
		} catch (InterruptedException e) {
			Thread.currentThread().interrupt();
		}
	}

	@Override
	public void onDestroy() {
		wanted = false;
		synchronized (this) {
			if (program != null) program.destroy();
		}
		if (wifi != null) wifi.release();
		if (awake != null) awake.release();
		trouble = "The store was stopped.";
		super.onDestroy();
	}
}
