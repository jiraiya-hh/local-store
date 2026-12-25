package mm.localstore;

import android.app.PendingIntent;
import android.content.ActivityNotFoundException;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.SystemClock;
import android.util.Log;
import java.io.IOException;
import java.io.OutputStream;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Finds a new version of the app and hands it to Android, which asks the person before it installs.
 * Android refuses a file that was not signed with the same key. Also receives Android's answer.
 */
public class Updater extends BroadcastReceiver {
	private static final String TAG = "LocalStore";
	private static final long HALF_DAY = 12 * 3600 * 1000L, HALF_HOUR = 1800 * 1000L;
	/** What happens now: "" nothing, "looking" or "loading". */
	private static String step = "";
	private static String latest = "", problem = "";
	private static int percent;
	/** When to look again by itself, in time since the device started. */
	private static long nextLook;

	/** What the page shows, as JSON. */
	static synchronized String state(Context context) {
		String mine = version(context);
		boolean isNew = !latest.isEmpty() && Release.isNewer(latest, mine);
		try {
			return new JSONObject().put("version", mine).put("latest", isNew ? latest : "")
				.put("looked", !latest.isEmpty()).put("step", step)
				.put("percent", percent).put("problem", problem).toString();
		} catch (JSONException e) {
			throw new IllegalStateException(e);
		}
	}

	/**
	 * Looks twice a day, without internet again after half an hour. The shop needs no internet, so
	 * a failure is not shown.
	 */
	static synchronized void lookSometimes() {
		if (SystemClock.elapsedRealtime() >= nextLook) look(false);
	}

	/** Asks GitHub for the newest version; `asked` when the person waits for the answer. */
	static synchronized void look(boolean asked) {
		if (!begin("looking")) return;
		nextLook = SystemClock.elapsedRealtime() + HALF_HOUR;
		new Thread(() -> {
			try {
				String found = Release.latest();
				synchronized (Updater.class) {
					latest = found;
					nextLook = SystemClock.elapsedRealtime() + HALF_DAY;
				}
				end("");
			} catch (IOException | RuntimeException e) {
				Log.w(TAG, e);
				end(asked ? "GitHub cannot be reached. Is there internet?" : "");
			}
		}, "look").start();
	}

	static synchronized void install(Context context) {
		if (latest.isEmpty() || !begin("loading")) return;
		String wanted = latest;
		new Thread(() -> {
			try {
				load(context, wanted);
				end("");
			} catch (IOException | RuntimeException e) {
				Log.w(TAG, e);
				end("The new version could not be loaded. Please try again.");
			}
		}, "update").start();
	}

	/** Loads the new version straight into Android's installer. */
	private static void load(Context context, String wanted) throws IOException {
		PackageInstaller installer = context.getPackageManager().getPackageInstaller();
		PackageInstaller.SessionParams params =
			new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
		params.setAppPackageName(context.getPackageName());
		int id = installer.createSession(params);
		boolean handed = false;
		try (PackageInstaller.Session session = installer.openSession(id)) {
			try (OutputStream out = session.openWrite("local-store", 0, -1)) {
				Release.download(wanted, out, Updater::progress);
				session.fsync(out);
			}
			// Android adds its answer to this message, so it must be changeable.
			int flags = PendingIntent.FLAG_UPDATE_CURRENT
				| (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
			Intent answer = new Intent(context, Updater.class);
			session.commit(PendingIntent.getBroadcast(context, id, answer, flags).getIntentSender());
			handed = true;
		} finally {
			if (!handed) installer.abandonSession(id);
		}
	}

	/** Android's answer: it wants to ask the person, or says why it did not install. */
	@Override
	public void onReceive(Context context, Intent intent) {
		int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
		if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
			Intent question = intent.getParcelableExtra(Intent.EXTRA_INTENT);
			try {
				context.startActivity(question.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
			} catch (ActivityNotFoundException e) {
				Log.w(TAG, e);
				end("Android did not install the new version.");
			}
			return;
		}
		// Stopped by the person: nothing to explain.
		if (status == PackageInstaller.STATUS_SUCCESS) return;
		if (status == PackageInstaller.STATUS_FAILURE_ABORTED) return;
		Log.w(TAG, "update: " + intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE));
		end(status == PackageInstaller.STATUS_FAILURE_STORAGE
			? "There is not enough space on this device."
			: "Android did not install the new version.");
	}

	private static synchronized boolean begin(String what) {
		if (!step.isEmpty()) return false;
		step = what;
		problem = "";
		percent = 0;
		return true;
	}

	private static synchronized void end(String why) {
		step = "";
		problem = why;
	}

	private static synchronized void progress(int now) {
		percent = now;
	}

	private static String version(Context context) {
		try {
			return context.getPackageManager()
				.getPackageInfo(context.getPackageName(), 0).versionName;
		} catch (PackageManager.NameNotFoundException e) {
			throw new IllegalStateException(e);
		}
	}
}
