package mm.localstore;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.function.IntConsumer;

/** The published versions of the app on GitHub. Uses nothing of Android, so it is tested without a phone. */
final class Release {
	private static final String PLACE = "https://github.com/jiraiya-hh/local-store/releases/";

	private Release() {}

	/** The number of the newest version, read from where GitHub sends "latest". */
	static String latest() throws IOException {
		HttpURLConnection line = open(PLACE + "latest");
		try {
			line.setInstanceFollowRedirects(false);
			line.setRequestMethod("HEAD");
			String to = line.getHeaderField("Location");
			String number = to == null ? "" : to.replaceFirst("^.*/tag/v", "");
			if (!number.matches("\\d+(\\.\\d+){1,3}")) throw new IOException("no version in " + to);
			return number;
		} finally {
			line.disconnect();
		}
	}

	/** Whether version `a` came after `b`; 0.10.0 came after 0.9.1. */
	static boolean isNewer(String a, String b) {
		String[] left = a.split("\\."), right = b.split("\\.");
		for (int i = 0; i < Math.max(left.length, right.length); i++) {
			int l = i < left.length ? Integer.parseInt(left[i]) : 0;
			int r = i < right.length ? Integer.parseInt(right[i]) : 0;
			if (l != r) return l > r;
		}
		return false;
	}

	/** Copies the app of this version; says after each part how many per cent have come. */
	static void download(String version, OutputStream out, IntConsumer progress) throws IOException {
		HttpURLConnection line = open(PLACE + "download/v" + version + "/local-store.apk");
		try {
			int code = line.getResponseCode();
			if (code != 200) throw new IOException("GitHub answered " + code);
			long size = line.getContentLengthLong(), done = 0;
			byte[] part = new byte[65536];
			try (InputStream in = line.getInputStream()) {
				for (int n; (n = in.read(part)) > 0; ) {
					out.write(part, 0, n);
					done += n;
					if (size > 0) progress.accept((int) (done * 100 / size));
				}
			}
			if (size > 0 && done != size) throw new IOException("only a part has come");
		} finally {
			line.disconnect();
		}
	}

	private static HttpURLConnection open(String address) throws IOException {
		HttpURLConnection line = (HttpURLConnection) new URL(address).openConnection();
		line.setConnectTimeout(15000);
		line.setReadTimeout(30000);
		return line;
	}
}
