package mm.localstore;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.provider.Settings;
import android.text.TextUtils;
import android.util.Log;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.text.SimpleDateFormat;
import java.util.Arrays;
import java.util.Date;
import java.util.Locale;
import org.json.JSONObject;

/** The main screen: the store's own page, shown inside the app. */
public class MainActivity extends Activity {
	private static final String STORE = "http://localhost:" + StoreService.PORT;
	private static final String PAGE = STORE + "/main";
	private static final String TAG = "LocalStore";
	private static final String NO_CHOOSER = "This device has no file chooser.";
	private final Handler later = new Handler(Looper.getMainLooper());
	private WebView web;
	private int tries;
	private static final int CHOOSE_FILE = 2, SAVE_BACKUP = 3;
	/** Waits for the file the person chooses; Android allows only one question at a time. */
	private ValueCallback<Uri[]> chosen;

	@Override
	protected void onCreate(Bundle saved) {
		super.onCreate(saved);
		StoreService.start(this);
		web = new WebView(this);
		prepare(web);
		setContentView(web);
		web.loadUrl(PAGE);
		if (Build.VERSION.SDK_INT >= 33) {
			requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, 1);
		}
		askToStayAwake();
	}

	@SuppressLint("SetJavaScriptEnabled")
	private void prepare(WebView web) {
		web.getSettings().setJavaScriptEnabled(true);
		web.getSettings().setDomStorageEnabled(true);
		web.setWebViewClient(new WebViewClient() {
			@Override
			public void onReceivedError(
					WebView view, WebResourceRequest request, WebResourceError error) {
				if (request.isForMainFrame()) waitForProgram();
			}

			@Override
			public boolean shouldOverrideUrlLoading(
					WebView view, WebResourceRequest request) {
				return !request.getUrl().toString().startsWith(STORE + "/");
			}
		});
		web.setWebChromeClient(new WebChromeClient() {
			@Override
			public boolean onShowFileChooser(
					WebView view, ValueCallback<Uri[]> answer, FileChooserParams params) {
				return askForFile(answer);
			}
		});
		// Only the store's own pages are ever shown here, so only they can call this.
		web.addJavascriptInterface(new Object() {
			@JavascriptInterface
			public void saveBackup() {
				runOnUiThread(MainActivity.this::askWhereToSave);
			}

			@JavascriptInterface
			public String updateState() {
				Updater.lookSometimes();
				return Updater.state(MainActivity.this);
			}

			@JavascriptInterface
			public void lookForUpdate() {
				Updater.look(true);
			}

			@JavascriptInterface
			public void update() {
				Updater.install(getApplicationContext());
			}
		}, "LocalStoreApp");
	}

	/** Lets the person choose a file for the page. */
	private boolean askForFile(ValueCallback<Uri[]> answer) {
		if (chosen != null) chosen.onReceiveValue(null);
		chosen = answer;
		// Every kind of file: many phones do not know that a .csv file is a table.
		Intent ask = new Intent(Intent.ACTION_GET_CONTENT)
			.addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
		try {
			startActivityForResult(ask, CHOOSE_FILE);
			return true;
		} catch (ActivityNotFoundException e) {
			Log.w(TAG, e);
			chosen = null;
			String text = JSONObject.quote(NO_CHOOSER);
			web.evaluateJavascript("toast(said(" + text + "))", null);
			return false;
		}
	}

	/** Without this Android puts the store to sleep, and orders do not arrive. */
	@SuppressLint("BatteryLife")
	private void askToStayAwake() {
		PowerManager power = getSystemService(PowerManager.class);
		if (power.isIgnoringBatteryOptimizations(getPackageName())) return;
		try {
			startActivity(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
				Uri.parse("package:" + getPackageName())));
		} catch (ActivityNotFoundException e) {
			// Nothing to ask with on this device; Set-up shows whether it sleeps.
			Log.w(TAG, e);
		}
	}

	@Override
	protected void onActivityResult(int request, int result, Intent data) {
		Uri file = result == RESULT_OK && data != null ? data.getData() : null;
		if (request == SAVE_BACKUP && file != null) {
			new Thread(() -> writeBackup(file), "backup").start();
		}
		if (request != CHOOSE_FILE || chosen == null) return;
		// Null also when nothing was chosen; without an answer the page could not ask again.
		chosen.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
		chosen = null;
	}

	/** Android shows the folders, the SD card and Google Drive to choose from. */
	private void askWhereToSave() {
		String day = new SimpleDateFormat("yyyy-MM-dd-HHmm", Locale.ROOT).format(new Date());
		Intent ask = new Intent(Intent.ACTION_CREATE_DOCUMENT)
			.addCategory(Intent.CATEGORY_OPENABLE)
			.setType("application/octet-stream")
			.putExtra(Intent.EXTRA_TITLE, "local-store-" + day + ".backup");
		try {
			startActivityForResult(ask, SAVE_BACKUP);
		} catch (ActivityNotFoundException e) {
			tellPage(NO_CHOOSER);
		}
	}

	/** Writes the backup, reads it again to be sure, and only then notes it as saved. */
	private void writeBackup(Uri file) {
		String problem = "";
		try {
			byte[] backup = ask("/api/backup", null);
			try (OutputStream out = getContentResolver().openOutputStream(file, "w")) {
				if (out == null) throw new IOException("the place cannot be opened");
				out.write(backup);
			}
			try (InputStream in = getContentResolver().openInputStream(file)) {
				if (in == null || !Arrays.equals(readAll(in), backup)) {
					throw new IOException("the written file is not complete");
				}
			}
			ask("/api/backup/saved", "{}");
		} catch (IOException | RuntimeException e) {
			Log.w(TAG, e);
			problem = e.getMessage() == null ? e.toString() : e.getMessage();
		}
		String said = problem;
		runOnUiThread(() -> tellPage(said));
	}

	private void tellPage(String problem) {
		if (isDestroyed()) return;
		String call = "backupDone(" + JSONObject.quote(problem) + ")";
		web.evaluateJavascript("window.backupDone && " + call, null);
	}

	/** Asks the store program; with a body it is a change. */
	private static byte[] ask(String path, String body) throws IOException {
		HttpURLConnection line = (HttpURLConnection) new URL(STORE + path).openConnection();
		try {
			line.setConnectTimeout(5000);
			line.setReadTimeout(60000);
			if (body != null) {
				line.setRequestMethod("POST");
				line.setRequestProperty("Content-Type", "application/json");
				line.setDoOutput(true);
				try (OutputStream out = line.getOutputStream()) {
					out.write(body.getBytes("UTF-8"));
				}
			}
			int code = line.getResponseCode();
			if (code != 200) throw new IOException("the store answered " + code);
			try (InputStream in = line.getInputStream()) {
				return readAll(in);
			}
		} finally {
			line.disconnect();
		}
	}

	private static byte[] readAll(InputStream in) throws IOException {
		ByteArrayOutputStream all = new ByteArrayOutputStream();
		byte[] part = new byte[65536];
		for (int n; (n = in.read(part)) > 0; ) all.write(part, 0, n);
		return all.toByteArray();
	}

	/** The program needs a moment to start; after a while the reason is shown. */
	private void waitForProgram() {
		tries++;
		String why = tries > 5 ? StoreService.trouble : "";
		String page = "<meta name=viewport content='width=device-width'>"
			+ "<body style='font:18px sans-serif;padding:24px'>"
			+ "<p>" + getString(R.string.starting) + "</p><pre style='white-space:pre-wrap'>"
			+ TextUtils.htmlEncode(why) + "</pre>";
		web.loadDataWithBaseURL(null, page, "text/html", "utf-8", null);
		later.postDelayed(() -> web.loadUrl(PAGE), 1000);
	}

	@Override
	protected void onDestroy() {
		later.removeCallbacksAndMessages(null);
		web.destroy();
		super.onDestroy();
	}
}
