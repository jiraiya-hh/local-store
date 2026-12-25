package mm.localstore;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Starts the shop again after the device was switched off or the app was updated. */
public class BootReceiver extends BroadcastReceiver {
	@Override
	public void onReceive(Context context, Intent intent) {
		String what = intent.getAction();
		if (Intent.ACTION_BOOT_COMPLETED.equals(what)
				|| Intent.ACTION_MY_PACKAGE_REPLACED.equals(what)) {
			StoreService.start(context);
		}
	}
}
