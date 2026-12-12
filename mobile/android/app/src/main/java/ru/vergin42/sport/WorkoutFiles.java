package ru.vergin42.sport;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Parcelable;
import android.os.Process;
import android.webkit.ValueCallback;
import android.webkit.WebView;
import android.widget.Toast;

/** Handles only user-selected documents. The web form always previews the file before saving it. */
final class WorkoutFiles {
    static final int PICK = 42;
    private Uri shared;
    private ValueCallback<Uri[]> chooser;
    private WebView requester;

    void receive(Intent intent) {
        if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction())) return;
        Parcelable stream = intent.getParcelableExtra(Intent.EXTRA_STREAM);
        Uri uri = stream instanceof Uri ? (Uri) stream : null;
        if (uri == null && intent.getClipData() != null && intent.getClipData().getItemCount() == 1)
            uri = intent.getClipData().getItemAt(0).getUri();
        if (isDocument(uri) && (intent.getFlags() & Intent.FLAG_GRANT_READ_URI_PERMISSION) != 0) shared = uri;
        intent.setAction(Intent.ACTION_MAIN);
        intent.removeExtra(Intent.EXTRA_STREAM);
        intent.setClipData(null);
    }
    private static boolean isDocument(Uri uri) {
        return uri != null && "content".equals(uri.getScheme()) && uri.getAuthority() != null;
    }
    private static boolean canRead(Activity activity, Uri uri) {
        return isDocument(uri) && activity.checkUriPermission(uri, Process.myPid(), Process.myUid(),
            Intent.FLAG_GRANT_READ_URI_PERMISSION) == PackageManager.PERMISSION_GRANTED;
    }
    String pending() { return shared == null ? null : shared.toString(); }
    void restore(String pending) {
        if (pending != null) { Uri uri = Uri.parse(pending); if (isDocument(uri)) shared = uri; }
    }
    void signal(WebView view) {
        if (view != null && shared != null)
            view.evaluateJavascript("window.virgin42SharedFit=true;window.dispatchEvent(new Event('virgin42-shared-fit'))", null);
    }
    void cancel() {
        if (chooser != null) chooser.onReceiveValue(null);
        chooser = null;
        requester = null;
    }
    boolean pick(Activity activity, WebView view, ValueCallback<Uri[]> result, boolean imageOnly) {
        cancel();
        if (shared != null && !imageOnly) {
            Uri uri = shared;
            shared = null;
            view.evaluateJavascript("window.virgin42SharedFit=false", null);
            if (canRead(activity, uri)) {
                result.onReceiveValue(new Uri[]{uri});
                return true;
            }
            Toast.makeText(activity, MasterLanguage.text("Доступ к файлу закончился. Выбери тренировку в файлах.", "File access expired. Choose the workout in Files."), Toast.LENGTH_LONG).show();
        }
        chooser = result;
        requester = view;
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(imageOnly?"image/*":"*/*");
        try { activity.startActivityForResult(intent, PICK); }
        catch (ActivityNotFoundException missing) { cancel(); }
        return true;
    }
    void selected(Activity activity, WebView current, int result, Intent data) {
        Uri uri = data == null ? null : data.getData();
        if (chooser != null)
            chooser.onReceiveValue(current == requester && result == Activity.RESULT_OK && canRead(activity, uri) ? new Uri[]{uri} : null);
        chooser = null;
        requester = null;
    }
}
