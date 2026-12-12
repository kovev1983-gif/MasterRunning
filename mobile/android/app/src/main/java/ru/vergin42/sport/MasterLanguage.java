package ru.vergin42.sport;

import android.app.Application;
import android.content.SharedPreferences;
import java.util.Locale;

/** Keep native permission dialogs, voice cues and notifications in the language of the WebView. */
public final class MasterLanguage extends Application {
    private static SharedPreferences prefs;
    private static volatile boolean english;

    @Override public void onCreate() {
        super.onCreate();
        prefs = getSharedPreferences("masterrunning.ui", MODE_PRIVATE);
        english = prefs.getBoolean("english", false);
    }

    static boolean select(String value) {
        boolean enabled = "en".equals(value) || "\"en\"".equals(value);
        if (!enabled && !"ru".equals(value) && !"\"ru\"".equals(value)) return false;
        if (enabled == english) return false;
        english = enabled;
        prefs.edit().putBoolean("english", enabled).apply();
        return true;
    }

    public static String text(String ru, String en) {
        return english ? en : ru;
    }

    static Locale voice() {
        return english ? Locale.UK : new Locale("ru", "RU");
    }
}
