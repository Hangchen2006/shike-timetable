package local.shike.timetable;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle state) {
        registerPlugin(SaveDocumentPlugin.class);
        super.onCreate(state);
    }
}
