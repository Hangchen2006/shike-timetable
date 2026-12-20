package local.shike.timetable;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.OutputStream;

// 只允许复制本次导出的缓存文件，目标由用户在系统文件选择器中决定。
@CapacitorPlugin(name = "ShikeDocuments")
public class SaveDocumentPlugin extends Plugin {
    private File source(PluginCall call) throws IOException {
        String path = call.getString("path", "");
        if (!path.matches("shike/[0-9]+/[^/]+\\.(png|json|ics|csv)")) throw new IOException();
        File root = new File(getContext().getCacheDir(), "shike").getCanonicalFile();
        File file = new File(getContext().getCacheDir(), path).getCanonicalFile();
        if (!file.getPath().startsWith(root.getPath() + File.separator) || !file.isFile()) {
            throw new IOException();
        }
        return file;
    }

    @PluginMethod
    public void save(PluginCall call) {
        try {
            String name = source(call).getName();
            String type = name.endsWith(".png") ? "image/png" : name.endsWith(".ics") ? "text/calendar"
                : name.endsWith(".csv") ? "text/csv" : "application/json";
            Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
                .addCategory(Intent.CATEGORY_OPENABLE)
                .setType(type)
                .putExtra(Intent.EXTRA_TITLE, name);
            startActivityForResult(call, intent, "onDestination");
        } catch (IOException | RuntimeException e) {
            call.reject("无法打开文件选择器");
        }
    }

    @ActivityCallback
    private void onDestination(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK) {
            call.resolve(new JSObject().put("saved", false));
            return;
        }
        Uri uri = result.getData() == null ? null : result.getData().getData();
        if (uri == null || !"content".equals(uri.getScheme())) {
            call.reject("请选择有效的文件位置");
            return;
        }
        execute(() -> {
            try (FileInputStream in = new FileInputStream(source(call));
                 OutputStream out = getContext().getContentResolver().openOutputStream(uri, "w")) {
                if (out == null) throw new IOException();
                byte[] bytes = new byte[16384];
                int n;
                while ((n = in.read(bytes)) != -1) out.write(bytes, 0, n);
            } catch (IOException | RuntimeException e) {
                call.reject("文件写入失败");
                return;
            }
            call.resolve(new JSObject().put("saved", true));
        });
    }
}
