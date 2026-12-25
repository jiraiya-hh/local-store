package mm.localstore;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Starts the shop again after the tablet was switched off. */
public class BootReceiver extends BroadcastReceiver {
	@Override
	public void onReceive(Context context, Intent intent) {
		if (Intent.ACTION_BOOT_COMPLETED.equals(intent.getAction())) StoreService.start(context);
	}
}
