package org.timeliberia.learn;

import android.content.Context;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import java.util.Locale;
import java.util.function.BiConsumer;

/** Reads lessons aloud with the phone's own voice, because a web view has none. */
final class Speech {
  private final BiConsumer<String, Boolean> done;
  private TextToSpeech voice;
  /** Null while the voice is starting. */
  private Boolean works;
  private Runnable first;

  /** {@code done} is told the id of each piece, and whether it was spoken. */
  Speech(Context context, BiConsumer<String, Boolean> done) {
    this.done = done;
    voice = new TextToSpeech(context.getApplicationContext(), this::started);
  }

  private synchronized void started(int status) {
    works = status == TextToSpeech.SUCCESS && voice != null;
    if (works) {
      // The English of the phone if it has one, otherwise British English.
      Locale own = Locale.getDefault();
      int language = voice.setLanguage("en".equals(own.getLanguage()) ? own : Locale.UK);
      if (language < TextToSpeech.LANG_AVAILABLE) language = voice.setLanguage(Locale.ENGLISH);
      works = language >= TextToSpeech.LANG_AVAILABLE;
      voice.setOnUtteranceProgressListener(new UtteranceProgressListener() {
        @Override
        public void onStart(String id) {}

        @Override
        public void onDone(String id) {
          done.accept(id, true);
        }

        @Override
        public void onError(String id) {
          done.accept(id, false);
        }
      });
    }
    if (first != null) first.run();
    first = null;
  }

  synchronized void say(String id, String text, float rate) {
    if (works == null) {
      first = () -> say(id, text, rate);
      return;
    }
    if (works) {
      voice.setSpeechRate(rate);
      if (voice.speak(text, TextToSpeech.QUEUE_FLUSH, null, id) == TextToSpeech.SUCCESS) return;
    }
    done.accept(id, false);
  }

  synchronized void hush() {
    first = null;
    if (Boolean.TRUE.equals(works)) voice.stop();
  }

  synchronized void close() {
    first = null;
    if (voice != null) voice.shutdown();
    voice = null;
    works = false;
  }
}
