package com.soverixnet.sharika;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/** Standalone JVM check for the Android-independent route selector. */
public final class RoomAudioRoutePolicyCheck {
    private static int priority(String id) {
        return id.startsWith("bt") ? 0 : id.equals("usb") ? 1 : id.equals("speaker") ? 2 : -1;
    }

    private static void expect(boolean passed, String name) {
        if (!passed) throw new AssertionError(name);
    }

    public static void main(String[] args) {
        List<String> present = Arrays.asList("speaker", "usb", "bt-vanished", "bt-second", "earpiece");
        List<String> calls = new ArrayList<>();
        boolean ok = RoomAudioRoutePolicy.select(present, RoomAudioRoutePolicyCheck::priority, id -> {
            calls.add(id);
            if (id.equals("bt-vanished")) throw new IllegalArgumentException("went away");
            return id.equals("usb");
        });
        expect(ok && calls.equals(Arrays.asList("bt-vanished","bt-second","usb")), "headset fallback");

        calls.clear();
        ok=RoomAudioRoutePolicy.select(present,RoomAudioRoutePolicyCheck::priority,id->{
            calls.add(id);return id.equals("speaker");
        });
        expect(ok && calls.equals(Arrays.asList("bt-vanished","bt-second","usb","speaker")), "speaker fallback");

        calls.clear();
        ok=RoomAudioRoutePolicy.select(present,RoomAudioRoutePolicyCheck::priority,id->{
            calls.add(id);return id.equals("bt-vanished");
        });
        expect(ok && calls.equals(Arrays.asList("bt-vanished")), "accepted headset keeps priority");

        calls.clear();
        ok=RoomAudioRoutePolicy.select(present,RoomAudioRoutePolicyCheck::priority,id->{
            calls.add(id);return false;
        });
        expect(!ok && !calls.contains("earpiece"), "platform default when all explicit routes rejected");
        System.out.println("PASS: four room audio route cases");
    }
}
