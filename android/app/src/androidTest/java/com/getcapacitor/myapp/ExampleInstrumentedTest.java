package com.getcapacitor.myapp;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import com.plants3d.studio.MainActivity;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.Test;
import org.junit.runner.RunWith;

@RunWith(AndroidJUnit4.class)
public class ExampleInstrumentedTest {
    @Test
    public void opensTheModelingEditor() throws Exception {
        try (ActivityScenario<MainActivity> scenario = ActivityScenario.launch(MainActivity.class)) {
            boolean loaded = false;
            for (int attempt = 0; attempt < 100 && !loaded; attempt++) {
                CountDownLatch answer = new CountDownLatch(1);
                AtomicReference<String> result = new AtomicReference<>();
                scenario.onActivity(activity -> {
                    assertEquals("com.plants3d.studio", activity.getPackageName());
                    activity.getBridge().getWebView().evaluateJavascript(
                        "document.querySelector('#status')?.textContent.includes('89 segments')",
                        value -> {
                            result.set(value);
                            answer.countDown();
                        }
                    );
                });
                loaded = answer.await(1, TimeUnit.SECONDS) && "true".equals(result.get());
                if (!loaded) Thread.sleep(100);
            }
            assertTrue("The plant editor did not load", loaded);
        }
    }
}
