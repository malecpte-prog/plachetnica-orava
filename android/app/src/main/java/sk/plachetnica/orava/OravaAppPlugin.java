package sk.plachetnica.orava;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Ukončenie hry z menu (JS: registerPlugin('OravaApp').exit()). */
@CapacitorPlugin(name = "OravaApp")
public class OravaAppPlugin extends Plugin {
    @PluginMethod
    public void exit(PluginCall call) {
        call.resolve();
        getActivity().runOnUiThread(() -> getActivity().finishAndRemoveTask());
    }
}
