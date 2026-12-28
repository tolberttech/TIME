package org.timeliberia.learn;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import android.os.Looper;
import android.speech.tts.TextToSpeech;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.Shadows;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowTextToSpeech;

// Lessons read aloud with the phone's voice.
@RunWith(RobolectricTestRunner.class)
@Config(sdk = {26, 30, 35})
public class SpeechTest {
  private final List<String> told = new ArrayList<>();

  private Speech speech() {
    for (Locale l : new Locale[] {Locale.US, Locale.UK, Locale.ENGLISH}) ShadowTextToSpeech.addLanguageAvailability(l);
    return new Speech(RuntimeEnvironment.getApplication(), (id, ok) -> told.add(id + " " + ok));
  }

  private static ShadowTextToSpeech voice() {
    return Shadows.shadowOf(ShadowTextToSpeech.getLastTextToSpeechInstance());
  }

  @Test
  public void waitsForTheVoiceThenReadsAndSaysWhenItIsDone() {
    Speech speech = speech();
    speech.say("1-0", "A cash book lists payments.", 1);
    assertNull("the voice is still starting", voice().getLastSpokenText());
    voice().getOnInitListener().onInit(TextToSpeech.SUCCESS);
    assertEquals("A cash book lists payments.", voice().getLastSpokenText());
    Shadows.shadowOf(Looper.getMainLooper()).idle();
    voice().getUtteranceProgressListener().onDone("1-0");
    assertTrue(told.contains("1-0 true"));
    speech.hush();
    assertTrue(voice().isStopped());
    speech.close();
    assertTrue(voice().isShutdown());
  }

  @Test
  public void saysSoWhenThePhoneHasNoVoice() {
    Speech speech = speech();
    speech.say("1-0", "Hello.", 1);
    voice().getOnInitListener().onInit(TextToSpeech.ERROR);
    assertEquals(List.of("1-0 false"), told);
    speech.say("1-1", "Again.", 1);
    assertEquals("1-1 false", told.get(1));
    speech.hush();
    speech.close();
  }
}
