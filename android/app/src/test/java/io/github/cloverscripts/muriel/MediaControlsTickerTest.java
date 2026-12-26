package io.github.cloverscripts.muriel;

import org.junit.Test;
import static org.junit.Assert.*;

public class MediaControlsTickerTest {
    @Test
    public void tickerIsNewDetectsFreshNonEmptyLines() {
        assertFalse(MediaControlsPlugin.tickerIsNew(null, ""));
        assertFalse(MediaControlsPlugin.tickerIsNew("", "a"));
        assertTrue(MediaControlsPlugin.tickerIsNew("a", ""));
        assertFalse(MediaControlsPlugin.tickerIsNew("a", "a"));
        assertTrue(MediaControlsPlugin.tickerIsNew("b", "a"));
    }
}
